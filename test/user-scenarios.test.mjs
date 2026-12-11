import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createClient } from '@libsql/client';
import { issueSession } from '../server/vercel-auth.mjs';
import { migrate, workerDatabase } from '../server/vercel-db.mjs';
import { createVercelHandler } from '../server/vercel-handler.mjs';
import localWorker from '../dist/server/index.js';

const origin='https://yatam.example.test';
const env={STUDIO_URL:origin,TURSO_DATABASE_URL:'file:test.db',TURSO_AUTH_TOKEN:'test',
  GITHUB_CLIENT_ID:'test',GITHUB_CLIENT_SECRET:'test',STUDIO_OWNER_GITHUB_ID:'1'};
const empty=()=>({projects:[],ideas:[],tasks:[],transactions:[],services:[],models:{},demo:false});
const project={id:'project',name:'Сайт',stage:'development'};
const task={id:'task',title:'Проверить форму',project:'project',stage:'todo',number:1,owner:'Марина'};
const idea={id:'idea',title:'Форма заявки',description:'Собрать обратную связь',stage:'new'};
const savedProfile={name:'Марина',role:'Дизайнер',bio:'',accent:'violet',startPage:'tasks',
  reduceMotion:true,searchShortcut:true,theme:'terminal'};

async function setup(t) {
  const client=createClient({url:'file::memory:'});
  t.after(()=>client.close());
  await migrate(client);
  const db=workerDatabase(client);
  const handle=createVercelHandler({env,database:async()=>db});
  const identities={};
  for (const role of ['owner','admin','member','viewer','stranger']) {
    const email=role+'@example.test', id='email:'+role;
    await db.prepare('INSERT INTO studio_auth_accounts (email,user_id) VALUES (?,?)').bind(email,id).run();
    identities[role]=(await issueSession(db,new Request(origin),email,id)).split(';')[0];
  }
  await db.prepare("UPDATE studios SET creator_email='owner@example.test' WHERE id='main'").run();
  for (const role of ['admin','member','viewer']) {
    await db.prepare("INSERT INTO studio_members (studio_id,email,role) VALUES ('main',?,?)").bind(role+'@example.test',role).run();
  }
  const call=(path,who='owner',body,method=body?'PUT':'GET',headers={})=>handle(new Request(origin+path,{
    method,
    headers:{Origin:origin,...(identities[who]?{Cookie:identities[who]}:{}),
      ...(body?{'Content-Type':'application/json'}:{}),...headers},
    body:body?JSON.stringify(body):undefined,
  }));
  const workspace=(who='owner',studio='main',suffix='')=>call('/api/workspace?studio='+studio+suffix,who);
  const write=(data,revision=0,scope=['projects'],who='owner',studio='main')=>
    call('/api/workspace?studio='+studio,who,{data,revision,scope});
  const access=(body,who='owner',studio='main')=>call('/api/access?studio='+studio,who,body);
  return {db,call,workspace,write,access};
}

