import { button, esc, options } from './ui.js';
import { openStudioDirectory, roleNames, selectedStudioLink, studioEndpoint, updateDirectoryStudio } from './studio-directory.js';
import { teamInvitationsPanel } from './invitations.js';

export { roleNames };
const assignable={admin:roleNames.admin,member:roleNames.member,viewer:roleNames.viewer};
export let studioAccess={role:null,archived:false,hiddenModules:[],moduleOrder:[],members:[]};
export const canManageStudio = () => ['creator','admin'].includes(studioAccess.role);
export const canWork = () => Boolean(studioAccess.role && studioAccess.role!=='viewer' && !studioAccess.archived);
let accessRequest=0;
let accessWrites=0;

export async function requestAccess(change) {
  if (!change && accessWrites) return false;
  const sequence=++accessRequest;
  if (change) accessWrites++;
  try {
    const response=await fetch(studioEndpoint('/api/access'),{cache:'no-store',...(change ? {
      method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(change),
    } : {})});
    let result=await response.json().catch(()=>({}));
    if (!change && response.status===401 && result.code==='sign_in_required') result={role:null};
    else if (!response.ok) throw new Error(result.message || 'Не удалось проверить доступ к студии.');
    if (change) document.dispatchEvent(new Event('studio-committed'));
    if (sequence!==accessRequest) return false;
    const next={members:[],hiddenModules:[],moduleOrder:[],...result};
    const role=next.role ?? 'none';
    const root=document.documentElement;
    if (root.dataset.studioRole!==role) root.dataset.studioRole=role;
    const changed=JSON.stringify(studioAccess)!==JSON.stringify(next);
    if (changed) {
      studioAccess=next;
      updateDirectoryStudio(studioAccess);
    }
    return changed;
  } finally {
    if (change) accessWrites--;
  }
}

export async function loadStudioAccess() {
  try { await requestAccess(); }
  catch (error) { studioAccess={...studioAccess,error:error.message}; }
}

export function lockStudioForm(form) {
  if (canWork() || !form || form.matches('#personal-profile,#studio-join,[data-studio-create-form]')) return;
  for (const control of form.querySelectorAll('input,textarea,select,button[type="submit"]')) {
    if (control.closest('#profile-team')) continue;
    if (control.matches('textarea,input:not([type=checkbox],[type=radio],[type=file],[type=color])')) control.readOnly=true;
    else control.disabled=true;
  }
}

export function teamPanel() {
  if (studioAccess.archived) return `<section class="studio-team-section"><h2>Студия удалена</h2><p class="meta">Восстанови студию, чтобы снова открыть рабочие данные и вернуть доступ участникам.</p>
    <div class="actions">${button('Все студии','','data-studio-directory','quiet')}${button('Восстановить студию','','data-team-action="restore"','primary')}</div>
    ${studioAccess.role==='creator'?`<details class="studio-role-guide studio-purge">
      <summary>Безвозвратное удаление</summary>
      <p>Проекты, задачи, идеи, финансы и доступы будут удалены. Восстановить студию через Yatam будет невозможно.</p>
      <label>Для подтверждения введи «${esc(studioAccess.name)}»<input type="text" data-team-purge-name maxlength="80" autocomplete="off" spellcheck="false"></label>
      ${button('Удалить безвозвратно','','data-team-action="purge"','danger')}
    </details>`:''}
    <p class="studio-team-message" role="status" hidden></p></section>`;
  return `<section class="studio-team-section"><h2>Название студии</h2><div class="studio-team-name">
    <label><span class="sr-only">Название студии</span><input type="text" data-team-name maxlength="80" value="${esc(studioAccess.name)}"></label>
    ${button('Переименовать','','data-team-action="rename"')}
  </div></section><section class="studio-team-section">
    <div class="studio-team-heading"><h2>Участники студии</h2>${button('Скопировать ссылку','','data-team-action="copy"')}</div>
    <p class="meta">${document.documentElement.dataset.hosting==='vercel'
      ? 'Выдай роль на email, с которым человек войдёт в Yatam. При входе через GitHub используется основной подтверждённый адрес.'
      : 'Выдай роль по email аккаунта. После входа эта студия появится в списке «По приглашению». Для текущего хостинга добавь тот же адрес в закрытый список доступа к сайту.'}</p>
    <div class="studio-team-add">
      <label>Email<input type="email" data-team-email maxlength="254" placeholder="name@example.com"></label>
      <label>Роль<select data-team-role>${options(assignable,'member')}</select></label>
      ${button('Дать доступ','','data-team-action="grant"','primary')}
    </div>
    <ul class="studio-member-list">${studioAccess.members.map(member=>`<li><div><strong>${esc(member.guest?member.name || 'Гость':member.email)}</strong>${member.self?'<small>Ты</small>':member.guest?'<small>По ссылке</small>':''}</div>
      ${member.self || member.role==='creator' ? `<span class="pill">${roleNames[member.role]}</span>` :
        `<select data-team-member="${esc(member.email)}" aria-label="Роль · ${esc(member.guest?member.name || 'Гость':member.email)}">${options(assignable,member.role)}</select>
         ${button('Убрать доступ','',`data-team-action="revoke" data-email="${esc(member.email)}"`,'quiet')}`}</li>`).join('')}</ul>
    <details class="studio-role-guide"><summary>Что разрешает каждая роль</summary><dl>
      <div><dt>Создатель</dt><dd>Полный доступ, включая удаление и восстановление студии.</dd></div>
      <div><dt>Администратор</dt><dd>Работа с данными, управление людьми, разделами и настройками.</dd></div>
      <div><dt>Участник</dt><dd>Работа с задачами, идеями, проектами и финансами.</dd></div>
      <div><dt>Просмотр</dt><dd>Чтение данных и поиск.</dd></div>
    </dl></details>
  </section>
  ${document.documentElement.dataset.hosting==='vercel'?teamInvitationsPanel():''}
  ${studioAccess.role==='creator'?`<section class="studio-team-section"><h2>Удаление студии</h2><p class="meta">Рабочие данные и доступ участников будут скрыты до восстановления.</p><details class="studio-role-guide"><summary>Удалить студию</summary>${button('Подтвердить удаление','','data-team-action="archive"','danger')}</details></section>`:''}
  <p class="studio-team-message" role="status" hidden></p>`;
}

