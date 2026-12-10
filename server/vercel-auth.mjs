import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const sessionName='__Host-studio-session';
const flowName='__Host-studio-oauth';
const week=7*24*60*60;
const random=()=>randomBytes(32).toString('base64url');
const digest=value=>createHash('sha256').update(value).digest('hex');
const validToken=value=>typeof value==='string' && /^[A-Za-z0-9_-]{43}$/.test(value);
const allowedStudio=value=>value==='main' || /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(value ?? '') ? value : '';
const allowedEmail=(alias)=>`(EXISTS (SELECT 1 FROM studios s WHERE s.creator_email=${alias}.email)
  OR EXISTS (SELECT 1 FROM studio_members m JOIN studios s ON s.id=m.studio_id
    WHERE m.email=${alias}.email AND s.archived=0))`;

function cookie(name,value,age) {
  return `${name}=${value}; Path=/; Max-Age=${age}; Secure; HttpOnly; SameSite=Lax`;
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
  return await db.prepare(`SELECT a.user_id, a.email FROM studio_auth_sessions a
    WHERE a.token_hash=? AND a.expires_at>? AND ${allowedEmail('a')}`).bind(digest(token),Date.now()).first();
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
  const headers={Accept:'application/vnd.github+json',Authorization:'Bearer '+token,'User-Agent':'Studio'};
  const [user,emails]=await Promise.all(['/user','/user/emails'].map(async path=>{
    const result=await network('https://api.github.com'+path,{headers,signal:AbortSignal.timeout(6000)});
    return result.ok ? result.json() : null;
  }));
  const email=Array.isArray(emails) && emails.find(item=>item.primary===true && item.verified===true)?.email;
  if (!Number.isSafeInteger(user?.id) || typeof email!=='string' || !email.includes('@')) return;
  return {id:String(user.id),email:email.trim().toLowerCase()};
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
  const userId='github:'+identity.id;
  if (identity.id===env.STUDIO_OWNER_GITHUB_ID) {
    await db.prepare("UPDATE studios SET creator_email=? WHERE id='main' AND creator_email IS NULL").bind(identity.email).run();
  }
  await db.prepare(`INSERT OR IGNORE INTO studio_auth_accounts (email,user_id)
    SELECT candidate.email, ? FROM (SELECT ? AS email) candidate WHERE ${allowedEmail('candidate')}`)
    .bind(userId,identity.email).run();
  const token=random();
  const saved=await db.prepare(`INSERT INTO studio_auth_sessions (token_hash,user_id,email,expires_at)
    SELECT ?, a.user_id, a.email, ? FROM studio_auth_accounts a WHERE a.email=? AND a.user_id=? AND ${allowedEmail('a')}`)
    .bind(digest(token),Date.now()+week*1000,identity.email,userId).run();
  if (!saved.meta.changes) return result('invite');
  const old=readCookie(request,sessionName);
  if (validToken(old)) await db.prepare('DELETE FROM studio_auth_sessions WHERE token_hash=?').bind(digest(old)).run();
  await db.prepare('DELETE FROM studio_auth_sessions WHERE expires_at<=?').bind(Date.now()).run();
  const destination=allowedStudio(studio);
  return redirect(destination?'/?studio='+destination:'/',[clearFlow,cookie(sessionName,token,week)]);
}

export async function authRoute(request,url,origin,env,getDatabase,network) {
  if (url.pathname==='/api/auth/login' && request.method==='GET') return startLogin(url,origin,env);
  if (url.pathname==='/api/auth/callback' && request.method==='GET') return finishLogin(request,url,origin,env,getDatabase,network);
  if (url.pathname==='/api/auth/logout' && request.method==='POST') {
    if (request.headers.get('origin')!==origin) return new Response(null,{status:403});
    const token=readCookie(request,sessionName);
    if (validToken(token)) {
      const db=await getDatabase(env);
      await db.prepare('DELETE FROM studio_auth_sessions WHERE token_hash=?').bind(digest(token)).run();
    }
    return redirect('/',[cookie(sessionName,'',0)]);
  }
  return null;
}
