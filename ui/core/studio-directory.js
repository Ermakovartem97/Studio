import { $, button, dialog, esc } from './ui.js';
import { inviteInbox, loadInvitationInbox } from './invitations.js';

export const roleNames={creator:'Создатель',admin:'Администратор',member:'Участник',viewer:'Просмотр'};
export let selectedStudioId='';
export let directoryError='';
let studios=[];
const lastStudioKey='studio.last-workspace';

async function requestDirectory(studio) {
  const response=await fetch('/api/studios',{cache:'no-store',...(studio?{
    method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(studio),
  }:{})});
  const result=await response.json().catch(()=>({}));
  if (!response.ok) throw new Error(result.message || 'Не удалось загрузить список студий.');
  return result;
}

export const currentStudio = () => studios.find(studio=>studio.id===selectedStudioId);
export const studioEndpoint = path => `${path}?studio=${encodeURIComponent(selectedStudioId)}`;

function studioUrl(id,hash='') {
  const target=new URL(location.href);
  if (id) target.searchParams.set('studio',id);
  else target.searchParams.delete('studio');
  target.hash=hash;
  return target;
}

export const selectedStudioLink = () => studioUrl(selectedStudioId).href;
export const openStudioDirectory = () => location.assign(studioUrl('','start'));

function canLeaveStudio() {
  const draft=$('#idea-save:not(:disabled)') || $('.profile-message')?.textContent==='Есть несохранённые изменения';
  return !draft || window.confirm('В этой студии есть несохранённые изменения. Продолжить?');
}

export async function loadStudioDirectory() {
  const url=new URL(location.href);
  const requested=url.searchParams.get('studio');
  try {
    ({studios}=await requestDirectory());
    let remembered;
    try { remembered=localStorage.getItem(lastStudioKey); } catch { /* Optional preference. */ }
    if (location.hash.startsWith('#invite/') || location.hash==='#start' || document.documentElement.dataset.hosting==='vercel' &&
      !requested && !location.hash && !studios.some(studio=>studio.id===remembered && !studio.archived)) {
      history.replaceState(null,'',studioUrl('',location.hash.startsWith('#invite/')?location.hash:'start'));
      return;
    }
    selectedStudioId=requested ?? studios.find(studio=>studio.id===remembered && !studio.archived)?.id
      ?? studios.find(studio=>!studio.archived)?.id ?? '';
    if (currentStudio()) {
      try { localStorage.setItem(lastStudioKey,selectedStudioId); } catch { /* The URL retains the selection. */ }
      if (!requested) history.replaceState(null,'',studioUrl(selectedStudioId,location.hash));
    }
  } catch (error) { directoryError=error.message; }
}

export function updateDirectoryStudio(access) {
  const entry=currentStudio();
  if (!entry || !access.name) return;
  Object.assign(entry,{name:access.name,role:access.role,archived:access.archived});
  renderStudioSwitcher();
}

function studioOptions(entries) {
  return entries.map(entry=>`<button class="studio-switch-item" type="button" data-studio-switch="${esc(entry.id)}"
    ${entry.id===selectedStudioId?'aria-current="true"':''}><span>${esc(entry.name)}</span><small>${entry.archived?'Удалена':roleNames[entry.role]}</small></button>`).join('');
}

export function studioStartScreen() {
  if (directoryError) return `<section class="page-head"><div><h1>Твои студии</h1><p class="sub">${esc(directoryError)}</p></div></section>`;
  const invited=studios.filter(studio=>studio.role!=='creator' && !studio.archived);
  const owned=studios.filter(studio=>studio.role==='creator' && !studio.archived);
  const archived=studios.filter(studio=>studio.role==='creator' && studio.archived);
  const inbox=inviteInbox();
  return `<section class="studio-welcome">
    <header class="page-head"><div><h1>Твои студии</h1><p class="sub">Создай пространство для своей команды или открой студию по приглашению.</p></div></header>
    <div class="studio-welcome-grid">
      <article class="card"><h2>Создать свою студию</h2><p class="sub">Пустое пространство, где ты сможешь добавить свою команду и настроить модули.</p>
        ${button('Создать студию','','data-studio-create','primary')}</article>
      <article class="card"><h2>Подключиться к студии</h2>
        ${invited.length || inbox ? `<div class="studio-welcome-list" aria-label="По приглашению">${inbox}${studioOptions(invited)}</div>` :
          `<p class="sub">${document.documentElement.dataset.hosting==='vercel'?'Попроси приглашение по нику GitHub или открой ссылку от создателя.':'Попроси создателя добавить подтверждённый email твоего аккаунта.'}</p>
          ${button('Проверить приглашения','','data-studio-check','quiet')}`}
        <p class="meta" data-invite-feedback role="status" hidden></p>
      </article>
    </div>
    ${owned.length?`<section class="card studio-welcome-owned"><h2>Мои студии</h2><div class="studio-welcome-list">${studioOptions(owned)}</div></section>`:''}
    ${archived.length?`<section class="card studio-welcome-owned"><h2>Удалённые студии</h2><div class="studio-welcome-list">${studioOptions(archived)}</div></section>`:''}
  </section>`;
}

