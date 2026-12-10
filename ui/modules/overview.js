import { data } from '../core/store.js';
import { badge, card, dueText, empty, esc, heading, localToday, month, monthText, routeLink, rub } from '../core/ui.js';
import { actual, varianceText } from './finance.js';
import { recentTasks } from './tasks.js';
import { isModuleEnabled } from '../core/modules.js';

function overview() {
  const milestones = data.projects.filter(p=>p.next || p.due).sort((a,b)=>(a.due || '9999').localeCompare(b.due || '9999')).slice(0,4);
  const tests = data.ideas.filter(i=>i.stage==='testing' && !i.project).slice(0,3);
  const period = month();
  const now=actual(period), prev=actual(month(-1));
  const day = new Intl.DateTimeFormat('ru-RU',{ weekday:'long', day:'numeric', month:'long', timeZone:'UTC' }).format(new Date(localToday+'T00:00:00Z'));
  return heading('Обзор студии','',`<span class="overview-date">${esc(day)}</span>`,'studio-heading')
    + (data.demo ? `<div class="demo-strip"><span>Демо-данные</span><button class="text-btn" data-action="clear-demo">Начать с пустого пространства</button></div>` : '')
    + `<div class="home-workspace"><div class="overview-stack">${isModuleEnabled('tasks') ? card('На ближайшие 7 дней',recentTasks(),routeLink('Открыть задачи','tasks')) : ''}
      ${isModuleEnabled('projects') ? card('Следующие шаги проектов',milestones.length ? `<ul class="list home-list">${milestones.map(p=>`<li class="list-row"><div><button class="row-link" data-route="project/${p.id}">${esc(p.name)}</button>${p.next ? `<div class="meta">${esc(p.next)}</div>` : ''}</div>${p.due ? badge(dueText(p.due),p.due<localToday?'amber':'') : ''}</li>`).join('')}</ul>` : empty('Добавь следующий шаг в карточке проекта.'),routeLink('Все проекты','projects')) : ''}
      </div><aside class="overview-stack" aria-label="Идеи и финансы">
      ${isModuleEnabled('finance') ? card('Итог месяца',`<p class="meta">${monthText(period)}</p><p class="home-result ${now.profit<0?'negative':''}">${rub(now.profit)}</p><p class="meta">${varianceText(now.profit-prev.profit)} к прошлому месяцу</p>`,routeLink('Открыть финансы','finance'),'home-finance') : ''}
      ${isModuleEnabled('ideas') ? card('Идеи на проверке',tests.length ? `<ul class="list home-list">${tests.map(idea=>`<li class="list-row"><div><button class="row-link" data-action="idea-open" data-id="${idea.id}">${esc(idea.title)}</button><div class="meta">${esc(idea.test || 'Нужен способ проверки')}</div></div></li>`).join('')}</ul>` : empty('Идеи, которые вы проверяете сейчас, появятся здесь.'),routeLink('Банк идей','ideas')) : ''}
    </aside></div>`;
}
export default {id:'overview', title:'Обзор', icon:'▦', render:overview};
