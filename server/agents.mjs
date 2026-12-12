import { json } from './http.mjs';
import { studioManagers, studioWriteAllowed, studioWriteParams } from './studio-access.mjs';

export function connections(env,id) {
  try {
    const configured=JSON.parse(env.AI_CONNECTIONS || '{}')?.[id];
    const legacy=JSON.parse(env.OPENROUTER_STUDIOS || '{}')?.[id];
    const list=configured ?? (legacy ? {default:{...legacy,provider:'OpenRouter'}} : {});
    return Object.entries(list).filter(([alias,c])=>/^[a-zA-Z0-9_-]{1,32}$/.test(alias) &&
      ['OpenRouter','OpenAI'].includes(c?.provider) && typeof c.key==='string' && c.key.trim() &&
      typeof c.model==='string' && c.model.trim()).map(([alias,c])=>({alias,provider:c.provider,model:c.model,key:c.key}));
  } catch { return []; }
}

export async function agents(request,env,access,email,initialCreator) {
  const manager=studioManagers.has(access.role);
  if (!manager && (request.method!=='GET' || access.role==='viewer')) return json({message:'Нет доступа к настройкам агентов.'},403);
  const db=env.DB;
  const list=connections(env,access.id);
  if (request.method==='GET') {
    const {results}=await db.prepare(`SELECT id,revision,name,persona,connection,managers_only AS managersOnly,enabled,daily,last_day AS lastDay,report
      FROM studio_agents WHERE studio_id=? AND (? OR (enabled=1 AND managers_only=0)) ORDER BY name`)
      .bind(access.id,Number(manager)).all();
    if (access.hiddenModules.includes('tasks')) for (const agent of results) agent.report=null;
    return json({canSchedule:access.role==='creator' && Boolean(env.cronReady),agents:results,connections:list.map(({alias,model,provider})=>({alias,model,provider}))});
  }
  const input=await request.json().catch(()=>null);
  const {id,revision,name,persona,connection,managersOnly,enabled}=input ?? {};
  if (!Number.isSafeInteger(revision) || revision<0 || (revision && !/^[0-9a-f-]{36}$/.test(id))) {
    return json({message:'Проверь версию агента.'},400);
  }
  const daily=input.daily===true && enabled===true;
  if (daily && (access.role!=='creator' || !env.cronReady || access.hiddenModules.includes('tasks'))) {
    return json({message:'Для расписания нужны права создателя, модуль задач и CRON_SECRET на сервере.'},403);
  }
  if (daily && await db.prepare('SELECT 1 FROM studio_agents WHERE studio_id=? AND daily=1 AND id<>?')
    .bind(access.id,id || '').first()) return json({message:'Сначала отключи расписание у другого агента.'},409);
  const allowed=studioWriteParams(access,email,initialCreator);
  let result;
  if (input.remove===true && revision) {
    result=await db.prepare(`DELETE FROM studio_agents WHERE studio_id=? AND id=? AND revision=? AND ${studioWriteAllowed}`)
      .bind(access.id,id,revision,...allowed).run();
  } else {
    if (typeof name!=='string' || !name.trim() || name.length>48 ||
        typeof persona!=='string' || !persona.trim() || persona.length>1800 ||
        typeof enabled!=='boolean' || typeof managersOnly!=='boolean' ||
        typeof connection!=='string' || !/^[a-zA-Z0-9_-]{1,32}$/.test(connection) ||
        (enabled && !list.some(c=>c.alias===connection))) {
      return json({message:'Заполни имя и инструкции. Для включения нужно рабочее подключение.'},400);
    }
    const fields=[name.trim(),persona.trim(),connection,Number(managersOnly),Number(enabled),Number(daily)];
    result=revision ? await db.prepare(`UPDATE OR IGNORE studio_agents SET name=?,persona=?,connection=?,managers_only=?,enabled=?,daily=?,report=NULL,
      revision=revision+1 WHERE studio_id=? AND id=? AND revision=? AND ${studioWriteAllowed}`)
      .bind(...fields,access.id,id,revision,...allowed).run() :
      await db.prepare(`INSERT OR IGNORE INTO studio_agents(studio_id,id,revision,name,persona,connection,managers_only,enabled,daily)
        SELECT ?,?,1,?,?,?,?,?,? WHERE ${studioWriteAllowed} AND (SELECT count(*) FROM studio_agents WHERE studio_id=?)<12`)
        .bind(access.id,crypto.randomUUID(),...fields,...allowed,access.id).run();
  }
  if (!result.meta.changes) return json({message:'Проверь права и обнови список. В студии может быть до 12 агентов.'},409);
  return json({saved:true});
}
