import { $, button, dialog, esc } from './ui.js';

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
  target.searchParams.set('studio',id);
  target.hash=hash;
  return target;
}

export const selectedStudioLink = () => studioUrl(selectedStudioId).href;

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
    selectedStudioId=requested ?? studios.find(studio=>studio.id===remembered && !studio.archived)?.id
      ?? studios.find(studio=>!studio.archived)?.id ?? studios[0]?.id ?? '';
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

export function renderStudioSwitcher() {
  const picker=$('#studio-switcher');
  const active=currentStudio();
  picker.querySelector('.studio-switcher-name').textContent=active?.name || 'Выбрать студию';
  const groups=[['Мои студии',studios.filter(studio=>studio.role==='creator')],
    ['По приглашению',studios.filter(studio=>studio.role!=='creator')]];
  picker.querySelector('.studio-switcher-list').innerHTML=groups.map(([label,entries])=>entries.length ? `<section>
    <h2>${label}</h2>${entries.map(entry=>`<button type="button" class="studio-switch-item" data-studio-switch="${esc(entry.id)}" ${entry.id===selectedStudioId?'aria-current="true"':''}>
     <span>${esc(entry.name)}</span><small>${entry.archived?'Удалена':roleNames[entry.role]}</small></button>`).join('')}</section>`:'').join('');
}

export function bindStudioDirectory() {
  const picker=$('#studio-switcher');
  renderStudioSwitcher();
  picker.addEventListener('toggle',async()=>{
    if (!picker.open) return;
    try { ({studios}=await requestDirectory()); renderStudioSwitcher(); }
    catch { /* Keep the studios already loaded. */ }
  });
  picker.addEventListener('keydown',event=>{
    if (event.key!=='Escape' || !picker.open) return;
    picker.open=false;
    picker.querySelector('summary').focus();
  });
  document.addEventListener('click',event=>{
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
