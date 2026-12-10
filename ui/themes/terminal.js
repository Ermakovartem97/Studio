const settingsKey='studio.terminal.display';

export function mountTerminal(root) {
  let mode='crt';
  try { if ((localStorage.getItem(settingsKey) ?? localStorage.getItem('duet.terminal.display'))==='plain') mode='plain'; }
  catch { /* The display can still be switched for this visit. */ }
  root.dataset.terminalDisplay=mode;

  const control=document.createElement('fieldset');
  control.className='terminal-display';
  control.innerHTML=`<legend class="sr-only">Режим дисплея</legend>
    <span class="terminal-display-label" aria-hidden="true">Дисплей</span>
    <label><input type="radio" name="terminal-display" value="plain" ${mode==='plain'?'checked':''}><span>Чистый</span></label>
    <label><input type="radio" name="terminal-display" value="crt" ${mode==='crt'?'checked':''}><span>ЭЛТ</span></label>`;
  document.querySelector('.top-actions').before(control);
  control.addEventListener('change',event=>{
    const value=event.target.value;
    root.dataset.terminalDisplay=value;
    try { localStorage.setItem(settingsKey,value); }
    catch { /* Keep the display setting for this visit. */ }
  });
  return ()=>{
    control.remove();
    delete root.dataset.terminalDisplay;
  };
}