export function bindStudioTeam(main,render) {
  let busy=false;
  async function save(change,control) {
    if (busy) return;
    const panel=control.closest('#profile-team');
    busy=true;
    panel.setAttribute('aria-busy','true');
    for (const field of panel.querySelectorAll('input,select,button')) field.disabled=true;
    try {
      await requestAccess(change);
      if (change.action==='archive' || change.action==='purge') { openStudioDirectory(); return; }
      if (change.action==='restore') { location.reload(); return; }
      panel.innerHTML=teamPanel();
      if (change.action==='rename') render();
      const current=document.querySelector('#profile-team');
      const message=current?.querySelector('.studio-team-message');
      if (message) { message.textContent='Изменения сохранены'; message.hidden=false; }
      current?.querySelector('[data-team-email]')?.focus({preventScroll:true});
    } catch (error) {
      const message=panel.querySelector('.studio-team-message');
      message.textContent=error.message;
      message.hidden=false;
      if (control.dataset.teamMember) control.value=studioAccess.members.find(member=>member.email===change.email)?.role ?? 'viewer';
    } finally {
      busy=false;
      panel.removeAttribute('aria-busy');
      for (const field of panel.querySelectorAll('input,select,button')) field.disabled=false;
    }
  }

  main.addEventListener('click',async event=>{
    const control=event.target.closest('[data-team-action]');
    if (!control || !canManageStudio()) return;
    const action=control.dataset.teamAction;
    if (action==='copy') {
      const message=control.closest('#profile-team').querySelector('.studio-team-message');
      try { await navigator.clipboard.writeText(selectedStudioLink()); message.textContent='Ссылка скопирована'; }
      catch { message.textContent='Скопируй адрес студии из строки браузера.'; }
      message.hidden=false;
    } else if (action==='grant') {
      const panel=control.closest('#profile-team');
      const input=panel.querySelector('[data-team-email]');
      if (!input.value.trim()) { input.focus(); return; }
      if (input.reportValidity()) save({action,email:input.value,role:panel.querySelector('[data-team-role]').value},control);
    } else if (action==='rename') {
      const input=control.closest('#profile-team').querySelector('[data-team-name]');
      if (input.value.trim()) save({action,name:input.value},control);
      else input.focus();
    } else if (action==='purge' && studioAccess.role==='creator' && studioAccess.archived) {
      const panel=control.closest('#profile-team');
      const input=panel.querySelector('[data-team-purge-name]');
      if (input.value===studioAccess.name) save({action,confirmName:input.value},control);
      else {
        const message=panel.querySelector('.studio-team-message');
        message.textContent='Введи точное название студии.';
        message.hidden=false;
        input.focus();
      }
    } else save({action,email:control.dataset.email},control);
  });
  main.addEventListener('keydown',event=>{
    if (event.key!=='Enter' || !event.target.matches('[data-team-email],[data-team-name],[data-team-purge-name]')) return;
    event.preventDefault();
    if (event.target.matches('[data-team-purge-name]')) return;
    const action=event.target.matches('[data-team-name]')?'rename':'grant';
    event.target.closest('#profile-team').querySelector(`[data-team-action="${action}"]`).click();
  });
  main.addEventListener('change',event=>{
    const control=event.target;
    if (control.dataset.teamMember) save({action:'grant',email:control.dataset.teamMember,role:control.value},control);
  });
}
