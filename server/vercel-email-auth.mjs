import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

const minute=60_000, hour=60*minute;
const lifetime=10*minute;
const json=(value,status=200,headers={})=>Response.json(value,{status,headers:{'Cache-Control':'no-store',...headers}});
const failure=(message,status)=>json({message},status);
const unavailable=()=>failure('Отправка кодов сейчас недоступна. Попробуй позже.',503);
const badCode=()=>failure('Код неверный или больше не действует. Проверь письмо или запроси новый код.',400);
const mac=(secret,value)=>createHmac('sha256',secret).update(value).digest('hex');

export const emailLoginEnabled=env=>Boolean(env.RESEND_API_KEY && env.YATAM_EMAIL_FROM && env.GITHUB_CLIENT_SECRET);

async function sendCode(db,request,email,env,network) {
  const now=Date.now();
  const id=randomBytes(32).toString('base64url');
  const code=String(randomInt(100_000_000)).padStart(8,'0');
  const secret=env.GITHUB_CLIENT_SECRET;
  const source=mac(secret,'email-source:'+ (request.headers.get('x-vercel-forwarded-for') || 'unknown'));
  await db.prepare('DELETE FROM studio_email_challenges WHERE created_at<=?').bind(now-24*hour).run();
  const issued=await db.prepare(`INSERT INTO studio_email_challenges (id,email,source,proof,created_at,expires_at)
    SELECT ?,?,?,?,?,?
    WHERE NOT EXISTS (SELECT 1 FROM studio_email_challenges WHERE email=? AND created_at>?)
    AND (SELECT count(*) FROM studio_email_challenges WHERE email=? AND created_at>?)<3
    AND (SELECT count(*) FROM studio_email_challenges WHERE source=? AND created_at>?)<10
    AND (SELECT count(*) FROM studio_email_challenges WHERE created_at>?)<60`)
    .bind(id,email,source,mac(secret,'email-proof:'+id+':'+code),now,now+lifetime,
      email,now-minute,email,now-15*minute,source,now-hour,now-hour).run();
  if (!issued.meta.changes) return failure('Слишком много запросов. Подожди немного или используй последний код из письма.',429);
  const delivered=await network('https://api.resend.com/emails',{
    method:'POST',headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':id},
    body:JSON.stringify({from:env.YATAM_EMAIL_FROM,to:[email],subject:'Код входа в Yatam',
      text:`Код входа в Yatam: ${code}\n\nКод действует 10 минут. Если ты не запрашивал вход, просто проигнорируй это письмо.`}),
    signal:AbortSignal.timeout(6000),
  }).then(response=>response.ok).catch(()=>false);
  if (!delivered) {
    await db.prepare('UPDATE studio_email_challenges SET used=1 WHERE id=?').bind(id).run();
    return unavailable();
  }
  return json({challenge:id});
}

async function verifyCode(db,request,{challenge,code},env,issueSession) {
  if (typeof challenge!=='string' || !/^[A-Za-z0-9_-]{43}$/.test(challenge) ||
      typeof code!=='string' || !/^\d{8}$/.test(code)) return badCode();
  const now=Date.now();
  const row=await db.prepare(`UPDATE studio_email_challenges SET attempts=attempts+1
    WHERE id=? AND expires_at>? AND used=0 AND attempts<5 RETURNING proof`).bind(challenge,now).first();
  const proof=mac(env.GITHUB_CLIENT_SECRET,'email-proof:'+challenge+':'+code);
  if (!row || !timingSafeEqual(Buffer.from(row.proof),Buffer.from(proof))) return badCode();
  const claimed=await db.prepare(`UPDATE studio_email_challenges SET used=1
    WHERE id=? AND expires_at>? AND used=0 RETURNING email`).bind(challenge,Date.now()).first();
  if (!claimed) return badCode();
  await db.prepare(`INSERT INTO studio_auth_accounts (email,user_id) VALUES (?,?) ON CONFLICT(email) DO NOTHING`)
    .bind(claimed.email,'email:'+randomBytes(24).toString('base64url')).run();
  const account=await db.prepare('SELECT user_id FROM studio_auth_accounts WHERE email=?').bind(claimed.email).first();
  const session=await issueSession(db,request,claimed.email,account.user_id);
  return session?json({authenticated:true},200,{'Set-Cookie':session}):unavailable();
}

export async function emailAuthRoute(request,origin,env,getDatabase,network,issueSession) {
  if (!emailLoginEnabled(env)) return failure('Вход по почте ещё не подключён.',404);
  if (request.method!=='POST') return failure('Метод недоступен.',405);
  if (request.headers.get('origin')!==origin) return failure('Запрос с другого сайта.',403);
  if (!request.headers.get('content-type')?.startsWith('application/json')) return failure('Ожидался JSON.',415);
  let input;
  try {
    const body=await request.text();
    if (body.length>1024) return failure('Запрос слишком длинный.',413);
    input=JSON.parse(body);
  } catch { return failure('Неверный формат данных.',400); }
  if (input?.action==='verify') return verifyCode(await getDatabase(env),request,input,env,issueSession);
  if (input?.action!=='send') return failure('Неизвестное действие.',400);
  const email=typeof input.email==='string'?input.email.trim().toLowerCase():'';
  if (email.length>254 || !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(email)) {
    return failure('Укажи рабочий адрес электронной почты.',400);
  }
  return sendCode(await getDatabase(env),request,email,env,network);
}
