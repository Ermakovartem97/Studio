import { savedKey } from './personal-connections.mjs';
import { json } from './http.mjs';
import { studioWriteAllowed, studioWriteParams } from './studio-access.mjs';
import { connections, visibleAgents } from './agents.mjs';

import { providers, validKey, authHeaders } from './providers.mjs';

export async function generate(network,config,persona,prompt) {
  const base=providers.get(config.provider);
  if (!base) return null;
  const claude=config.provider==='Claude';
  const url=base+(claude?'/messages':'/chat/completions');
  const headers={'Content-Type':'application/json',...authHeaders(config.provider,config.key)};
  const messages=[{role:'user',content:prompt}];
  const body={model:config.model,messages,[config.provider==='OpenAI'?'max_completion_tokens':'max_tokens']:900};
  if (claude && persona) body.system=persona;
  else if (persona) messages.unshift({role:'system',content:persona});
  try {
    const response=await network(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(25000),
      headers,body:JSON.stringify(body)});
    if (response.ok) {
      const result=await response.json();
      const answer=claude?result.content?.filter(c=>c.type==='text').map(c=>c.text).join('\n'):
        result.choices?.[0]?.message?.content;
      if (typeof answer==='string' && answer.trim()) return answer.slice(0,12000);
    }
  } catch { /* Do not log prompts, credentials or provider responses. */ }
  return null;
}

export async function assistant(request,env,access,email,initialCreator,userId) {
  if (access.role==='viewer' || access.hiddenModules.includes('tasks')) return json({message:'Нет доступа к помощнику.'},403);
  const input=request.method==='GET'?{}:await request.json().catch(()=>null);
  const agent=input?.agent ? (await visibleAgents(env.DB,access,email,String(input.agent)))[0] : null;
  if (input?.agent && (!agent?.enabled || agent.revision!==input.revision)) return json({message:'Агент изменился или недоступен. Обнови список.'},409);
  if (!agent?.personal && (input?.key || input?.credential)) return json({message:'Личный ключ не используется для подключений студии.'},400);
  const config=agent?.personal ? {provider:agent.connection,model:agent.personalModel,key:input.key} :
    connections(env,access.id).find(c=>c.alias===(agent?.connection ?? 'default'));
  if (!config) return json({message:'Подключение для этой студии ещё не настроено.'},503);
  if (request.method==='GET') return json({model:config.model});
  if (typeof input?.prompt!=='string' || !input.prompt.trim() || input.prompt.length>6000) {
    return json({message:'Введи запрос до 6000 символов.'},400);
  }
  if (input.model!==config.model || input.provider!==config.provider) return json({message:'Подключение изменилось. Открой помощника заново.'},409);
  if (agent?.personal && input.credential) {
    config.key=await savedKey(env,userId,agent.connection,input.credential);
    if (!config.key) return json({message:'Перепроверь подключение в профиле и открой помощника заново.'},409);
  }
  if (!validKey(config.key)) return json({message:'Введи свой API-ключ выбранного провайдера.'},400);
  const hour=Math.floor(Date.now()/3600000);
  const quota=await env.DB.prepare(`INSERT INTO studio_ai_usage (studio_id,hour,requests)
    SELECT ?,?,1 WHERE ${studioWriteAllowed}
    ON CONFLICT(studio_id) DO UPDATE SET hour=excluded.hour,
      requests=CASE WHEN hour=excluded.hour THEN requests+1 ELSE 1 END
    WHERE hour<>excluded.hour OR requests<30`)
    .bind(access.id,hour,...studioWriteParams(access,email,initialCreator)).run();
  if (!quota.meta.changes) return json({message:'Проверь доступ или дождись следующего часа. Лимит студии — 30 запусков в час.'},429);
  const answer=await generate(env.network,config,agent?.persona,input.prompt);
  return answer ? json({answer}) : json({message:'Нет ответа от провайдера. Проверь модель, ключ и баланс.'},502);
}
