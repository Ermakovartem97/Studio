import { avatarContent, profileAppearance } from '../core/appearance.js';
import { studioEndpoint } from '../core/studio-directory.js';
import { esc } from '../core/ui.js';

let teamRequest;

document.addEventListener('profile-saved',()=>{ teamRequest=undefined; });

export function taskPeople() {
  const url=studioEndpoint('/api/access')+'&view=task-assignees';
  if (teamRequest?.url===url && teamRequest.until>Date.now()) return teamRequest.promise;
  const request={url,until:Date.now()+30000,promise:fetch(url,{cache:'no-store'}).then(async response=>{
    if (!response.ok) throw new Error('Список участников недоступен.');
    return (await response.json()).assignees;
  }).catch(error=>{
    if (teamRequest===request) teamRequest=undefined;
    throw error;
  })};
  teamRequest=request;
  return request.promise;
}

export function taskAvatar(name,id='') {
  const initials=name.trim().split(/\s+/).slice(0,2).map(part=>[...part][0] ?? '').join('') || '–';
  const color=Array.from(name).reduce((sum,letter)=>sum+letter.codePointAt(0),0)%5;
  return `<span class="board-avatar" data-tone="${color}" aria-hidden="true"
    ${id?`data-task-person="${esc(id)}"`:''}>${esc(initials.toLocaleUpperCase('ru-RU'))}</span>`;
}

export function showTaskAvatars(root,people) {
  const appearances=new Map(people.filter(person=>person.appearance).map(person=>[person.id,
    profileAppearance({...person.appearance,name:person.name})]));
  for (const element of root.querySelectorAll('[data-task-person]')) {
    const appearance=appearances.get(element.dataset.taskPerson);
    if (!appearance) continue;
    const content=avatarContent(appearance);
    if (element.innerHTML!==content) element.innerHTML=content;
    element.style.backgroundColor=appearance.avatarColor;
  }
}
