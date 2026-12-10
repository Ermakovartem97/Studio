import { button, esc, options } from './ui.js';
import { roleNames, studioEndpoint } from './studio-directory.js';

const pendingKey='studio.invitation';
const tokenFormat=/^[A-Za-z0-9_-]{43}$/;
const roles={member:'Участник',viewer:'Просмотр',admin:'Администратор'};
const expiry=new Intl.DateTimeFormat('ru-RU',{dateStyle:'medium',timeStyle:'short'});
let inbox=[], inspected=null, inspectError='';
const tokenInLocation=()=>location.hash.match(/^#invite\/([A-Za-z0-9_-]{43})$/)?.[1];
const hosted=()=>document.documentElement.dataset.hosting==='vercel';

export function carryInvitation(authenticated) {
  try {
    const token=tokenInLocation();
    if (!authenticated && token) sessionStorage.setItem(pendingKey,token);
    if (!authenticated) return;
    const pending=sessionStorage.getItem(pendingKey);
    if (!location.hash && tokenFormat.test(pending ?? '')) history.replaceState(null,'','#invite/'+pending);
    sessionStorage.removeItem(pendingKey);
  } catch { /* The original invitation still works when opened after signing in. */ }
}

async function request(action,fields={},byStudio=false) {
  const path=byStudio && !action ? studioEndpoint('/api/invitations') : '/api/invitations';
  const response=await fetch(path,{cache:'no-store',...(action?{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...fields}),
  }:{})});
  const body=await response.json().catch(()=>({}));
  if (!response.ok) throw new Error(body.message || 'Не удалось загрузить приглашения.');
  return body;
}

export async function loadInvitationInbox() {
  if (!hosted()) return;
  const token=tokenInLocation();
  inspected=null;
  inspectError='';
  if (token) {
    try { ({invitation:inspected}=await request('inspect',{token})); }
    catch (error) { inspectError=error.message; }
    return;
  }
  try { ({invitations:inbox}=await request()); }
  catch { /* Studio access and profile remain available. */ }
}

export function inviteInbox() {
  if (!inbox.length) return '';
  return inbox.map(invite=>`<button class="studio-switch-item" type="button" data-invite-accept="${esc(invite.id)}">
    <span>${esc(invite.name)}<small> · ${esc(roleNames[invite.role])}</small></span><small>Принять</small></button>`).join('');
}

export function invitationScreen() {
  return `<section class="studio-welcome"><div class="card studio-invitation-card">
    <h1>Приглашение в студию</h1>
    ${inspected?`<p class="sub">Тебя пригласили в «${esc(inspected.name)}». Твоя роль — ${esc(roleNames[inspected.role])}.</p>
      ${button('Принять приглашение','','data-invite-accept=""','primary')}`:
      `<p class="sub">${esc(inspectError || 'Проверь ссылку на приглашение.')}</p>`}
    ${button('Все студии','','data-studio-directory','quiet')}
    <p class="meta" data-invite-feedback role="status" hidden></p>
  </div></section>`;
}

export function teamInvitationsPanel() {
  return `<section class="studio-team-section">
    <details class="studio-invitation-settings" data-invite-manager>
      <summary>Приглашения по GitHub и ссылке</summary>
      <div class="studio-team-add">
        <label>Ник GitHub<input type="text" data-invite-login maxlength="40" placeholder="@username" autocomplete="off"></label>
        <label>Роль<select data-invite-role>${options(roles,'member')}</select></label>
        ${button('Пригласить по нику','','data-invite-create="github"','primary')}
      </div>
      <div class="studio-invite-actions">${button('Создать одноразовую ссылку','','data-invite-create="link"','quiet')}
        <span class="meta">Срок действия — 7 дней. Для ссылки доступны «Участник» и «Просмотр».</span></div>
      <div class="studio-invite-link" data-invite-output hidden>
        <label><span class="sr-only">Пригласительная ссылка</span><input type="text" readonly data-invite-url></label>
        ${button('Скопировать','','data-invite-copy','quiet')}
      </div>
      <p class="meta" data-invite-feedback role="status" hidden></p>
      <ul class="studio-member-list" data-invite-list></ul>
    </details>
  </section>`;
}

async function refreshManager(panel) {
  const list=panel.querySelector('[data-invite-list]');
  try {
    const {invitations}=await request(undefined,{},true);
    list.innerHTML=invitations.map(invite=>`<li><div><strong>${invite.login?'@'+esc(invite.login):'Одноразовая ссылка'}</strong>
      <small>${esc(roles[invite.role])} · до ${esc(expiry.format(invite.expiresAt))}</small></div>
      ${button('Отозвать','',`data-invite-revoke="${esc(invite.id)}" aria-label="Отозвать приглашение: ${esc(invite.login?'@'+invite.login:expiry.format(invite.expiresAt))}"`,'quiet')}</li>`).join('')
      || '<li><span class="meta">Активных приглашений пока нет.</span></li>';
  } catch (error) { list.innerHTML=`<li><span class="meta">${esc(error.message)}</span></li>`; }
}

function feedback(control,message) {
  const output=control.closest('[data-invite-manager],.studio-invitation-card,.studio-welcome,.studio-switcher')
    ?.querySelector('[data-invite-feedback]');
  if (output) { output.textContent=message; output.hidden=false; }
}

export function bindInvitations() {
  document.addEventListener('toggle',event=>{
    const panel=event.target;
    if (panel.open && panel.matches('[data-invite-manager]')) void refreshManager(panel);
  },true);
  document.addEventListener('click',async event=>{
    const control=event.target.closest('button');
    if (!control) return;
    const {inviteAccept,inviteCreate,inviteCopy,inviteRevoke}=control.dataset;
    if (inviteAccept===undefined && !inviteCreate && inviteCopy===undefined && !inviteRevoke) return;
    const panel=control.closest('[data-invite-manager]');
    control.disabled=true;
    try {
      if (inviteAccept!==undefined) {
        const {studioId}=await request('accept',inviteAccept?{id:inviteAccept}:{token:tokenInLocation()});
        location.assign('/?studio='+encodeURIComponent(studioId));
        return;
      }
      if (inviteCopy!==undefined) {
        const field=panel.querySelector('[data-invite-url]');
        try { await navigator.clipboard.writeText(field.value); feedback(control,'Ссылка скопирована'); }
        catch { field.select(); feedback(control,'Скопируй выделенную ссылку.'); }
        return;
      }
      if (inviteRevoke) {
        await request('revoke',{id:inviteRevoke});
        panel.querySelector('[data-invite-output]').hidden=true;
        panel.querySelector('[data-invite-url]').value='';
        feedback(control,'Приглашение отозвано');
      } else {
        const loginField=panel.querySelector('[data-invite-login]');
        const login=inviteCreate==='github'?loginField.value.trim():'';
        const role=panel.querySelector('[data-invite-role]').value;
        if (inviteCreate==='github' && !login) { loginField.focus(); feedback(control,'Укажи ник GitHub.'); return; }
        const studio=new URL(location.href).searchParams.get('studio');
        const result=await request('create',{studio,login,role});
        if (result.token) {
          panel.querySelector('[data-invite-url]').value=location.origin+'/#invite/'+result.token;
          panel.querySelector('[data-invite-output]').hidden=false;
          feedback(control,'Скопируй ссылку и передай её одному человеку.');
        } else {
          loginField.value='';
          feedback(control,'Приглашение появится у @'+result.login+' после входа.');
        }
      }
      await refreshManager(panel);
    } catch (error) {
      feedback(control,error.message);
    } finally { control.disabled=false; }
  });
}
