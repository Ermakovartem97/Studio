import { month, upcoming } from '../core/ui.js';
import { defaults } from '../modules/finance.js';

function demo() {
  const projects = [
    {id:'pixel',name:'PixelKit AI',stage:'live',owner:'Участник 1',description:'AI-инструменты для подготовки графики и контента.',next:'Проверить конверсию нового онбординга.',due:upcoming(4)},
    {id:'forma',name:'Forma',stage:'development',owner:'Участник 2',description:'Конструктор брифов для небольших команд.',next:'Собрать прототип формы.',due:upcoming(8)},
    {id:'brief',name:'Briefbox',stage:'development',owner:'Участник 1',description:'Кабинет для сбора материалов от клиентов.',next:'Провести два интервью.',due:upcoming(11)},
  ];
  const tasks = [
    ['s1','pixel','Проверить воронку оплат','doing','Участник 1',2],
    ['s2','forma','Собрать первый экран формы','doing','Участник 2',3],
    ['s3','pixel','Сверить расходы OpenRouter','todo','Участник 2',4],
    ['s4','brief','Подготовить вопросы для интервью','todo','Участник 1',6],
    ['s5','pixel','Проверить события Метрики','done','Участник 2',0],
  ].map(([id,project,title,stage,owner,days]) => ({id,project,title,stage,owner,due:upcoming(days),description:''}));
  Object.assign(tasks[0],{type:'bug',priority:'high',tags:['Оплата']});
  Object.assign(tasks[1],{type:'feature',tags:['Интерфейс']});
  Object.assign(tasks[2],{tags:['Инфраструктура']});
  Object.assign(tasks[3],{priority:'low',tags:['Исследование']});
  Object.assign(tasks[4],{tags:['Аналитика']});
  const ideas = [
    {id:'idea1',title:'Генератор карточек товаров',audience:'Небольшие магазины',description:'Сбор карточек из одного исходника сократит время подготовки товаров к публикации.',test:'Показать макет трём продавцам и засечь, сколько времени займёт сбор одной карточки.',criterion:'Двое из трёх соберут карточку за пять минут и захотят попробовать продукт на своих товарах.',stage:'testing'},
    {id:'idea2',title:'Мониторинг форм на сайтах',audience:'Веб-студии',description:'Сообщать, если сайт перестал принимать заявки.',test:'Проверить спрос у знакомых студий.',stage:'new'},
  ];
  const services = [
    ['vercel','Vercel','front','','Хостинг интерфейса'],
    ['railway','Railway','back','vercel','API и база данных'],
    ['router','OpenRouter','ai','railway','Запросы к моделям'],
    ['kassa','ЮKassa','payment','vercel','Оплаты и возвраты'],
    ['metrics','Яндекс Метрика','analytics','vercel','Посещаемость и конверсия'],
  ].map(([id,name,role,parent,note]) => ({id,project:'pixel',name,role,parent,note,url:''}));
  const transactions = [43000,54000,63000,75700,85100,100000].flatMap((gross,i) => {
    const date = month(i-5) + '-01';
    return [
      ['revenue','kassa',gross],['fee','kassa',Math.round(gross*.035)],['expense','router',Math.round(gross*.12)],['expense','railway',19000],['expense','vercel',11000],['payout','kassa',Math.round(gross*.965)],
    ].map(([type,service,amount],n) => ({id:'tx'+i+n,project:'pixel',date,type,amount,service,note:''}));
  });
  return {projects,tasks,ideas,transactions,services,models:{pixel:structuredClone(defaults)},demo:true};
}

export { demo };
