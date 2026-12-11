import { readFile, mkdir, writeFile, copyFile, cp, readdir, rm } from 'node:fs/promises';

const files=await readdir('ui',{recursive:true,withFileTypes:true});
const assets=Object.fromEntries(await Promise.all(files.flatMap(entry=>{
  if (!entry.isFile()) return [];
  const file=(entry.parentPath+'/'+entry.name).replaceAll('\\','/');
  const mime=file==='ui/index.html'?'text/html':file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'';
  return mime?[readFile(file,'utf8').then(content=>[file==='ui/index.html'?'/':file.slice(2),[mime,content]])]:[];
})));

await mkdir('dist/server/ui/core',{recursive:true});
await mkdir('dist/.openai', { recursive: true });
try { await copyFile('.openai/hosting.json', 'dist/.openai/hosting.json'); }
catch (error) {
  if (error.code!=='ENOENT') throw error;
  await rm('dist/.openai/hosting.json',{force:true});
}
const journal=JSON.parse(await readFile('drizzle/meta/_journal.json','utf8'));
const migrations=await Promise.all(journal.entries.map(async ({tag})=>({
  tag, statements:(await readFile('drizzle/'+tag+'.sql','utf8')).split('--> statement-breakpoint').map(sql=>sql.trim()).filter(Boolean),
})));
const workerFiles=['worker.mjs','studio-server.mjs','studio-http.mjs','ui/core/relation-data.js','ui/core/workspace-scope.js'];
// Remove stale output from deleted UI modules before copying the current assets.
await rm(new URL('./dist/public',import.meta.url),{recursive:true,force:true});
await Promise.all([
  ...workerFiles.map(file=>copyFile(file,'dist/server/'+file)),
  writeFile('dist/server/index.js',`import worker from './worker.mjs';
export { getStudioAccess } from './studio-server.mjs';
const assets = ${JSON.stringify(assets)};
export default { fetch: (request, env) => worker.fetch(request, env, assets) };
`),
  writeFile('dist/server/migrations.js','export default '+JSON.stringify(migrations)+';\n'),
  cp('ui','dist/public',{recursive:true}),
]);
