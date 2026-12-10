import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { guestSessionAge, newSession } from './vercel-auth.mjs';

const json=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
const failure=(message,status)=>json({message},status);
const expired=()=>failure('Приглашение недоступно. Попроси создателя выдать новое.',404);
const signIn=()=>json({message:'Войди в Yatam.',code:'sign_in_required'},401);
const permission=(studio,email)=>`EXISTS (SELECT 1 FROM studios s WHERE s.id=${studio} AND s.archived=0
  AND (s.creator_email=${email} OR EXISTS (SELECT 1 FROM studio_members m
  WHERE m.studio_id=s.id AND m.email=${email} AND m.role='admin')))`;
const available=`i.revoked=0 AND i.accepted_email IS NULL AND i.expires_at>? AND
  ${permission('i.studio_id','i.issuer_email')}`;
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const tokenFormat=/^[A-Za-z0-9_-]{43}$/;
const githubFormat=/^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i;
const hash=token=>createHash('sha256').update(token).digest('hex');
const publicFields='i.id, i.studio_id AS studioId, s.name, i.role, i.expires_at AS expiresAt';
const joinStudios='studio_invitations i JOIN studios s ON s.id=i.studio_id';
const alreadyMember=`(s.creator_email=? OR EXISTS (SELECT 1 FROM studio_members m WHERE m.studio_id=s.id AND m.email=?))`;

async function githubRecipient(login,network) {
  const response=await network('https://api.github.com/users/'+encodeURIComponent(login),{
    headers:{Accept:'application/vnd.github+json','User-Agent':'Studio'},signal:AbortSignal.timeout(6000),
  });
  if (response.status===404) return null;
  if (!response.ok) throw new Error('GitHub unavailable');
  const account=await response.json();
  return account.type==='User' && Number.isSafeInteger(account.id) && account.id>0 &&
    typeof account.login==='string' && githubFormat.test(account.login)
    ? {id:'github:'+account.id,login:account.login} : null;
}

async function listInvitations(url,db,session) {
  const studio=url.searchParams.get('studio');
  if (studio!==null) {
    const allowed=await db.prepare(`SELECT ${permission('?','?')} AS allowed`).bind(studio,session.email,session.email).first();
    if (!allowed?.allowed) return failure('Приглашениями управляют создатель и администратор.',403);
    const {results}=await db.prepare(`SELECT i.id, i.github_login AS login, i.role, i.expires_at AS expiresAt
      FROM studio_invitations i WHERE i.studio_id=? AND ${available} ORDER BY i.expires_at DESC LIMIT 50`)
      .bind(studio,Date.now()).all();
    return json({invitations:results});
  }
  const {results}=await db.prepare(`SELECT ${publicFields} FROM ${joinStudios} WHERE i.github_id=?
    AND ${available} AND NOT ${alreadyMember} ORDER BY i.expires_at DESC LIMIT 50`)
    .bind(session.github_id,Date.now(),session.email,session.email).all();
  return json({invitations:results});
}

async function createInvitation(input,db,session,network) {
  const studio=input.studio;
  const login=typeof input.login==='string'?input.login.trim().replace(/^@/,''):'';
  const role=input.role;
  if (studio!=='main' && (typeof studio!=='string' || !uuid.test(studio))) return failure('Выбери студию.',400);
  if (!['member','viewer',...(login?['admin']:[])].includes(role)) return failure('Выбери доступную роль.',400);
  if (login && !githubFormat.test(login)) return failure('Укажи ник GitHub, например octocat.',400);
  const allowed=await db.prepare(`SELECT ${permission('?','?')} AS allowed`).bind(studio,session.email,session.email).first();
  if (!allowed?.allowed) return failure('Приглашениями управляют создатель и администратор.',403);
  let recipient=null;
  if (login) {
    try { recipient=await githubRecipient(login,network); }
    catch { return failure('GitHub временно не отвечает. Повтори попытку позже.',503); }
    if (!recipient) return failure('Не нашёл пользователя GitHub с таким ником.',404);
    if (recipient.id===session.github_id) return failure('У тебя уже есть доступ к этой студии.',409);
  }
  const token=recipient?null:randomBytes(32).toString('base64url');
  const id=randomUUID();
  const now=Date.now(), expiresAt=now+7*24*60*60*1000;
  const result=await db.prepare(`INSERT INTO studio_invitations
    (id,studio_id,issuer_email,github_id,github_login,token_hash,role,expires_at)
    SELECT ?,?,?,?,?,?,?,? WHERE ${permission('?','?')}
    AND (SELECT count(*) FROM studio_invitations i WHERE i.studio_id=? AND ${available})<50
    AND (? IS NULL OR NOT EXISTS (SELECT 1 FROM studio_invitations i WHERE i.studio_id=? AND i.github_id=? AND ${available}))`)
    .bind(id,studio,session.email,recipient?.id??null,recipient?.login??null,token?hash(token):null,role,expiresAt,
      studio,session.email,session.email,studio,now,recipient?.id??null,studio,recipient?.id??null,now).run();
  if (!result.meta.changes) return failure('Приглашение уже есть, достигнут лимит или права изменились.',409);
  return json({id,token,login:recipient?.login,expiresAt},201);
}

