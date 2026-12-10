import { modules } from '../workspace/modules.js';
import { studioAccess } from './studio-access.js';

export function installedModules() {
  const byId=new Map(modules.filter(module=>module.enabled!==false).map(module=>[module.id,module]));
  const ordered=[];
  for (const id of studioAccess.moduleOrder) {
    if (byId.has(id)) ordered.push(byId.get(id));
    byId.delete(id);
  }
  return [...ordered,...byId.values()];
}

export function enabledModules() {
  return installedModules().filter(module=>!studioAccess.hiddenModules.includes(module.id));
}

export function isModuleEnabled(id) {
  return enabledModules().some(module=>module.id===id);
}

export function findModule(page) {
  return modules.find(module=>module.id===page || module.routes?.includes(page));
}

export function projectSections() {
  return Object.fromEntries(modules.filter(module=>module.enabled!==false && !studioAccess.hiddenModules.includes(module.id))
    .flatMap(module=>Object.entries(module.projectSections ?? {})
    .map(([id,section])=>[id,{...section,module}])));
}
