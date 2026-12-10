import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const sessionName='__Host-studio-session';
const flowName='__Host-studio-oauth';
const week=7*24*60*60;
export const guestSessionAge=90*24*60*60;
const random=()=>randomBytes(32).toString('base64url');
const digest=value=>createHash('sha256').update(value).digest('hex');
const validToken=value=>typeof value==='string' && /^[A-Za-z0-9_-]{43}$/.test(value);
const allowedStudio=value=>value==='main' || /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(value ?? '') ? value : '';
const githubHeaders={Accept:'application/vnd.github+json','User-Agent':'Studio'};
const githubName=user=>[user?.name,user?.login].find(value=>typeof value==='string' && value.trim())?.trim().slice(0,60) ?? '';

function cookie(name,value,age) {
  return `${name}=${value}; Path=/; Max-Age=${age}; Secure; HttpOnly; SameSite=Lax`;
}

export function newSession(age=week) {
  const token=random();
  return {hash:digest(token),expiresAt:Date.now()+age*1000,cookie:cookie(sessionName,token,age)};
}

function readCookie(request,name) {
  return request.headers.get('cookie')?.split(';').map(part=>part.trim())
    .find(part=>part.startsWith(name+'='))?.slice(name.length+1) ?? '';
}

function redirect(location,cookies=[]) {
  const headers=new Headers({Location:location,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});
  for (const value of cookies) headers.append('Set-Cookie',value);
  return new Response(null,{status:303,headers});
}

export async function activeSession(db,request) {
  const token=readCookie(request,sessionName);
  if (!validToken(token)) return null;
  return await db.prepare(`SELECT s.token_hash AS session_hash, s.user_id, s.email, a.display_name,
    COALESCE(a.github_id, CASE WHEN a.user_id LIKE 'github:%' THEN a.user_id END) AS github_id FROM studio_auth_sessions s
    JOIN studio_auth_accounts a ON a.email=s.email AND a.user_id=s.user_id
    WHERE s.token_hash=? AND s.expires_at>?`).bind(digest(token),Date.now()).first();
}

export async function sessionGitHubProfile(db,session,network) {
  const id=/^github:([1-9][0-9]*)$/.exec(session.github_id)?.[1];
  if (!id) return;
  let name=session.display_name;
  if (!name) {
    const user=await network('https://api.github.com/user/'+id,{
      headers:githubHeaders,signal:AbortSignal.timeout(2500),
    }).then(response=>response.ok?response.json():null).catch(()=>null);
    if (String(user?.id)===id) name=githubName(user);
    if (name) await db.prepare("UPDATE studio_auth_accounts SET display_name=? WHERE email=? AND user_id=? AND display_name=''")
      .bind(name,session.email,session.user_id).run();
  }
  return {id,name};
}

function startLogin(url,origin,env) {
  const state=random(), verifier=random(), studio=allowedStudio(url.searchParams.get('studio'));
  const authorize=new URL('https://github.com/login/oauth/authorize');
  authorize.search=new URLSearchParams({
    client_id:env.GITHUB_CLIENT_ID,redirect_uri:origin+'/api/auth/callback',
    scope:'user:email',state,code_challenge:createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method:'S256',
  });
  return redirect(authorize,[cookie(flowName,[state,verifier,studio].join('.'),600)]);
}

async function githubIdentity(code,verifier,origin,env,network) {
  const exchange=await network('https://github.com/login/oauth/access_token',{
    method:'POST',headers:{Accept:'application/json','Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({client_id:env.GITHUB_CLIENT_ID,client_secret:env.GITHUB_CLIENT_SECRET,
      redirect_uri:origin+'/api/auth/callback',code,code_verifier:verifier}),
    signal:AbortSignal.timeout(6000),
  });
  if (!exchange.ok) return;
  const {access_token:token}=await exchange.json();
  if (typeof token!=='string' || !token) return;
  const headers={...githubHeaders,Authorization:'Bearer '+token};
  const [user,emails]=await Promise.all(['/user','/user/emails'].map(async path=>{
    const result=await network('https://api.github.com'+path,{headers,signal:AbortSignal.timeout(6000)});
    return result.ok ? result.json() : null;
  }));
  const email=Array.isArray(emails) && emails.find(item=>item.primary===true && item.verified===true)?.email;
  if (!Number.isSafeInteger(user?.id) || typeof email!=='string' || !email.includes('@') || /\.invalid$/i.test(email.trim())) return;
  return {id:String(user.id),email:email.trim().toLowerCase(),name:githubName(user)};
}

