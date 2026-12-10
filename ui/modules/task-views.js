import { button, dialog, esc, field, uid } from '../core/ui.js';
import { viewState } from '../workspace/state.js';

const defaults = {
  taskFilter:'', taskOwner:'', taskType:'', taskPriority:'', taskTag:'', taskSearch:'',
  taskView:'board', hideCompleted:false, compactCards:false,
  taskCardDescription:false, taskCardTags:true, taskCardDue:true,
};

const views = context => context.read()?.views ?? [];

function taskViewControls(saved, project) {
  const scoped=saved.filter(view=>view.project===(project ?? ''));
  const current=scoped.find(view=>view.id===viewState.taskPreset);
  return `<div class="task-saved-views">
    <select aria-label="Сохранённые виды" data-filter="taskPreset">
      <option value="">Сохранённые виды</option>
      ${scoped.map(view=>`<option value="${esc(view.id)}" ${current===view?'selected':''}>${esc(view.name)}</option>`).join('')}
    </select>
    ${button('Сохранить вид','tasks:save-view')}
  </div>`;
}

function applyTaskView(saved, project, id) {
  const selected=saved.find(item=>item.id===id && item.project===(project ?? ''));
  if (id && !selected) return;
  for (const [key,value] of Object.entries(defaults)) viewState[key]=selected?.settings?.[key] ?? value;
  viewState.taskPreset=selected?.id ?? '';
}

function openTaskView(context, project) {
  const current=views(context).find(view=>view.id===viewState.taskPreset && view.project===project);
  dialog.innerHTML=`<form class="dialog-inner" data-module="tasks" data-project="${esc(project)}" data-id="${esc(current?.id)}">
    <h2 id="dialog-title">Сохранить вид задач</h2>
    <p>Вид запомнит текущие фильтры, раскладку и поля карточек. Он будет доступен в общем пространстве.</p>
    ${field('Название','name',current?.name,{required:true})}
    ${current ? '<label class="view-check"><input type="checkbox" name="copy"> Сохранить как новый вид</label>' : ''}
    <p class="dialog-error" role="alert" hidden></p>
    <div class="dialog-actions"><div>${current ? button('Удалить вид','tasks:delete-view','','danger') : ''}</div>
    <div class="actions">${button('Отмена','close')}<button type="submit" class="button primary">Сохранить</button></div></div></form>`;
  dialog.querySelector('[name="name"]').maxLength=80;
  dialog.showModal();
}

async function saveTaskView(context, form) {
  const values=new FormData(form);
  const name=values.get('name').trim();
  const field=form.elements.name;
  const {project}=form.dataset;
  const id=(!values.has('copy') && form.dataset.id) || uid();
  const data=context.read() ?? {};
  const list=data.views ?? [];
  const duplicate=list.some(view=>view.project===project && view.id!==id && view.name.toLocaleLowerCase('ru-RU')===name.toLocaleLowerCase('ru-RU'));
  if (!name || duplicate) {
    field.setCustomValidity(duplicate?'Вид с таким названием уже есть.':'Введи название вида.');
    field.addEventListener('input',()=>field.setCustomValidity(''),{once:true});
    field.reportValidity();
    return;
  }
  const settings=Object.fromEntries(Object.keys(defaults).map(key=>[key,viewState[key]]));
  const record={id,name,project,settings};
  const next=list.some(view=>view.id===id) ? list.map(view=>view.id===id ? record : view) : [...list,record];
  if (await context.save({...data,views:next})) {
    viewState.taskPreset=id;
    dialog.close();
    context.refresh();
    context.root.querySelector('[data-filter="taskPreset"]')?.focus();
  }
}

async function deleteTaskView(context, control) {
  const data=context.read() ?? {};
  if (await context.save({...data,views:views(context).filter(view=>view.id!==control.form.dataset.id)})) {
    viewState.taskPreset='';
    dialog.close();
    context.refresh();
    context.root.querySelector('[data-filter="taskPreset"]')?.focus();
  }
}

export { applyTaskView, deleteTaskView, openTaskView, saveTaskView, taskViewControls };
