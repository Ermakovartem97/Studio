import { mountTerminal } from '../themes/terminal.js';

export const themes={
  standard:{name:'Стандартная',description:'Графит и мягкий сиреневый акцент',colors:['#191a1e','#c7c5f8']},
  terminal:{name:'Зелёный терминал',description:'Приборная панель с режимами дисплея',colors:['#131d13','#a7f3aa'],mount:mountTerminal},
};

let unmount;

export function applyTheme(id) {
  const theme=Object.hasOwn(themes,id) ? id : 'standard';
  const root=document.documentElement;
  if (root.dataset.theme===theme) return;
  unmount?.();
  unmount=undefined;
  root.dataset.theme=theme;
  const existing=document.getElementById('theme-style');
  if (theme==='standard') {
    existing?.remove();
    return;
  }
  const stylesheet=existing ?? document.createElement('link');
  stylesheet.id='theme-style';
  stylesheet.rel='stylesheet';
  stylesheet.href='/themes/'+theme+'.css';
  if (!existing) document.head.append(stylesheet);
  unmount=themes[theme].mount?.(root);
}
