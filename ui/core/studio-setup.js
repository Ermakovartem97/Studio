import { button, esc } from './ui.js';

export function isEmptyStudio(data) {
  return Boolean(data && !data.demo && ['projects','tasks','ideas','services','transactions'].every(key=>!data[key].length)
    && !Object.keys(data.models).length && !Object.keys(data.extensions ?? {}).length);
}

export function studioSetupScreen({name,project,projectsEnabled,hosted,home}) {
  return `<section class="studio-welcome studio-setup">
    <header class="studio-welcome-hero">
      <p class="studio-setup-name">${esc(name)}</p>
      <h1>Настрой свою студию</h1>
      <p>Выбери модули для команды, добавь проект и пригласи друга.</p>
    </header>
    <div class="studio-welcome-grid studio-setup-grid">
      <article class="studio-entry-card">
        <div class="studio-entry-mark" aria-hidden="true">▦</div>
        <h2>Выбрать модули</h2>
        <p class="sub">Включи то, чем будете пользоваться. Порядок модулей можно поменять перетаскиванием.</p>
        ${button('Настроить модули','','data-route="profile/modules/setup"','primary')}
      </article>
      <article class="studio-entry-card">
        <div class="studio-entry-mark" aria-hidden="true">＋</div>
        <h2>${project?'Первый проект создан':'Создать первый проект'}</h2>
        <p class="sub">${project?esc(project.name):projectsEnabled?'Добавь проект, чтобы собрать его задачи и расходы в одном месте.':'Включи модуль «Проекты» в настройках студии.'}</p>
        ${project && projectsEnabled ? button('Открыть проект','','data-route="project/'+esc(project.id)+'"') :
          projectsEnabled ? button('Создать проект','project') : button('Открыть настройки','','data-route="profile/modules/setup"')}
      </article>
      <article class="studio-entry-card">
        <div class="studio-entry-mark studio-entry-mark-link" aria-hidden="true"><i></i><i></i></div>
        <h2>Пригласить друга</h2>
        <p class="sub">${hosted?'Выбери роль и скопируй ссылку, чтобы отправить её другу.':'Добавь email друга и выбери его роль в студии.'}</p>
        ${button('Пригласить друга','','data-route="profile/team/setup"')}
      </article>
    </div>
    <div class="studio-setup-footer">${button('Открыть студию','','data-route="'+esc(home)+'"','quiet')}</div>
  </section>`;
}
