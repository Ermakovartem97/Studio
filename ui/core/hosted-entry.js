import { $, esc, main } from './ui.js';
import { bindGuestInvitation, carryInvitation, renderGuestInvitation } from './invitations.js';
import { showDeviceEntry } from './guest-devices.js';

function linkEntry() {
  return `<details class="hosted-link-entry">
    <summary>Войти по ссылке</summary>
    <form class="hosted-email-form" id="link-login">
      <p class="meta">Вставь приглашение в студию или ссылку с устройства, где ты уже вошёл.</p>
      <label>Ссылка<input name="link" type="url" autocomplete="off" spellcheck="false" maxlength="512" required></label>
      <button type="submit" class="button">Открыть ссылку</button>
      <p class="meta hosted-email-feedback" role="status" hidden></p>
    </form>
  </details>`;
}

function bindLinkEntry(form) {
  form?.addEventListener('submit',event=>{
    event.preventDefault();
    const url=URL.parse(form.elements.link.value.trim());
    const allowed=url && !url.username && !url.password && (url.origin===location.origin ||
      url.origin==='https://studio-ermakov.vercel.app');
    const hash=allowed && url.hash.match(/^#(invite|device)\/[A-Za-z0-9_-]{43}$/);
    if (hash) {
      location.assign((hash[1]==='device'?'/?device=1':'/')+hash[0]);
      return;
    }
    const feedback=form.querySelector('[role="status"]');
    feedback.textContent='Проверь, что скопировал полную ссылку от Yatam.';
    feedback.hidden=false;
  });
}

function emailForm() {
  return `<form class="hosted-email-form" id="email-login">
    <div data-email-address><label>Email<input name="email" type="email" autocomplete="email" maxlength="254" required></label></div>
    <div data-email-code hidden><label>Код из письма<input name="code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{8}" maxlength="8" disabled required></label></div>
    <p class="meta hosted-email-feedback" role="status" hidden></p>
    <div class="actions"><button type="submit" class="button primary">Получить код</button>
      <button type="button" class="button quiet" data-email-reset hidden>Другой адрес или новый код</button></div>
  </form>`;
}

function bindEmailForm(form) {
  if (!form) return;
  const {email,code}=form.elements;
  const submit=form.querySelector('button[type="submit"]');
  const reset=form.querySelector('[data-email-reset]');
  const status=form.querySelector('[role="status"]');
  let challenge='';
  function showCode(show) {
    form.querySelector('[data-email-address]').hidden=show;
    form.querySelector('[data-email-code]').hidden=!show;
    email.disabled=show;
    code.disabled=!show;
    reset.hidden=!show;
    submit.textContent=show?'Войти':'Получить код';
    (show?code:email).focus();
  }
  reset.addEventListener('click',()=>{
    challenge='';
    code.value='';
    status.hidden=true;
    showCode(false);
  });
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if (submit.disabled) return;
    submit.disabled=reset.disabled=true;
    status.hidden=false;
    status.textContent=challenge?'Проверяю код…':'Отправляю письмо…';
    try {
      const body=challenge?{action:'verify',challenge,code:code.value}:{action:'send',email:email.value};
      const response=await fetch('/api/auth/email',{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
      });
      const result=await response.json();
      if (!response.ok) throw new Error(result.message || 'Не удалось войти.');
      if (result.authenticated) { location.reload(); return; }
      challenge=result.challenge;
      status.textContent='Введи 8-значный код из письма. Он действует 10 минут.';
      showCode(true);
    } catch (error) {
      status.textContent=error instanceof TypeError?'Нет связи с Yatam. Попробуй ещё раз.':error.message;
    } finally { submit.disabled=reset.disabled=false; }
  });
}

export async function showHostedEntry() {
  const response=await fetch('/api/auth/session',{cache:'no-store'}).catch(()=>null);
  const access=await response?.json().catch(()=>null);
  if (access?.provider!=='github') return false;
  document.documentElement.dataset.hosting='vercel';
  document.documentElement.toggleAttribute('data-guest-session',Boolean(access.guest));
  if (!access.authenticated) {
    // Pasting a link into an open login tab can change only the URL fragment.
    window.addEventListener('hashchange',()=>{
      if (/^#(?:invite|device)\/[A-Za-z0-9_-]{43}$/.test(location.hash)) location.reload();
    });
  }
  if (showDeviceEntry(access,()=>carryInvitation(true))) return true;
  carryInvitation(access.authenticated);
  if (access.authenticated) {
    $('.top-actions').insertAdjacentHTML('beforeend',`<form action="/api/auth/logout" method="post">
      <button class="button quiet" type="submit">Выйти</button></form>`);
    return false;
  }
  const params=new URLSearchParams(location.search);
  const login=params.get('login');
  const studio=params.get('studio');
  const messages={
    account:'Этот email уже привязан к другому аккаунту GitHub. Войди с исходным аккаунтом.',
    invalid:'Вход не завершился. Проверь основной email в GitHub и попробуй снова.',
  };
  const message=(Object.hasOwn(messages,login) && messages[login]) ||
    (access.unavailable?'Сервер временно недоступен.':access.ready?
      (access.emailLogin?'Выбери удобный способ входа.':'Войди через GitHub или по ссылке.'):
      'Владелец ещё настраивает развёртывание.');
  document.documentElement.classList.add('hosted-login');
  const target='/api/auth/login'+(studio?'?studio='+encodeURIComponent(studio):'');
  const invitation=access.ready && !access.unavailable ? await renderGuestInvitation() : '';
  main.innerHTML=`<section class="card hosted-login-card">
    <span class="brand-mark" aria-hidden="true"><i></i><i></i></span>
    <h1>${invitation?'Приглашение в студию':'Yatam'}</h1>
    ${invitation || `<p class="sub">${esc(message)}</p>`}
    ${access.ready && !access.unavailable?`${access.emailLogin?emailForm():''}${invitation?'':linkEntry()}
      <a class="button ${access.emailLogin || invitation?'':'primary'}" href="${esc(target)}">Войти через GitHub</a>`:''}</section>`;
  bindLinkEntry(main.querySelector('#link-login'));
  bindEmailForm(main.querySelector('#email-login'));
  bindGuestInvitation(main.querySelector('#guest-invitation'));
  return true;
}
