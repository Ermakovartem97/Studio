import { $, esc, main } from './ui.js';
import { carryInvitation } from './invitations.js';

export async function showHostedEntry() {
  const response=await fetch('/api/auth/session',{cache:'no-store'}).catch(()=>null);
  const access=await response?.json().catch(()=>null);
  if (access?.provider!=='github') return false;
  document.documentElement.dataset.hosting='vercel';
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
    (access.unavailable?'Сервер временно недоступен.':access.ready?'Войди через GitHub, чтобы открыть рабочее пространство.':'Владелец ещё настраивает развёртывание.');
  document.documentElement.classList.add('hosted-login');
  const target='/api/auth/login'+(studio?'?studio='+encodeURIComponent(studio):'');
  main.innerHTML=`<section class="card hosted-login-card">
    <span class="brand-mark" aria-hidden="true"><i></i><i></i></span>
    <h1>Студия</h1><p class="sub">${esc(message)}</p>
    ${access.ready && !access.unavailable?`<a class="button primary" href="${esc(target)}">Войти через GitHub</a>`:''}</section>`;
  return true;
}
