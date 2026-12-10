const moduleFields={
  projects:['projects','services'],
  ideas:['ideas'],
  tasks:['tasks','taskColumns','nextTaskNumber'],
  finance:['transactions','models'],
};

export function changedWorkspaceModules(before,after) {
  const changed=(oldValue,newValue)=>JSON.stringify(oldValue)!==JSON.stringify(newValue);
  const scopes=new Set(Object.entries(moduleFields)
    .filter(([,fields])=>fields.some(key=>changed(before[key],after[key]))).map(([id])=>id));
  const oldExtensions=before.extensions ?? {}, newExtensions=after.extensions ?? {};
  for (const id of new Set([...Object.keys(oldExtensions),...Object.keys(newExtensions)])) {
    if (changed(oldExtensions[id],newExtensions[id])) scopes.add(id);
  }
  const existing=new Set((before.recordLinks ?? []).map(link=>JSON.stringify(link)));
  for (const link of after.recordLinks ?? []) {
    if (!existing.has(JSON.stringify(link)) && link.rule!=='legacy-idea-project') {
      scopes.add(link.from.module);
      scopes.add(link.to.module);
    }
  }
  return [...scopes];
}
