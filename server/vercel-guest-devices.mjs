import { createHash, randomBytes } from 'node:crypto';
import { guestSessionAge, newSession } from './vercel-auth.mjs';

const digest=value=>createHash('sha256').update(value).digest('hex');
const lifetime=10*60*1000;
const tokenFormat=/^[A-Za-z0-9_-]{43}$/;
const studioFormat=/^(?:main|[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/;
const json=(value,status=200,headers={})=>Response.json(value,{status,headers:{'Cache-Control':'no-store',...headers}});
const failure=(message,status)=>json({message},status);
const unavailable=()=>failure('Ссылка уже использована или больше не действует. Создай новую на устройстве, где ты уже вошёл.',404);
const activeMember=studio=>`EXISTS (SELECT 1 FROM studios s JOIN studio_members m ON m.studio_id=s.id
  WHERE s.id=${studio} AND s.archived=0 AND m.email=source.email)`;

async function createLink(db,session,studioId) {
  if (!session?.user_id.startsWith('guest:')) return failure('Ссылка для другого устройства доступна из гостевого профиля.',403);
  if (typeof studioId!=='string' || !studioFormat.test(studioId)) return failure('Сначала открой студию.',400);
  const token=randomBytes(32).toString('base64url');
  const now=Date.now(), expiresAt=now+lifetime;
  await db.prepare('DELETE FROM studio_guest_device_links WHERE expires_at<=?').bind(now).run();
  const result=await db.prepare(`INSERT INTO studio_guest_device_links (token_hash,source_session_hash,studio_id,expires_at)
    SELECT ?, source.token_hash, ?, MIN(source.expires_at,?) FROM studio_auth_sessions source
    WHERE source.token_hash=? AND source.expires_at>? AND ${activeMember('?')}
    ON CONFLICT(source_session_hash) DO UPDATE SET token_hash=excluded.token_hash, studio_id=excluded.studio_id,
      expires_at=excluded.expires_at RETURNING expires_at`)
    .bind(digest(token),studioId,expiresAt,session.session_hash,now,studioId).first();
  return result?json({token,expiresAt:result.expires_at},201):failure('Вход или доступ к студии уже закончился.',403);
}

async function acceptLink(db,session,token) {
  if (session) return failure('Ты уже вошёл на этом устройстве. Выйди из текущего аккаунта или открой ссылку в другом профиле браузера.',409);
  if (typeof token!=='string' || !tokenFormat.test(token)) return unavailable();
  const tokenHash=digest(token), now=Date.now(), destination=newSession(guestSessionAge);
  const [,consumed]=await db.batch([
    {sql:`INSERT INTO studio_auth_sessions (token_hash,user_id,email,expires_at)
      SELECT ?, source.user_id, source.email, ? FROM studio_guest_device_links link
      JOIN studio_auth_sessions source ON source.token_hash=link.source_session_hash
      JOIN studio_auth_accounts account ON account.email=source.email AND account.user_id=source.user_id
      WHERE link.token_hash=? AND link.expires_at>? AND source.expires_at>? AND source.user_id LIKE 'guest:%'
      AND ${activeMember('link.studio_id')}`,
    args:[destination.hash,destination.expiresAt,tokenHash,now,now]},
    {sql:`DELETE FROM studio_guest_device_links WHERE token_hash=?
      AND EXISTS (SELECT 1 FROM studio_auth_sessions WHERE token_hash=?) RETURNING studio_id AS studioId`,
    args:[tokenHash,destination.hash]},
  ]);
  return consumed.rows.length?json({studioId:consumed.rows[0].studioId},200,{'Set-Cookie':destination.cookie}):unavailable();
}

export async function guestDeviceRoute(request,origin,db,session) {
  if (request.headers.get('origin')!==origin) return failure('Запрос с другого сайта.',403);
  if (!request.headers.get('content-type')?.startsWith('application/json')) return failure('Ожидался JSON.',415);
  let input;
  try {
    const body=await request.text();
    if (body.length>1024) return failure('Запрос слишком длинный.',413);
    input=JSON.parse(body);
  } catch { return failure('Неверный формат данных.',400); }
  if (input?.action==='create-device-link') return createLink(db,session,input.studio);
  if (input?.action==='accept-device-link') return acceptLink(db,session,input.token);
  return failure('Неизвестное действие.',400);
}
