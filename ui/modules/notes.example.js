// Example extension. Enable it in workspace/modules.js.
export default {
  id:'notes',
  title:'Заметки',
  icon:'✎',
  enabled:false,

  render({ui,read}) {
    const note=read()?.text ?? '';
    return ui.heading('Заметки','') + ui.card('Заметка студии',`
      <form data-module="notes">
        <label>Текст<textarea name="text" maxlength="4000">${ui.esc(note)}</textarea></label>
        <button class="button primary" type="submit">Сохранить</button>
      </form>`);
  },

  submit({save},form) {
    return save({text:new FormData(form).get('text').trim()});
  },
};
