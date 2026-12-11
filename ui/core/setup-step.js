import { esc } from './ui.js';

export function setupStep(icon,title,description,action,heading='h3') {
  const mark=icon==='link' ? '<div class="studio-entry-mark studio-entry-mark-link" aria-hidden="true"><i></i><i></i></div>' :
    `<div class="studio-entry-mark" aria-hidden="true">${esc(icon)}</div>`;
  return `<article class="studio-entry-card">
    ${mark}
    <${heading}>${esc(title)}</${heading}>
    <p class="sub">${esc(description)}</p>
    ${action}
  </article>`;
}