async function finishLogin(request,url,origin,env,getDatabase,network) {
  const [state,verifier,studio='']=readCookie(request,flowName).split('.');
  const incoming=url.searchParams.get('state'), code=url.searchParams.get('code');
  const clearFlow=cookie(flowName,'',0);
  const result=(status)=>redirect('/?login='+status,[clearFlow]);
  if (!validToken(state) || !validToken(incoming) || !validToken(verifier) || !code ||
    !timingSafeEqual(Buffer.from(state),Buffer.from(incoming))) return result('invalid');
  const identity=await githubIdentity(code,verifier,origin,env,network).catch(()=>null);
  if (!identity) return result('invalid');
  const db=await getDatabase(env);
  const githubId='github:'+identity.id;
  await db.prepare(`INSERT INTO studio_auth_accounts (email,user_id,display_name,github_id) VALUES (?,?,?,?)
    ON CONFLICT(email) DO UPDATE SET github_id=excluded.github_id,
      display_name=COALESCE(NULLIF(excluded.display_name,''),studio_auth_accounts.display_name)
    WHERE COALESCE(studio_auth_accounts.github_id,
      CASE WHEN studio_auth_accounts.user_id LIKE 'github:%' THEN studio_auth_accounts.user_id END,
      excluded.github_id)=excluded.github_id`).bind(identity.email,githubId,identity.name,githubId).run();
  const account=await db.prepare('SELECT user_id FROM studio_auth_accounts WHERE email=? AND github_id=?')
    .bind(identity.email,githubId).first();
  if (!account) return result('account');
  if (identity.id===env.STUDIO_OWNER_GITHUB_ID) {
    await db.prepare(`UPDATE studios SET creator_email=? WHERE id='main' AND creator_email IS NULL
      AND EXISTS (SELECT 1 FROM studio_auth_accounts WHERE email=? AND user_id=?)`).bind(identity.email,identity.email,account.user_id).run();
  }
  const session=await issueSession(db,request,identity.email,account.user_id);
  if (!session) return result('account');
  const destination=allowedStudio(studio);
  return redirect(destination?'/?studio='+destination:'/',[clearFlow,session]);
}

export async function issueSession(db,request,email,userId) {
  const session=newSession();
  const saved=await db.prepare(`INSERT INTO studio_auth_sessions (token_hash,user_id,email,expires_at)
    SELECT ?, a.user_id, a.email, ? FROM studio_auth_accounts a WHERE a.email=? AND a.user_id=?`)
    .bind(session.hash,session.expiresAt,email,userId).run();
  if (!saved.meta.changes) return null;
  const old=readCookie(request,sessionName);
  if (validToken(old)) await db.prepare('DELETE FROM studio_auth_sessions WHERE token_hash=?').bind(digest(old)).run();
  await db.prepare('DELETE FROM studio_auth_sessions WHERE expires_at<=?').bind(Date.now()).run();
  return session.cookie;
}

export async function authRoute(request,url,origin,env,getDatabase,network) {
  if (url.pathname==='/api/auth/login' && request.method==='GET') return startLogin(url,origin,env);
  if (url.pathname==='/api/auth/callback' && request.method==='GET') return finishLogin(request,url,origin,env,getDatabase,network);
  if (url.pathname==='/api/auth/logout' && request.method==='POST') {
    const source=request.headers.get('origin');
    // The global no-referrer policy can turn Origin into "null" on a form navigation.
    const sameOriginForm=source==='null' && request.headers.get('sec-fetch-site')==='same-origin' &&
      request.headers.get('sec-fetch-mode')==='navigate';
    if (source!==origin && !sameOriginForm) return new Response(null,{status:403});
    const token=readCookie(request,sessionName);
    if (validToken(token)) {
      const db=await getDatabase(env);
      await db.prepare('DELETE FROM studio_auth_sessions WHERE token_hash=?').bind(digest(token)).run();
    }
    return redirect('/',[cookie(sessionName,'',0)]);
  }
  return null;
}
