import { modules } from '../workspace/modules.js';
import { studioAccess } from './studio-access.js';

let moduleState;

function currentModules() {
  if (moduleState?.access===studioAccess) return moduleState;
  const registered=modules.filter(module=>module.enabled!==false);
  const hidden=new Set(studioAccess.hiddenModules);
  const byId=new Map(registered.map(module=>[module.id,module]));
  const installed=[];
  for (const id of studioAccess.moduleOrder) {
    if (byId.has(id)) installed.push(byId.get(id));
    byId.delete(id);
  }
  installed.push(...byId.values());
  const enabled=installed.filter(module=>!hidden.has(module.id));
  const sections=Object.fromEntries(registered.filter(module=>!hidden.has(module.id)).flatMap(module=>
    Object.entries(module.projectSections ?? {}).map(([id,section])=>[id,{...section,module}])));
  moduleState={access:studioAccess,installed,enabled,sections};
  return moduleState;
}

export const installedModules=()=>currentModules().installed;
export const enabledModules=()=>currentModules().enabled;
export const projectSections=()=>currentModules().sections;

export function isModuleEnabled(id) {
  return enabledModules().some(module=>module.id===id);
}

export function findModule(page) {
  return modules.find(module=>module.id===page || module.routes?.includes(page));
}
