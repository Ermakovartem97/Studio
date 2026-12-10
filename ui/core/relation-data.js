// Defaults are data. Saving an empty rule list disables all default actions in that studio.
export const defaultLinkRules = [{
  id:'idea-project', name:'Создать проект', from:'ideas', to:'projects',
  fields:[
    {from:'title',to:'name',mode:'copy'},
    {from:'description',to:'description',mode:'live'},
    {from:'test',to:'next',mode:'copy'},
  ],
}];

export function validRelationData(data) {
  const identifier=value=>typeof value==='string' && /^[a-z0-9][a-z0-9-]{0,79}$/.test(value);
  const fieldKey=value=>typeof value==='string' && value.trim()===value && value.length>0 && value.length<=100;
  const endpoint=value=>value && identifier(value.module) && typeof value.id==='string' && value.id.length>0 && value.id.length<=180;
  const {linkRules,recordLinks}=data;
  if (linkRules!==undefined && (!Array.isArray(linkRules) || linkRules.length>60 ||
    !linkRules.every(rule=>rule && identifier(rule.id) && identifier(rule.from) && identifier(rule.to) && rule.from!==rule.to &&
      typeof rule.name==='string' && rule.name.trim().length>0 && rule.name.length<=70 &&
      Array.isArray(rule.fields) && rule.fields.length<=40 && rule.fields.every(pair=>pair &&
        fieldKey(pair.from) && fieldKey(pair.to) && ['copy','live'].includes(pair.mode)) &&
      new Set(rule.fields.map(pair=>pair.to)).size===rule.fields.length) ||
    new Set(linkRules.map(rule=>rule.id)).size!==linkRules.length)) return false;
  return recordLinks===undefined || Array.isArray(recordLinks) && recordLinks.length<=3000 &&
    recordLinks.every(link=>link && identifier(link.rule) && endpoint(link.from) && endpoint(link.to) && link.from.module!==link.to.module);
}
