import { esc } from './ui.js';
import { themes } from './themes.js';

const legacyColors={violet:'#a99be9',mint:'#71c6aa',amber:'#d9af67',rose:'#d391b2'};
const avatars={initials:['Инициалы',''],cat:['Кот','🐈'],fox:['Лиса','🦊'],robot:['Робот','🤖'],orbit:['Спутник','🛰']};
const covers={glow:'Свечение',grid:'Сетка',orbit:'Орбиты',lines:'Диагонали'};
const imageFormat=/^data:image\/(?:webp|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/;
const maxImageLength=220000;

export function profileAppearance(value) {
  const fallback=legacyColors[value.accent] ?? legacyColors.violet;
  const color=key=>/^#[0-9a-f]{6}$/i.test(value[key]) ? value[key] : fallback;
  const photo=typeof value.avatarPhoto==='string' && value.avatarPhoto.length<=maxImageLength && imageFormat.test(value.avatarPhoto) ? value.avatarPhoto : '';
  const github=/^[1-9][0-9]*$/.test(value.githubId ?? '') ? 'https://avatars.githubusercontent.com/u/'+value.githubId+'?s=192&v=4' : '';
  return {
    ...value,avatarPhoto:photo,githubAvatar:github,
    avatar:photo && value.avatar==='photo' ? 'photo' : github && value.avatar==='github' ? 'github' :
      Object.hasOwn(avatars,value.avatar) ? value.avatar : 'initials',
    cover:Object.hasOwn(covers,value.cover) ? value.cover : 'glow',
    theme:Object.hasOwn(themes,value.theme) ? value.theme : 'standard',
    avatarColor:color('avatarColor'),coverColor:color('coverColor'),
  };
}

export function avatarContent(value) {
  if (value.avatar==='photo' || value.avatar==='github') return `<img class="profile-avatar-photo" alt="" src="${esc(value.avatar==='github'?value.githubAvatar:value.avatarPhoto)}">`;
  if (value.avatar!=='initials') return avatars[value.avatar][1];
  return esc(value.name.trim().split(/\s+/).slice(0,2).map(word=>[...word][0] || '').join('').toLocaleUpperCase('ru-RU') || 'Я');
}

export function avatarControls(value) {
  return `<fieldset class="appearance-group"><legend>Аватар</legend><div class="avatar-options">
    ${Object.entries(avatars).map(([id,[label,symbol]])=>`<label class="avatar-choice" title="${label}"><input type="radio" name="avatar" value="${id}" ${id===value.avatar?'checked':''}><span aria-hidden="true">${symbol || 'Аа'}</span><span class="sr-only">${label}</span></label>`).join('')}
    ${value.githubAvatar?`<label class="avatar-choice" title="Фото из GitHub"><input type="radio" name="avatar" value="github" ${value.avatar==='github'?'checked':''}><span aria-hidden="true"><img class="profile-avatar-photo" alt="" src="${esc(value.githubAvatar)}"></span><span class="sr-only">Фото из GitHub</span></label>`:''}
    <label class="avatar-choice avatar-personal" ${value.avatarPhoto?'':'hidden'} title="Моё фото"><input type="radio" name="avatar" value="photo" ${value.avatar==='photo'?'checked':''}><span aria-hidden="true"><img class="profile-avatar-photo" alt="" ${value.avatarPhoto?`src="${esc(value.avatarPhoto)}"`:''}></span><span class="sr-only">Моё фото</span></label>
    <input type="hidden" name="avatarPhoto" value="${esc(value.avatarPhoto)}">
    <label class="button avatar-upload"><input type="file" data-avatar-file aria-label="Загрузить фото" accept="image/jpeg,image/png,image/webp"><span aria-hidden="true">Загрузить фото</span></label>
    <button class="text-btn" type="button" data-avatar-remove ${value.avatarPhoto?'':'hidden'}>Удалить фото</button>
  </div></fieldset>`;
}

function colorControl(label,key,color) {
  return `<div class="appearance-color"><span>${label}</span><span><input type="color" data-color-picker="${key}" aria-label="${label} в палитре" value="${esc(color)}">
    <input class="appearance-hex" name="${key}" type="text" spellcheck="false" required maxlength="7" pattern="#[0-9A-Fa-f]{6}" aria-label="${label} в HEX" value="${esc(color.toUpperCase())}"></span></div>`;
}

export function appearanceControls(value) {
  return `<fieldset class="appearance-group"><legend>Шапка профиля</legend><div class="cover-options">
    ${Object.entries(covers).map(([id,label])=>`<label class="cover-choice"><input type="radio" name="cover" value="${id}" ${id===value.cover?'checked':''}><span class="cover-swatch" data-cover="${id}" style="--cover-color:${esc(value.coverColor)}" aria-hidden="true"></span><span>${label}</span></label>`).join('')}
  </div></fieldset>
  <div class="appearance-group appearance-colors">${colorControl('Цвет аватара','avatarColor',value.avatarColor)}${colorControl('Цвет шапки','coverColor',value.coverColor)}</div>
  <fieldset class="appearance-group"><legend>Тема пространства</legend><div class="theme-options">
    ${Object.entries(themes).map(([id,{name,description,colors}])=>`<label class="theme-choice"><input type="radio" name="theme" value="${id}" ${id===value.theme?'checked':''}>
      <span class="theme-swatch" style="--theme-sample-bg:${colors[0]};--theme-sample-ink:${colors[1]}" aria-hidden="true"><i></i><i></i><i></i></span><span><strong>${esc(name)}</strong><small>${esc(description)}</small></span></label>`).join('')}
  </div></fieldset>`;
}

export async function encodeAvatar(file) {
  if (!['image/jpeg','image/png','image/webp'].includes(file.type)) throw new Error('Выбери фото в формате JPG, PNG или WebP.');
  if (file.size>10*1024*1024) throw new Error('Фото должно быть меньше 10 МБ.');
  const image=await createImageBitmap(file).catch(()=>{ throw new Error('Это фото не удалось открыть.'); });
  try {
    const size=Math.min(image.width,image.height);
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=Math.min(256,size);
    const context=canvas.getContext('2d');
    context.drawImage(image,(image.width-size)/2,(image.height-size)/2,size,size,0,0,canvas.width,canvas.height);
    const webp=canvas.toDataURL('image/webp',.86);
    const photo=webp.startsWith('data:image/webp;') ? webp : canvas.toDataURL('image/jpeg',.84);
    if (photo.length>maxImageLength || !imageFormat.test(photo)) throw new Error('Не удалось подготовить фото. Попробуй другое изображение.');
    return photo;
  } finally { image.close(); }
}
