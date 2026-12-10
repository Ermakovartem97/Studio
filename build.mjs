import { readFile, mkdir, writeFile, copyFile, cp, readdir, rm } from 'node:fs/promises';

const assets = {'/':['text/html',await readFile(new URL('./ui/index.html',import.meta.url),'utf8')]};
for (const name of await readdir(new URL('./ui/', import.meta.url), { recursive: true })) {
  const file = name.replaceAll('\\', '/');
  const mime=file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : '';
  if (mime) assets['/'+file]=[mime,await readFile(new URL('./ui/'+file,import.meta.url),'utf8')];
}
await mkdir('dist/server', { recursive: true });
await mkdir('dist/.openai', { recursive: true });
try { await copyFile('.openai/hosting.json', 'dist/.openai/hosting.json'); }
catch (error) {
  if (error.code!=='ENOENT') throw error;
  await rm('dist/.openai/hosting.json',{force:true});
}
const server = await Promise.all(['studio-server.mjs','worker.mjs'].map(file=>readFile(file,'utf8')));
const shared = await Promise.all(['relation-data','workspace-scope'].map(name=>readFile('ui/core/'+name+'.js','utf8')));
await writeFile('dist/server/index.js', 'const assets = ' + JSON.stringify(assets) + ';\n'
  + shared.map(code=>code.replace(/^export /gm,'')).concat(server).join('\n') + '\nexport { getStudioAccess };\n');

const journal=JSON.parse(await readFile('drizzle/meta/_journal.json','utf8'));
const migrations=await Promise.all(journal.entries.map(async ({tag})=>({
  tag, statements:(await readFile('drizzle/'+tag+'.sql','utf8')).split('--> statement-breakpoint').map(sql=>sql.trim()).filter(Boolean),
})));
await writeFile('dist/server/migrations.js','export default '+JSON.stringify(migrations)+';\n');
await cp('ui','dist/public',{recursive:true});
