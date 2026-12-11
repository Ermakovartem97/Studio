import { button, esc } from '../core/ui.js';

function step(icon,title,description,action) {
  return `<article class="studio-entry-card">
    ${icon}
    <h3>${esc(title)}</h3>
    <p class="sub">${esc(description)}</p>
    ${action}
  </article>`;
}

export function projectSetupScreen(project,{task,repository,service,tasksEnabled,canManage}) {
  const projectPath='project/'+esc(project.id);
  const scope=`data-project="${esc(project.id)}"`;
  const section=(name,tab)=>button(name,'',`data-route="${projectPath}/${tab}"`);
  const tasks=tasksEnabled
    ? task ? section('Открыть задачи','tasks') : button('Добавить задачу','task',scope,'primary')
    : canManage ? button('Настроить модули','','data-route="profile/modules"') : '';
  return `<section class="studio-welcome studio-setup project-setup">
    <header class="studio-welcome-hero">
      <h2>Начни работу над проектом</h2>
      <p>Поставь первую задачу, привяжи код и собери карту сервисов.</p>
    </header>
    <div class="studio-welcome-grid studio-setup-grid">
      ${step('<div class="studio-entry-mark" aria-hidden="true">✓</div>',
        task && tasksEnabled?'Первая задача добавлена':'Добавить первую задачу',
        tasksEnabled ? task?.title || 'Запиши, что сделать первым. Задача появится на доске этого проекта.'
          : 'Модуль «Задачи» выключен в этой студии.',tasks)}
      ${step('<div class="studio-entry-mark studio-entry-mark-link" aria-hidden="true"><i></i><i></i></div>',
        repository?'Репозиторий привязан':'Привязать репозиторий GitHub',
        repository || 'Привяжи публичный репозиторий, чтобы видеть коммиты и пулл-реквесты.',
        section(repository?'Открыть GitHub':'Привязать репозиторий','github'))}
      ${step('<div class="studio-entry-mark" aria-hidden="true">▦</div>',
        service?'Первый сервис добавлен':'Добавить сервисы',
        service?.name || 'Добавь хостинг, оплату или аналитику, чтобы видеть их на карте проекта.',
        service?section('Открыть карту сервисов','map'):button('Добавить сервис','service',scope))}
    </div>
  </section>`;
}
