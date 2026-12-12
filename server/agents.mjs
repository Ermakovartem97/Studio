import { json } from './http.mjs';
import { studioManagers, studioPersonId, studioTaskAssignees, studioWriteAllowed, studioWriteParams } from './studio-access.mjs';

export const endpoints=new Map([
  ['OpenRouter','https://openrouter.ai/api/v1/chat/completions'],
  ['OpenAI','https://api.openai.com/v1/chat/completions'],
  ['Claude','https://api.anthropic.com/v1/messages'],
  ['Z.ai','https://api.z.ai/api/paas/v4/chat/completions'],
  ['Kimi','https://api.moonshot.ai/v1/chat/completions'],
]);

export function connections(env,id) {
  try {
    const configured=JSON.parse(env.AI_CONNECTIONS || '{}')?.[id];
    const legacy=JSON.parse(env.OPENROUTER_STUDIOS || '{}')?.[id];
    const list=configured ?? (legacy ? {default:{...legacy,provider:'OpenRouter'}} : {});
    return Object.entries(list).filter(([alias,c])=>/^[a-zA-Z0-9_-]{1,32}$/.test(alias) &&
      endpoints.has(c?.provider) && typeof c.key==='string' && c.key.trim() &&
      typeof c.model==='string' && c.model.trim()).map(([alias,c])=>({alias,provider:c.provider,model:c.model,key:c.key}));
  } catch { return []; }
}

// Listing and execution use the same policy. Personal profiles have no manager override.
export async function visibleAgents(db,access,email,id=null) {
  const self=await studioPersonId(access.id,email);
  const {results}=await db.prepare(`WITH profiles AS (
    SELECT id,revision,name,persona,connection,managers_only AS managersOnly,enabled,daily,
      last_day AS lastDay,report,personal_model AS personalModel,audience,
      owner_email IS NOT NULL AS personal,
      CASE WHEN owner_email IS NULL THEN ? ELSE owner_email=? END AS editable
    FROM studio_agents WHERE studio_id=? AND (? IS NULL OR id=?))
    SELECT * FROM profiles WHERE editable OR (enabled AND
      ((audience IS NULL AND managersOnly=0) OR EXISTS(SELECT 1 FROM json_each(audience) WHERE value=?)))
    ORDER BY name`).bind(Number(studioManagers.has(access.role)),email,access.id,id,id,self).all();
  return results.map(row=>({...row,report:access.hiddenModules.includes('tasks')?null:row.report,
    audience:row.editable && row.audience?JSON.parse(row.audience):null}));
}

export async function agents(request,env,access,email,initialCreator,userId) {
  const manager=studioManagers.has(access.role);
  const denied=()=>json({message:'Нет доступа к настройкам агента.'},403);
  if (access.role==='viewer') return denied();
  const db=env.DB;
  const list=connections(env,access.id);
  if (request.method==='GET') {
    return json({self:await studioPersonId(access.id,email),canSchedule:access.role==='creator' && Boolean(env.cronReady),
      agents:await visibleAgents(db,access,email),providers:[...endpoints.keys()],
      connections:list.map(({alias,model,provider})=>({alias,model,provider}))});
  }
  const input=await request.json().catch(()=>null);
  const {id,revision,name,persona,connection,managersOnly,enabled,personalModel}=input ?? {};
  const personal=input?.personal===true;
  if (!personal && !manager) return denied();
  const owner=personal?email:null;
  if (!Number.isSafeInteger(revision) || revision<0 || (revision && (typeof id!=='string' || !/^[0-9a-f-]{36}$/.test(id)))) {
    return json({message:'Проверь версию агента.'},400);
  }
  const daily=input.daily===true && enabled===true;
  if (daily && (personal || access.role!=='creator' || !env.cronReady || access.hiddenModules.includes('tasks'))) {
    return json({message:'Расписание доступно создателю только для агента студии с подключёнными задачами и CRON_SECRET.'},403);
  }
  if (daily && await db.prepare('SELECT 1 FROM studio_agents WHERE studio_id=? AND daily=1 AND id<>?')
    .bind(access.id,revision?id:'').first()) return json({message:'Сначала отключи расписание у другого агента.'},409);
  const allowed=studioWriteParams(access,email,initialCreator);
  const match=`studio_id=? AND id=? AND revision=? AND owner_email IS ? AND ${studioWriteAllowed}`;
  let result;
  if (input.remove===true && revision) {
    result=await db.prepare('DELETE FROM studio_agents WHERE '+match).bind(access.id,id,revision,owner,...allowed).run();
  } else {
    const validConnection=personal ? endpoints.has(connection) && typeof personalModel==='string' &&
      /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,159}$/.test(personalModel) :
      typeof connection==='string' && /^[a-zA-Z0-9_-]{1,32}$/.test(connection) &&
      (!enabled || list.some(c=>c.alias===connection));
    if (typeof name!=='string' || !name.trim() || name.length>48 ||
        typeof persona!=='string' || !persona.trim() || persona.length>1800 ||
        typeof enabled!=='boolean' || typeof managersOnly!=='boolean' || !validConnection) {
      return json({message:'Проверь имя, инструкции и подключение. Для личного агента укажи API-идентификатор модели.'},400);
    }
    const audience=input.audience ?? (personal && !input.shareTeam ? [] : null);
    if (audience!==null) {
      if (!Array.isArray(audience) || audience.length>100) return json({message:'Проверь список доступа.'},400);
      if (audience.length) {
        const people=await studioTaskAssignees(db,access,email,userId,false,true);
        const ids=new Set(people.map(person=>person.id));
        if (audience.some(person=>!ids.has(person))) return json({message:'Состав команды изменился. Проверь доступ.'},409);
      }
    }
    const fields=[name.trim(),persona.trim(),connection,Number(!personal && managersOnly),Number(enabled),Number(daily),
      personal?personalModel:null,audience===null?null:JSON.stringify([...new Set(audience)])];
    result=revision ? await db.prepare(`UPDATE OR IGNORE studio_agents SET name=?,persona=?,connection=?,managers_only=?,enabled=?,daily=?,report=NULL,
      personal_model=?,audience=?,revision=revision+1 WHERE ${match}`)
      .bind(...fields,access.id,id,revision,owner,...allowed).run() :
      await db.prepare(`INSERT OR IGNORE INTO studio_agents(studio_id,id,revision,name,persona,connection,managers_only,enabled,daily,personal_model,audience,owner_email)
        SELECT ?,?,1,?,?,?,?,?,?,?,?,? WHERE ${studioWriteAllowed} AND (SELECT count(*) FROM studio_agents WHERE studio_id=? AND owner_email IS ?)<12`)
        .bind(access.id,crypto.randomUUID(),...fields,owner,...allowed,access.id,owner).run();
  }
  if (!result.meta.changes) return json({message:'Проверь права и обнови список. Лимит — 12 профилей на владельца в студии.'},409);
  return json({saved:true});
}
