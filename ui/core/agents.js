import { button, disclosure, esc, options } from './ui.js';
import { studioEndpoint } from './studio-directory.js';

export async function aiRequest(view,body) {
  const response=await fetch(studioEndpoint('/api/workspace')+'&view='+view,{cache:'no-store',...(body?{
    method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
  const result=await response.json().catch(()=>null);
  if (!response.ok || !result) throw new Error(result?.message || 'Нет ответа от студии.');
  return result;
}

export function agentsPanel(personal=false) {
  const title=personal?'Мои агенты':'ИИ-агенты';
  const description=personal?'Свой ключ · доступ только тебе или выбранным коллегам':'Персоны, подключения и доступ к запуску';
  return `<section class="studio-team-section">${disclosure(title,`
    <div data-agent-list></div><div data-agent-editor></div>
    <p role="status" class="meta"></p>`,{attributes:personal?'data-agents="personal"':'data-agents="studio"',description})}</section>`;
}

function accessLevel(agent) {
  if (agent.audience?.length) return 'selected';
  if (agent.personal) return agent.audience===null?'team':'private';
  return agent.managersOnly===0?'team':'managers';
}

function editor(agent,{connections,providers,canSchedule},people) {
  const personal=agent.personal;
  const choices=personal ? Object.fromEntries(providers.map(p=>[p,p])) :
    Object.fromEntries(connections.map(c=>[c.alias,c.alias+' · '+c.provider+' / '+c.model]));
  const alias=agent.connection || (personal?'OpenRouter':connections[0]?.alias || 'default');
  if (!Object.hasOwn(choices,alias)) choices[alias]=alias+' · нет подключения';
  const rights={...(personal?{private:'Только я'}:{managers:'Создатель и администраторы'}),
    selected:personal?'Я и выбранные коллеги':'Руководители и выбранные коллеги',team:'Все с правом редактирования'};
  const level=accessLevel(agent);
  return `<div class="agent-fields">
    <label>Имя<input data-name maxlength="48" placeholder="Например, Лена · UX" value="${esc(agent.name)}"></label>
    <label>Персона и инструкции<textarea rows="5" data-persona maxlength="1800" placeholder="Ты UX-редактор. Проверь сценарий и предложи три улучшения с критериями проверки.">${esc(agent.persona)}</textarea></label>
    <p class="meta">Инструкции видны тем, кто запускает агента. Не вставляй ключи и пароли.</p>
    <div class="day-options">
      <label>${personal?'Провайдер':'Подключение'}<select data-connection>${options(choices,alias)}</select></label>
      ${personal?`<label>Модель<input data-model-id maxlength="160" placeholder="ID модели из API" value="${esc(agent.personalModel)}"></label>`:''}
    </div>
    <div class="day-options">
      <label>Кто может запускать<select data-rights>${options(rights,level)}</select></label>
      <label>Состояние<select data-state>${options({off:'На паузе',on:'Активен'},agent.enabled?'on':'off')}</select></label>
    </div>
    <div class="agent-people" data-people ${level==='selected'?'':'hidden'}>
      ${people.map(p=>`<label><input type="checkbox" value="${esc(p.id)}" ${agent.audience?.includes(p.id)?'checked':''}>${esc(p.name)} · ${esc(p.id.slice(0,6))}</label>`).join('') || '<span class="meta">Других участников с правом редактирования пока нет.</span>'}
    </div>
    ${personal?'<p class="meta">Каждый запускает агента со своим API-ключом. Введи его при запуске в обзоре или задаче. Доступ можно отозвать в любой момент.</p>':`
    <label>Режим<select data-mode ${canSchedule?'':'disabled'}>${options({manual:'По запросу',daily:'По запросу и раз в день'},agent.daily?'daily':'manual')}</select></label>
    <p class="meta">${canSchedule?'Один агент студии может готовить сводку в 9–10 утра по Москве. Передаются названия, сроки и высокий приоритет до 20 открытых задач. Сводка видна тем, кому разрешён запуск.':'Для расписания нужны права создателя и CRON_SECRET в Vercel.'} Агент не может менять записи.</p>`}
    <div class="actions">${button('Сохранить агента','','data-save-agent','primary')}${button('Отмена','','data-cancel-agent','quiet')}
      ${agent.id?button('Удалить','','data-remove-agent','quiet danger'):''}</div></div>`;
}

export function bindAgents(main) {
  main.addEventListener('toggle',async event=>{
    const panel=event.target;
    if (!panel.matches('[data-agents][open]') || panel.dataset.loading || panel.querySelector('.agent-fields')) return;
    const personal=panel.dataset.agents==='personal';
    const list=panel.querySelector('[data-agent-list]');
    const form=panel.querySelector('[data-agent-editor]');
    const status=panel.querySelector('[role=status]');
    const errorText=e=>e instanceof TypeError?'Проверь подключение к студии.':e.message;
    async function refresh() {
      status.textContent='Загружаем агентов…';
      panel.dataset.loading='true';
      try {
        const [catalog,{people}]=await Promise.all([aiRequest('agents'),aiRequest('agent-people')]);
        const {connections,canSchedule}=catalog;
        const agents=catalog.agents.filter(a=>Boolean(a.personal)===personal && a.editable);
        const labels={private:'Только я',selected:'Выбранные коллеги',team:'Команда',managers:'Руководители'};
        list.innerHTML=`<ul class="studio-member-list">${agents.map(a=>`<li><div><strong>${esc(a.name)}</strong>
          <div class="meta">${a.daily?'Ежедневно':a.enabled?'Активен':'На паузе'} · ${labels[accessLevel(a)]} · ${esc(a.connection)}</div></div>
          ${button('Изменить','','data-edit="'+a.id+'"','quiet')}</li>`).join('')}</ul>
          ${personal || connections.length?'':'<p class="meta">Подключений пока нет. Можно сохранить агента на паузе. Для запуска настрой AI_CONNECTIONS на сервере.</p>'}
          ${button('＋ Добавить агента','','data-edit=""')}`;
        status.textContent='';
        list.onclick=e=>{
          const control=e.target.closest('[data-edit]');
          if (!control) return;
          const agent=agents.find(a=>a.id===control.dataset.edit) || {revision:0,personal,enabled:personal};
          list.hidden=true;
          form.innerHTML=editor(agent,catalog,people);
          if (personal) form.querySelector('[data-model-id]').autocomplete='off';
          const field=key=>form.querySelector('[data-'+key+']');
          field('rights').onchange=()=>{field('people').hidden=field('rights').value!=='selected';};
          field('name').focus();
          form.onkeydown=ev=>{ if (ev.key==='Enter' && ev.target.matches('input')) ev.preventDefault(); };
          form.onclick=async ev=>{
            const target=ev.target.closest('button');
            if (!target || form.ariaBusy==='true') return;
            const remove=target.hasAttribute('data-remove-agent');
            if (remove && !confirm('Удалить агента «'+agent.name+'»?')) return;
            status.textContent='';
            if (!target.hasAttribute('data-cancel-agent')) {
              const level=field('rights').value;
              const audience=level==='selected'?[...field('people').querySelectorAll('input:checked')].map(el=>el.value):null;
              if (!remove && audience?.length===0) { status.textContent='Выбери хотя бы одного коллегу.'; return; }
              const daily=!personal && canSchedule && !remove && field('mode').value==='daily' && field('state').value==='on';
              if (agent.daily && !canSchedule && !remove && !confirm('Сохранение отключит расписание. Продолжить?')) return;
              if (daily && !confirm('Разрешить ежедневную передачу до 20 открытых задач провайдеру без предварительного просмотра? Это расходует бюджет подключения.')) return;
              form.ariaBusy='true';
              try {
                await aiRequest('agents',{id:agent.id,revision:agent.revision,remove,daily,personal,audience,shareTeam:level==='team',
                  personalModel:field('model-id')?.value.trim(),
                  name:field('name').value,persona:field('persona').value,connection:field('connection').value,
                  enabled:field('state').value==='on',managersOnly:field('rights').value==='managers'});
              } catch (e) { status.textContent=errorText(e); return; }
              finally { form.ariaBusy='false'; }
              await refresh();
            }
            form.replaceChildren();
            list.hidden=false;
          };
        };
      } catch (e) { status.textContent=errorText(e); }
      finally { delete panel.dataset.loading; }
    }
    await refresh();
  },true);
}
