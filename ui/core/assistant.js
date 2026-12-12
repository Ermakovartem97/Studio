import { aiRequest } from './agents.js';
import { button, disclosure, options } from './ui.js';

export function assistantPanel(extra='',task=false) {
  return disclosure('ИИ-помощник',`
      <label>Кому поручить<select data-agent disabled></select></label>
      <p class="meta agent-persona" data-instructions hidden></p>
      <div data-report class="day-answer" hidden></div>
      ${extra}
      <label>Текст запроса<textarea maxlength="6000" rows="6" placeholder="Напиши, с чем помочь"></textarea></label>
      <p class="meta">Провайдер получит запрос и инструкции выбранного агента. Убери конфиденциальные данные. Ответ виден только тебе и не меняет студию.</p>
      <div class="actions">${button('Отправить запрос','','data-send disabled','primary')}<span class="meta" data-model></span></div>
      <div role="status" class="day-answer"></div>
      ${task?button('В черновик комментария','','data-to-comment hidden'):''}`,{attributes:'data-assistant',description:task?'Получить предложение по задаче':'Спланировать день или подготовить сводку'});
}

export function bindAssistant(assistant,otherControls=[],form=null) {
  const panel=assistant;
  const prompt=panel.querySelector('textarea');
  const copy=panel.querySelector('[data-to-comment]');
  if (form) {
    const {title,description}=form.elements;
    prompt.value=['Предложи решение и шаги проверки для этой задачи.',title.value,description.value].filter(Boolean).join('\n');
    copy.onclick=()=>{
      const draft=form.querySelector('[data-comment-draft]');
      const text=answer.textContent;
      if (text.length>draft.maxLength && !confirm('В комментарий поместятся первые 2000 символов. Продолжить?')) return;
      if (draft.value.trim() && !confirm('Заменить текущий черновик комментария?')) return;
      draft.value=text.slice(0,draft.maxLength);
      draft.dispatchEvent(new Event('input',{bubbles:true}));
      draft.focus();
    };
  }
  const send=panel.querySelector('[data-send]');
  const model=panel.querySelector('[data-model]');
  const answer=panel.querySelector('[role=status]');

  const agentSelect=panel.querySelector('[data-agent]');
  const instructions=panel.querySelector('[data-instructions]');
  let selected,connection,busy=false;
  async function loadAgents() {
    if (!assistant.open || busy) return;
    connection=null;
    send.disabled=true;
    agentSelect.disabled=true;
    model.textContent='Проверяем подключения…';
    try {
      const {agents,connections}=await aiRequest('agents');
      const available=agents.filter(a=>a.enabled);
      const personal=connections.some(c=>c.alias==='default');
      const entries=available.map(a=>[a.id,a.name]);
      if (personal || !entries.length) entries.unshift(['','Личный помощник']);
      agentSelect.innerHTML=options(Object.fromEntries(entries),agentSelect.value);
      function choose() {
        selected=available.find(a=>a.id===agentSelect.value);
        connection=connections.find(c=>c.alias===(selected?.connection || 'default'));
        instructions.textContent=selected?.persona || '';
        instructions.hidden=!selected;
        const report=panel.querySelector('[data-report]');
        report.hidden=!selected?.report;
        report.textContent=selected?.report ? 'Сводка · '+selected.lastDay+'\n'+selected.report : '';
        model.textContent=connection?connection.provider+' · '+connection.model:'Нет подключения. Обратись к создателю студии.';
        send.disabled=!connection;
      }
      agentSelect.onchange=choose;
      choose();
      agentSelect.disabled=false;
    } catch (error) { model.textContent=error instanceof TypeError?'Нет связи со студией.':error.message; }
  }
  assistant.ontoggle=loadAgents;
  if (assistant.open) loadAgents();
  send.onclick=async()=>{
    if (!connection || busy) return;
    if (!prompt.value.trim()) return prompt.focus();
    busy=true;
    if (copy) copy.hidden=true;
    const controls=[...otherControls,prompt,agentSelect,send];
    controls.forEach(control=>control.disabled=true);
    answer.textContent='Готовлю ответ…';
    const name=selected?.name || 'Личный помощник';
    try {
      const result=await aiRequest('assistant',{model:connection.model,provider:connection.provider,
        agent:selected?.id,revision:selected?.revision,prompt:prompt.value});
      answer.textContent=name+'\n'+result.answer;
      if (copy) copy.hidden=false;
    } catch (error) { answer.textContent=error instanceof TypeError?'Нет связи со студией.':error.message; }
    finally { busy=false; controls.forEach(control=>control.disabled=false); }
  };
}