async function useInvitation(input,db,session) {
  const byLink=typeof input.token==='string' && tokenFormat.test(input.token);
  if (!byLink && (input.action!=='accept' || typeof input.id!=='string' || !uuid.test(input.id))) return expired();
  const selector=byLink?'i.token_hash=?':'i.id=? AND i.github_id=?';
  const args=byLink?[hash(input.token)]:[input.id,session.github_id];
  const now=Date.now();
  if (input.action==='inspect') {
    const row=await db.prepare(`SELECT ${publicFields} FROM ${joinStudios} WHERE ${selector} AND ${available}`)
      .bind(...args,now).first();
    return row?json({invitation:row}):expired();
  }
  // The UPDATE and its trigger grant membership and consume the invitation together.
  const accepted=await db.prepare(`UPDATE studio_invitations SET accepted_email=? WHERE id=(
    SELECT i.id FROM ${joinStudios} WHERE ${selector} AND ${available} AND NOT ${alreadyMember}
  ) RETURNING studio_id AS studioId`).bind(session.email,...args,now,session.email,session.email).first();
  if (accepted) return json(accepted);
  const current=await db.prepare(`SELECT i.studio_id AS studioId FROM ${joinStudios} WHERE ${selector}
    AND s.archived=0 AND (${available} OR i.accepted_email=?) AND ${alreadyMember}`)
    .bind(...args,now,session.email,session.email,session.email).first();
  return current?json(current):expired();
}

async function redeemGuestInvitation(input,db) {
  if (typeof input.token!=='string' || !tokenFormat.test(input.token)) return expired();
  const token=hash(input.token);
  const now=Date.now();
  if (input.action==='guest-inspect') {
    const row=await db.prepare(`SELECT s.name, i.role FROM ${joinStudios}
      WHERE i.token_hash=? AND ${available}`).bind(token,now).first();
    return row?json({invitation:row}):expired();
  }
  const name=typeof input.name==='string'?input.name.trim():'';
  if (!name || name.length>60 || /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(name)) {
    return failure('Введи имя длиной до 60 символов.',400);
  }
  const id=randomUUID();
  const userId='guest:'+id, email=id+'@guests.yatam.invalid';
  const session=newSession(guestSessionAge);
  // The token is consumed, membership granted and the session created in one write batch.
  const [accepted]=await db.batch([
    {sql:`UPDATE studio_invitations SET accepted_email=? WHERE id=(
      SELECT i.id FROM ${joinStudios} WHERE i.token_hash=? AND ${available}
    ) RETURNING studio_id AS studioId`,args:[email,token,now]},
    {sql:`INSERT INTO studio_auth_accounts (email,user_id,display_name) SELECT ?,?,?
      FROM studio_invitations WHERE token_hash=? AND accepted_email=?`,args:[email,userId,name,token,email]},
    {sql:`INSERT INTO studio_auth_sessions (token_hash,user_id,email,expires_at)
      SELECT ?,user_id,email,? FROM studio_auth_accounts WHERE email=?`,args:[session.hash,session.expiresAt,email]},
    {sql:`INSERT INTO personal_profiles (user_id,revision,payload) SELECT user_id,1,?
      FROM studio_auth_accounts WHERE email=?`,args:[JSON.stringify({name,avatar:'initials'}),email]},
  ]);
  if (!accepted.rows.length) return expired();
  return Response.json({studioId:accepted.rows[0].studioId},{headers:{'Cache-Control':'no-store','Set-Cookie':session.cookie}});
}

export async function invitationRoute(request,url,db,session,network) {
  if (request.method==='GET') return session?listInvitations(url,db,session):signIn();
  if (request.method!=='POST') return failure('Метод недоступен.',405);
  if (request.headers.get('origin')!==url.origin) return failure('Запрос с другого сайта.',403);
  if (!request.headers.get('content-type')?.startsWith('application/json')) return failure('Ожидался JSON.',415);
  const text=await request.text();
  if (text.length>4096) return failure('Запрос слишком длинный.',413);
  let input;
  try { input=JSON.parse(text); } catch { return failure('Неверный формат данных.',400); }
  if (!input || typeof input!=='object') return failure('Неверный формат данных.',400);
  if (input.action==='guest-inspect' || input.action==='guest-accept') {
    return session?failure('Ты уже вошёл. Прими приглашение со своего аккаунта.',409):redeemGuestInvitation(input,db);
  }
  if (!session) return signIn();
  if (input.action==='create') return createInvitation(input,db,session,network);
  if (input.action==='inspect' || input.action==='accept') return useInvitation(input,db,session);
  if (input.action==='revoke' && typeof input.id==='string' && uuid.test(input.id)) {
    const result=await db.prepare(`UPDATE studio_invitations SET revoked=1 WHERE id=? AND accepted_email IS NULL
      AND ${permission('studio_invitations.studio_id','?')}`).bind(input.id,session.email,session.email).run();
    return result.meta.changes?json({revoked:true}):expired();
  }
  return failure('Неизвестное действие.',400);
}
