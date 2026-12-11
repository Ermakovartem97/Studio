import { main } from './ui.js';
import { selectedStudioId } from './studio-directory.js';
import { authLayout } from './auth-layout.js';
import { studioLinkHash } from './studio-links.js';

async function request(body) {
  const response=await fetch('/api/auth/session',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
  });
  const result=await response.json().catch(()=>({}));
  if (!response.ok) throw new Error(result.message || 'Не удалось настроить вход. Попробуй ещё раз.');
  return result;
}

export function deviceSettings() {
  return `<section class="profile-device" data-device-settings>
    <h3>Другие устройства</h3>
    <p class="meta">Создай ссылку и открой её на компьютере или телефоне. Ты войдёшь в тот же профиль.</p>
    <button class="button" type="button" data-device-create>Создать ссылку для входа</button>
    <div class="profile-device-output" hidden>
      <label>Одноразовая ссылка<input type="text" readonly autocomplete="off" spellcheck="false"></label>
      <button class="button quiet" type="button" data-device-copy>Скопировать ссылку</button>
      <p class="meta">Ссылка действует до 10 минут. Она даёт доступ к твоему профилю, поэтому отправь её только себе.</p>
    </div>
    <p class="meta" data-device-status role="status" hidden></p>
  </section>`;
}

export function bindDeviceSettings(root) {
  root.addEventListener('click',async event=>{
    const control=event.target.closest('[data-device-create],[data-device-copy]');
    if (!control) return;
    const panel=control.closest('[data-device-settings]');
    const output=panel.querySelector('.profile-device-output');
    const field=output.querySelector('input');
    const status=panel.querySelector('[data-device-status]');
    const copy=control.hasAttribute('data-device-copy');
    control.disabled=true;
    status.hidden=true;
    try {
      if (copy) {
        await navigator.clipboard.writeText(field.value);
        status.textContent='Ссылка скопирована.';
      } else {
        const {token}=await request({action:'create-device-link',studio:selectedStudioId});
        field.value=location.origin+'/?device=1#device/'+token;
        output.hidden=false;
        control.textContent='Создать новую ссылку';
        status.textContent='Ссылка для входа создана.';
      }
    } catch (error) {
      if (copy) field.select();
      status.textContent=copy?'Скопируй выделенную ссылку.':error.message || 'Не удалось создать ссылку.';
    } finally {
      status.hidden=false;
      control.disabled=false;
    }
  });
}

export function showDeviceEntry(access,onAccept) {
  const link=studioLinkHash(location.hash);
  if (link?.type!=='device') return false;
  const {token}=link;
  document.documentElement.classList.add('hosted-login');
  const ready=access.ready && !access.unavailable;
  main.innerHTML=authLayout('Вход на другом устройстве',`
    <p class="sub">${access.authenticated?'Ты уже вошёл на этом устройстве. Открой ссылку в другом профиле браузера, чтобы сохранить текущий вход.':
      ready?'Открой свой профиль Yatam и продолжи работу в студии.':'Сервис временно недоступен. Попробуй позже.'}</p>
    ${ready && !access.authenticated?'<button class="button primary" type="button" data-device-accept>Войти в Yatam</button>':''}
    <p class="meta" data-device-status role="status" hidden></p>
    <a class="text-btn auth-return" href="/">На главную</a>`);
  const button=main.querySelector('[data-device-accept]');
  const status=main.querySelector('[data-device-status]');
  button?.addEventListener('click',async()=>{
    button.disabled=true;
    status.hidden=true;
    try {
      const {studioId}=await request({action:'accept-device-link',token});
      onAccept();
      location.replace('/?studio='+encodeURIComponent(studioId));
    } catch (error) {
      status.textContent=error.message || 'Не удалось войти.';
      status.hidden=false;
      button.disabled=false;
    }
  });
  return true;
}