export function renderStudioSwitcher() {
  const picker=$('#studio-switcher');
  const active=currentStudio();
  picker.querySelector('.studio-switcher-name').textContent=active?.name || 'Выбрать студию';
  const groups=[['Мои студии',studios.filter(studio=>studio.role==='creator')],
    ['По приглашению',studios.filter(studio=>studio.role!=='creator')]];
  const inbox=inviteInbox();
  picker.querySelector('.studio-switcher-list').innerHTML=groups.map(([label,entries])=>entries.length ? `<section>
    <h2>${label}</h2>${studioOptions(entries)}</section>`:'').join('') +
    (inbox?`<section><h2>Новые приглашения</h2>${inbox}<p class="meta" data-invite-feedback role="status" hidden></p></section>`:'');
}

export function bindStudioDirectory() {
  const picker=$('#studio-switcher');
  renderStudioSwitcher();
  picker.addEventListener('toggle',async()=>{
    if (!picker.open) return;
    try {
      const [directory]=await Promise.all([requestDirectory(),loadInvitationInbox()]);
      studios=directory.studios;
      renderStudioSwitcher();
    }
    catch { /* Keep the studios already loaded. */ }
  });
  picker.addEventListener('keydown',event=>{
    if (event.key!=='Escape' || !picker.open) return;
    picker.open=false;
    picker.querySelector('summary').focus();
  });
  document.addEventListener('click',event=>{
    if (event.target.closest('[data-studio-directory]')) {
      if (canLeaveStudio()) openStudioDirectory();
      return;
    }
    if (event.target.closest('[data-studio-check]')) { location.reload(); return; }
    const change=event.target.closest('[data-studio-switch]');
    if (change) {
      const id=change.dataset.studioSwitch;
      if (id===selectedStudioId) picker.open=false;
      else if (canLeaveStudio()) location.assign(studioUrl(id));
      return;
    }
    if (!picker.contains(event.target)) picker.open=false;
    if (!event.target.closest('[data-studio-create]') || dialog.open || !canLeaveStudio()) return;
    picker.open=false;
    dialog.innerHTML=`<form id="studio-create" class="dialog-inner" data-id="${crypto.randomUUID()}">
      <h2 id="dialog-title">Новая студия</h2><label>Название<input name="name" required maxlength="80" placeholder="Например, Север" autocomplete="off"></label>
      <p class="dialog-error" role="alert" hidden></p><div class="dialog-actions"><div></div><div class="actions">${button('Отмена','close')}<button class="button primary" type="submit">Создать студию</button></div></div></form>`;
    dialog.showModal();
    dialog.querySelector('[name="name"]').focus();
  });
  dialog.addEventListener('submit',async event=>{
    const form=event.target;
    if (form.id!=='studio-create') return;
    event.preventDefault();
    const submit=form.querySelector('button[type="submit"]');
    if (submit.disabled) return;
    const errorField=form.querySelector('.dialog-error');
    errorField.hidden=true;
    submit.disabled=true;
    try {
      const {studio}=await requestDirectory({id:form.dataset.id,name:form.elements.name.value});
      location.assign(studioUrl(studio.id));
    } catch (error) {
      errorField.textContent=error.message;
      errorField.hidden=false;
      submit.disabled=false;
    }
  });
}