const scenarios=[
  ['01. Открыть локальную Студию и загрузить интерфейс',async()=>{
    for (const path of ['/','/app.js','/app.css','/core/navigation.js']) {
      const request=new Request(origin+path,{headers:{'oai-authenticated-user-id':'local'}});
      const response=await localWorker.fetch(request,{});
      assert.equal(response.status,200,path);
      assert.ok((await response.text()).length>100,path);
    }
  }],
  ['02. Создать рабочую студию и увидеть себя её создателем',async({call,workspace,access})=>{
    const id=randomUUID();
    assert.equal((await call('/api/studios','owner',{id,name:'Новая студия'})).status,200);
    const {studios}=await (await call('/api/studios')).json();
    assert.ok(studios.some(studio=>studio.id===id && studio.role==='creator'));
    assert.equal((await (await access(undefined,'owner',id)).json()).role,'creator');
    assert.deepEqual(await (await workspace('owner',id)).json(),{revision:0,data:null});
  }],
  ['03. Переключаться между студиями с отдельными проектами',async({call,workspace,write})=>{
    const id=randomUUID();
    assert.equal((await call('/api/studios','owner',{id,name:'Вторая'})).status,200);
    assert.equal((await write({...empty(),projects:[project]})).status,200);
    assert.equal((await write({...empty(),projects:[{...project,name:'Другой сайт'}]},0,['projects'],'owner',id)).status,200);
    assert.equal((await (await workspace()).json()).data.projects[0].name,'Сайт');
    assert.equal((await (await workspace('owner',id)).json()).data.projects[0].name,'Другой сайт');
  }],
  ['04. Участник видит доступную студию, посторонний её не открывает',async({call,workspace})=>{
    const {studios}=await (await call('/api/studios','member')).json();
    assert.deepEqual(studios.map(studio=>studio.role),['member']);
    assert.equal((await workspace('stranger')).status,403);
    assert.equal((await workspace('anonymous')).status,401);
  }],
  ['05. Администратор переименовывает студию, участник не может',async({access})=>{
    assert.equal((await access({action:'rename',name:'Новое имя'},'member')).status,403);
    assert.equal((await access({action:'rename',name:'Команда дизайна'},'admin')).status,200);
    assert.equal((await (await access(undefined,'member')).json()).name,'Команда дизайна');
  }],
  ['06. Создатель архивирует и восстанавливает студию с её данными',async({access,workspace,write,call})=>{
    assert.equal((await write({...empty(),projects:[project]})).status,200);
    assert.equal((await access({action:'archive'},'admin')).status,403);
    assert.equal((await access({action:'archive'})).status,200);
    assert.equal((await workspace()).status,410);
    assert.deepEqual((await (await call('/api/studios','viewer')).json()).studios,[]);
    assert.equal((await access({action:'restore'})).status,200);
    assert.deepEqual((await (await workspace()).json()).data.projects,[project]);
  }],
  ['07. Добавить задачу в проект с исполнителем и номером',async({write,workspace})=>{
    const data={...empty(),projects:[project],tasks:[task],nextTaskNumber:2};
    assert.equal((await write(data,0,['projects','tasks'],'member')).status,200);
    assert.deepEqual((await (await workspace('member')).json()).data.tasks,[task]);
  }],
  ['08. Переместить задачу в другую колонку и сохранить порядок',async({write,workspace})=>{
    const data={...empty(),projects:[project],tasks:[task,{...task,id:'second',number:2}]};
    assert.equal((await write(data,0,['projects','tasks'])).status,200);
    const moved=[{...data.tasks[1],stage:'doing'},task];
    assert.equal((await write({...data,tasks:moved},1,['tasks'],'member')).status,200);
    assert.deepEqual((await (await workspace()).json()).data.tasks,moved);
  }],
  ['09. Сохранить только первую из двух одновременных правок',async({write,workspace})=>{
    const data={...empty(),projects:[project]};
    assert.equal((await write(data)).status,200);
    const updates=['Первая вкладка','Вторая вкладка'].map(name=>write({...data,projects:[{...project,name}]},1));
    const result=await Promise.all(updates);
    assert.deepEqual(result.map(response=>response.status).sort(),[200,409]);
    assert.equal((await result.find(response=>response.status===409).json()).code,'workspace_conflict');
    const saved=await (await workspace()).json();
    assert.equal(saved.revision,2);
    assert.equal(saved.data.projects[0].name,result[0].ok?'Первая вкладка':'Вторая вкладка');
  }],
  ['10. Сохранить идею с полями и перевести её в проработку',async({write,workspace})=>{
    const customFields=[{id:'audience',name:'Аудитория',value:'Команды до пяти человек'}];
    const data={...empty(),ideas:[{...idea,customFields}]};
    assert.equal((await write(data,0,['ideas'])).status,200);
    const updated={...data.ideas[0],stage:'testing'};
    assert.equal((await write({...data,ideas:[updated]},1,['ideas'],'member')).status,200);
    assert.deepEqual((await (await workspace()).json()).data.ideas,[updated]);
  }],
  ['11. Создать проект из идеи и сохранить связь с ней',async({write,workspace})=>{
    const data={...empty(),ideas:[idea]};
    assert.equal((await write(data,0,['ideas'])).status,200);
    const linked={...project,name:idea.title,description:idea.description};
    const link={rule:'idea-project',from:{module:'ideas',id:idea.id},to:{module:'projects',id:linked.id}};
    assert.equal((await write({...data,projects:[linked],recordLinks:[link]},1,['ideas','projects'],'member')).status,200);
    const {data:result}=await (await workspace()).json();
    assert.deepEqual(result.projects,[linked]);
    assert.deepEqual(result.recordLinks,[link]);
  }],
  ['12. Записать сервисы проекта и связи между ними',async({write,workspace})=>{
    const services=[{id:'frontend',project:'project',name:'Vercel',role:'front',parent:''},
      {id:'model',parent:'frontend',project:'project',name:'OpenRouter',role:'ai'}];
    assert.equal((await write({...empty(),projects:[project],services})).status,200);
    assert.deepEqual((await (await workspace()).json()).data.services,services);
  }],
  ['13. Записать доход и расход по проекту',async({write,workspace})=>{
    const transactions=[{id:'income',project:'project',type:'revenue',amount:12000,date:'2026-12-10'},
      {id:'expense',project:'project',type:'expense',amount:4000,date:'2026-12-10'}];
    assert.equal((await write({...empty(),projects:[project],transactions},0,['projects','finance'],'member')).status,200);
    assert.deepEqual((await (await workspace()).json()).data.transactions,transactions);
  }],
  ['14. Сохранить финансовую модель отдельно для каждого проекта',async({write,workspace})=>{
    const base={traffic:1000,growth:10,conversion:2,price:1500,fee:3,unit:100,fixed:10000,start:'2026-12'};
    const models={project:{base},other:{base:{...base,price:2000,conversion:0.5}}};
    const data={...empty(),projects:[project,{id:'other',name:'Магазин'}],models};
    assert.equal((await write(data,0,['projects','finance'])).status,200);
    assert.deepEqual((await (await workspace()).json()).data.models,models);
  }],
  ['15. Выключить модуль задач и продолжить работу с проектами',async({access,write})=>{
    const data={...empty(),projects:[project],tasks:[task]};
    assert.equal((await write(data,0,['projects','tasks'])).status,200);
    assert.equal((await access({action:'modules',hiddenModules:['tasks']},'admin')).status,200);
    const refused=await write({...data,tasks:[]},1,['projects'],'member');
    assert.equal(refused.status,409);
    assert.equal((await refused.json()).code,'module_disabled');
    const updated={...data,projects:[{...project,name:'Обновление'}]};
    assert.equal((await write(updated,1,['projects'],'member')).status,200);
  }],
  ['16. Включить модуль обратно и найти сохранённые задачи',async({access,write,workspace})=>{
    assert.equal((await write({...empty(),tasks:[task]},0,['tasks'])).status,200);
    assert.equal((await access({action:'modules',hiddenModules:['tasks']})).status,200);
    assert.equal((await access({action:'modules',hiddenModules:[]})).status,200);
    const {hiddenModules}=await (await access(undefined,'member')).json();
    assert.deepEqual(hiddenModules,[]);
    assert.deepEqual((await (await workspace('member')).json()).data.tasks,[task]);
  }],
  ['Первый проект сохраняется в пустой студии с выключенным модулем задач',async({access,write,workspace})=>{
    assert.equal((await access({action:'modules',hiddenModules:['tasks']},'admin')).status,200);
    const data={...empty(),projects:[project],nextTaskNumber:1};
    assert.equal((await write(data,0,['projects'],'member')).status,200);
    assert.deepEqual((await (await workspace('member')).json()).data,data);
  }],
  ['17. Изменить порядок модулей и защититься от устаревшей настройки',async({access})=>{
    assert.equal((await access({action:'modules',moduleOrder:['tasks','ideas','projects']})).status,200);
    const stale=await access({action:'modules',moduleOrder:['projects','tasks'],expected:{hiddenModules:[],moduleOrder:[]}},'admin');
    assert.equal(stale.status,409);
    assert.match((await stale.json()).message,/Настройки модулей уже изменились/);
    assert.deepEqual((await (await access(undefined,'viewer')).json()).moduleOrder,['tasks','ideas','projects']);
  }],
  ['18. Дать доступ на просмотр и отозвать его',async({access,write,workspace})=>{
    assert.equal((await access({action:'grant',email:'stranger@example.test',role:'viewer'})).status,200);
    assert.equal((await workspace('stranger')).status,200);
    assert.equal((await write(empty(),0,['projects'],'stranger')).status,403);
    assert.equal((await access({action:'revoke',email:'stranger@example.test'})).status,200);
    assert.equal((await workspace('stranger')).status,403);
  }],
  ['19. Сохранить личные настройки независимо от выбранной студии',async({call,workspace})=>{
    const save=await call('/api/profile','member',{profile:savedProfile,revision:0});
    assert.equal(save.status,200);
    assert.deepEqual((await (await call('/api/profile?studio=main','member')).json()).profile,savedProfile);
    assert.equal((await (await call('/api/profile','viewer')).json()).profile,null);
    assert.deepEqual(await (await workspace('member')).json(),{revision:0,data:null});
  }],
  ['20. Проверить доступность студии и получить только новые данные',async({call,write,workspace})=>{
    assert.deepEqual(await (await call('/api/health?studio=main','member')).json(),{status:'ok'});
    assert.equal((await write({...empty(),projects:[project]})).status,200);
    assert.deepEqual(await (await workspace('member','main','&since=1')).json(),{revision:1,unchanged:true});
    const result=await (await workspace('member','main','&since=0')).json();
    assert.deepEqual(result.data.projects,[project]);
  }],
  ['Исполнители задачи доступны только внутри студии',async({call,access})=>{
    assert.equal((await call('/api/profile','member',{profile:savedProfile,revision:0})).status,200);
    const endpoint='/api/access?studio=main&view=task-assignees';
    const {assignees}=await (await call(endpoint,'member')).json();
    assert.equal(assignees.length,4);
    const self=assignees.find(person=>person.self);
    assert.deepEqual(self,{id:self.id,name:'Марина',self:true});
    const {assignees:fromOwner}=await (await call(endpoint)).json();
    assert.deepEqual(fromOwner.find(person=>person.id===self.id),{...self,self:false});
    assert.equal((await call(endpoint,'stranger')).status,403);
    assert.equal((await access({action:'modules',hiddenModules:['tasks']})).status,200);
    assert.equal((await call(endpoint,'member')).status,403);
  }],
  ['Участник назначает задачу себе, сохранённый исполнитель переживает отзыв доступа',async({call,write,workspace,access})=>{
    const endpoint='/api/access?studio=main&view=task-assignees';
    const {assignees}=await (await call(endpoint,'member')).json();
    const self=assignees.find(person=>person.self);
    const assigned={...task,owner:self.name,assigneeId:self.id};
    const data={...empty(),tasks:[assigned]};
    assert.equal((await write({...data,tasks:[{...assigned,assigneeId:'unknown'}]},0,[],'member')).status,400);
    assert.equal((await write(data,0,['tasks'],'member')).status,200);
    assert.deepEqual((await (await workspace()).json()).data.tasks,[assigned]);
    assert.equal((await access({action:'revoke',email:'member@example.test'})).status,200);
    assert.equal((await write({...data,tasks:[{...assigned,title:'Обновить форму'}]},1,['tasks'])).status,200);
    assert.equal((await write({...data,tasks:[assigned,{...assigned,id:'new-task'}]},2,['tasks'])).status,400);
    const cleared={...assigned,owner:'',assigneeId:''};
    assert.equal((await write({...data,tasks:[cleared]},2,['tasks'])).status,200);
    assert.deepEqual((await (await workspace()).json()).data.tasks,[cleared]);
  }],
  ['Шаги задачи сохраняются и отмечаются независимо от статуса задачи',async({write,workspace})=>{
    const data={...empty(),tasks:[task]};
    const steps=[{id:'one',title:'Собрать материалы',done:false},{id:'two',title:'Открыть форму',done:true}];
    assert.equal((await write({...data,tasks:[{...task,subtasks:steps}]},0,['tasks'],'member')).status,200);
    assert.equal((await write({...data,tasks:[{...task,subtasks:[steps[0],steps[0]]}]},1,['tasks'],'member')).status,400);
    steps[0].done=true;
    assert.equal((await write({...data,tasks:[{...task,subtasks:steps}]},1,['tasks'],'member')).status,200);
    assert.deepEqual((await (await workspace('viewer')).json()).data.tasks,[{...task,subtasks:steps}]);
  }],
  ['Обсуждение доступно команде, а повтор отправки не дублирует комментарий',async({db,write,call,access})=>{
    const taskData={...empty(),tasks:[task]};
    const thread='/api/workspace?studio=main&view=task-comments&task=task';
    const message={clientId:randomUUID(),body:'Посмотри, пожалуйста, форму.',authorName:'Чужое имя'};
    assert.equal((await call(thread,'member',message)).status,404);
    assert.equal((await write(taskData,0,['tasks'])).status,200);
    assert.equal((await call('/api/profile','member',{profile:savedProfile,revision:0})).status,200);
    const [post,retry]=await Promise.all([call(thread,'member',message),call(thread,'member',message)]);
    assert.equal(post.status,201);
    assert.equal(retry.status,201);
    const {comment}=await post.json();
    assert.equal(comment.authorName,'Марина');
    assert.equal(comment.body,message.body);
    assert.deepEqual(await retry.json(),{comment});
    assert.deepEqual(await (await call(thread,'viewer')).json(),{comments:[comment],hasMore:false});
    assert.deepEqual(await (await call(thread+'&after='+comment.id,'viewer')).json(),{comments:[],hasMore:false});
    assert.equal((await call(thread,'viewer',message)).status,403);
    assert.equal((await call(thread,'stranger')).status,403);
    assert.equal((await access({action:'modules',hiddenModules:['tasks']})).status,200);
    assert.equal((await call(thread,'member')).status,403);
    assert.equal((await access({action:'modules',hiddenModules:[]})).status,200);
    assert.equal((await write(empty(),1,['tasks'])).status,200);
    assert.equal((await call(thread,'member')).status,404);
    assert.equal((await db.prepare('SELECT COUNT(*) AS count FROM studio_task_comments').first()).count,0);
    assert.equal((await write(taskData,2,['tasks'])).status,200);
    assert.equal((await call(thread,'member',message)).status,201);
    assert.equal((await access({action:'archive'})).status,200);
    assert.equal((await access({action:'purge',confirmName:'Моя студия'})).status,200);
    assert.equal((await db.prepare('SELECT COUNT(*) AS count FROM studio_task_comments').first()).count,0);
  }],
  ['Аватар исполнителя использует выбранное в профиле фото или GitHub',async({db,call})=>{
    await db.prepare("UPDATE studio_auth_accounts SET github_id='github:42' WHERE email='owner@example.test'").run();
    const route='/api/access?studio=main&view=task-assignees';
    const {assignees}=await (await call(route,'member')).json();
    const owner=assignees.find(person=>person.name==='Создатель');
    assert.equal(owner.appearance.githubId,'42');
    const avatarPhoto='data:image/jpeg;base64,/9j/4A==';
    const profile={...savedProfile,avatar:'photo',avatarPhoto};
    assert.equal((await call('/api/profile','owner',{profile,revision:0})).status,200);
    const {assignees:updated}=await (await call(route,'member')).json();
    const appearance=updated.find(person=>person.id===owner.id).appearance;
    assert.equal(appearance.avatar,'photo');
    assert.equal(appearance.avatarPhoto,avatarPhoto);
    assert.equal(appearance.githubId,undefined);
  }],
  ['21. Безвозвратно удалить только выбранную студию из архива',async({db,call,write,access,workspace})=>{
    const id=randomUUID(), name='Тестовая студия';
    assert.equal((await call('/api/studios','owner',{id,name})).status,200);
    assert.equal((await write({...empty(),projects:[project]},0,['projects'],'owner',id)).status,200);
    assert.equal((await write({...empty(),projects:[{...project,name:'Другой сайт'}]})).status,200);
    assert.equal((await access({action:'grant',email:'admin@example.test',role:'admin'},'owner',id)).status,200);
    const invite=await call('/api/invitations','owner',{action:'create',studio:id,role:'viewer'},'POST');
    assert.equal(invite.status,201);
    const {token}=await invite.json();
    await db.prepare('INSERT INTO studio_guest_device_links VALUES (?,?,?,?)')
      .bind('device-target','source-target',id,Date.now()+60_000).run();
    await db.prepare('INSERT INTO studio_guest_device_links VALUES (?,?,?,?)')
      .bind('device-keep','source-keep','main',Date.now()+60_000).run();
    assert.equal((await call('/api/profile','owner',{profile:savedProfile,revision:0})).status,200);
    const purge={action:'purge',confirmName:name};
    assert.equal((await access(purge,'owner',id)).status,409);
    assert.equal((await access({action:'archive'},'owner',id)).status,200);
    assert.equal((await access(purge,'admin',id)).status,403);
    assert.equal((await access({...purge,confirmName:'Другое название'},'owner',id)).status,400);
    assert.equal((await call('/api/access?studio='+id,'owner',purge,'PUT',{Origin:'https://other.example.test'})).status,403);
    assert.equal((await access(purge,'owner',id)).status,200);
    assert.equal((await access({action:'restore'},'owner',id)).status,403);
    assert.equal((await workspace('owner',id)).status,403);
    const {studios}=await (await call('/api/studios')).json();
    assert.ok(!studios.some(studio=>studio.id===id));
    for (const table of ['studio_members','studio_invitations','studio_workspaces','studio_guest_device_links']) {
      const {count}=await db.prepare(`SELECT count(*) AS count FROM ${table} WHERE studio_id=?`).bind(id).first();
      assert.equal(count,0,table);
    }
    assert.equal((await call('/api/invitations','anonymous',{action:'guest-inspect',token},'POST')).status,404);
    assert.equal((await call('/api/studios','owner',{id,name})).status,409);
    assert.equal((await (await workspace()).json()).data.projects[0].name,'Другой сайт');
    assert.ok(await db.prepare("SELECT token_hash FROM studio_guest_device_links WHERE token_hash='device-keep'").first());
    assert.deepEqual((await (await call('/api/profile','owner')).json()).profile,savedProfile);
  }],
  ['22. Удалить исходную студию вместе с данными старой схемы',async({db,access})=>{
    await db.prepare('INSERT INTO workspace VALUES (1,1,?)').bind('{}').run();
    await db.prepare('INSERT INTO studio_access (email,role) VALUES (?,?)').bind('archive@example.test','member').run();
    const {name}=await (await access()).json();
    assert.equal((await access({action:'archive'})).status,200);
    assert.equal((await access({action:'purge',confirmName:name})).status,200);
    for (const table of ['workspace','studio_access','studio_settings']) {
      const {count}=await db.prepare(`SELECT count(*) AS count FROM ${table}`).first();
      assert.equal(count,0,table);
    }
  }],
];

for (const [name,run] of scenarios) test(name,async t=>run(await setup(t)));
