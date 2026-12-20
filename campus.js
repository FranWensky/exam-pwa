"use strict";

let campus, baseCourses, publicationData={version:0,changes:[],news:[]}, studyClock=0, stopSession, pendingRoom="";
const hubValue=(key,fallback)=>campus?.data.find(row=>row.name===key)?.value ?? fallback;
const hubRev=key=>campus?.data.find(row=>row.name===key)?.rev||0;
const campusCall=async(path,data,method=data?"POST":"GET")=>{
 const token=accountSession?.token;
 if(!token) throw Error("Сначала войдите в аккаунт.");
 const response=await requestAccount(path,{token,data,method});
 if(token!==accountSession?.token) throw Error("Аккаунт изменился.");
 return response;
};
let hubVersion=0;
async function loadCampus(){
 if(!accountSession) return;
 const version=++hubVersion;
 const result=await campusCall("/hub");
 if(version===hubVersion){campus=result;document.documentElement.classList.toggle("camp-still",!petPrefs().motion);document.documentElement.classList.toggle("camp-happy",campus.xp>0);restorePreferences();}
}
async function saveHub(name,value,rev=hubRev(name),stage){
 const saved=await campusCall("/hub",{name,value,rev,stage},"PUT");
 hubVersion++;
 if(campus) campus.data=[...campus.data.filter(r=>r.name!==name),{name,value,rev:saved.rev}];
 else await loadCampus();
 return saved.rev;
}
let preferencesTimer;
function syncPreferences(){
 if(!accountSession) return;
 clearTimeout(preferencesTimer);
 const token=accountSession.token;
 const {size,spaced,noSnow}=readerPrefs;
 const prefs={size,spaced,noSnow,theme:document.documentElement.dataset.theme};
 preferencesTimer=setTimeout(async()=>{
   try{
     if(!campus) await loadCampus();
     if(token!==accountSession?.token) return;
     await saveHub("preferences",prefs);
   }catch(e){flash(e.message,true);}finally{preferencesTimer=null;}
 },300);
}
function restorePreferences(){
 const p=hubValue("preferences");
 if(!p || preferencesTimer) return;
 readerPrefs.size=p.size;readerPrefs.noSnow=p.noSnow;readerPrefs.spaced=p.spaced;
 applyReader();setTheme(p.theme);
}
function clearCampus(){
 clearTimeout(preferencesTimer);preferencesTimer=null;
 document.documentElement.classList.remove("camp-still","camp-happy");
 campus=null;
 hubVersion++;
 studyClock=0;
 stopSession?.();
}
async function installCatalog(base){
 baseCourses=base;
 const {withEditions}=await import("./catalog.js");
 const apply=data=>{
   const merged=withEditions(base,data.changes);
   subjects=merged;
   publicationData=data;
   topicIndex.clear();
   for(const subject of subjects) for(const topic of subject.topics) topicIndex.set(topic.id,{subject,topic});
   tutorGuide=null;
 };
 try {apply(readLocal("sessia.materials",publicationData));} catch {apply(publicationData);}
 const sync=async()=>{
   const data=await requestAccount("/materials");
   if(data.version<publicationData.version) return;
   if(data.version!==publicationData.version || data.news[0]?.id!==publicationData.news[0]?.id){
     apply(data);
     storeLocal("sessia.materials",data);
     return true;
   }
 };
 refreshCatalog=sync;
 await Promise.race([sync().then(changed=>{
   if(changed && app.dataset.page==="home") render(true);
 }).catch(()=>{}),new Promise(resolve=>setTimeout(resolve,1100))]);
}
let refreshCatalog;
function countStudy(){
 const now=Date.now();
 if(studyClock && accountSession){
   const seconds=Math.min(60,Math.floor((now-studyClock)/1000));
   if(seconds>0) campusCall("/hub",{action:"time",seconds},"PUT").catch(()=>{});
 }
 studyClock=0;
}
function resetClock(){
 if(accountSession && !document.hidden && (["theory","exam","train"].includes(app.dataset.page) || app.dataset.page==="oral" && app.querySelector("textarea") || app.dataset.page==="listen" && (window.speechSynthesis?.speaking || app.querySelector(".narration-controls [data-playing=true]")) || app.dataset.page==="duel" && app.querySelector(".camp-choice"))) studyClock=Date.now();
}
setInterval(()=>{countStudy();resetClock();},30000);
document.addEventListener("visibilitychange",()=>{
 countStudy();resetClock();
 if(!document.hidden && refreshCatalog){
   refreshCatalog().then(changed=>{if(changed && ["home","subject","news"].includes(app.dataset.page)) render(true);}).catch(()=>{});
   if(["campus","insights","awards","notebook","home"].includes(app.dataset.page) && accountSession)
    loadCampus().then(()=>{if(["campus","insights","awards","notebook","home"].includes(app.dataset.page)) refreshCampusPage();}).catch(()=>{});
 }
});
const box=(cls,...children)=>{const node=element("div",cls);node.append(...children);return node;};
const bar=(...kids)=>box("camp-row",...kids);
const column=(...kids)=>box("camp-stack",...kids);
const sheet=(...kids)=>box("camp-sheet panel",...kids);
const smallCopy=t=>element("p","camp-copy",t);
const subhead=t=>element("h2","camp-head",t);
const tagLine=t=>element("span","camp-tag",t);
const field=(name,input)=>{const label=element("label","camp-field",name);label.append(input);return label;};
function entry(value="",max=120,type="text"){
 const el=element(type==="area"?"textarea":"input");
 if(type!=="area") el.type=type;
 el.value=value;
 if(type==="checkbox") el.checked=!!value;
 el.maxLength=max;
 return el;
}
function optionsList(list,value){
 const select=element("select");
 for(const [key,text] of list) select.add(new Option(text,key));
 if(value!==undefined) select.value=String(value);
 return select;
}
const courses=(all=true)=>optionsList([...(all?[["","Все предметы"]]:[]),...subjects.map(s=>[s.id,shortName(s)])]);
const prettyDate=(stamp,time=false)=>new Date(stamp).toLocaleString("ru-RU",{day:"numeric",month:"short",...(time?{hour:"2-digit",minute:"2-digit"}:{})});
function flash(text,error=false){
 document.querySelector(".camp-flash")?.remove();
 const node=element("div","camp-flash"+(error?" is-error":""),text);
 node.setAttribute("role","status");document.body.append(node);
 setTimeout(()=>node.remove(),4400);
}
function job(label,fn,cls="primary"){
 const btn=button(label,cls,async()=>{
  btn.disabled=true;btn.setAttribute("aria-busy","true");
  try {await fn(btn);} catch(e){flash(e.message,true);}
  finally{btn.disabled=false;btn.removeAttribute("aria-busy");}
 });
 return btn;
}
function topicLink(id,caption){
 const e=topicIndex.get(id);
 return link(caption||e?.topic.title||"Билет","camp-link","/theory/"+id);
}
function meterLine(value,max=100){
 const meter=element("progress","camp-meter");meter.max=max||1;meter.value=value;
 meter.setAttribute("aria-label",Math.round(value/(max||1)*100)+"%");return meter;
}
const toolsMap={
 campus:["Мой день","Все инструменты","day"],
 plan:["План","Календарь до экзамена","M3 5h18v16H3zM7 3v4m10-4v4M3 10h18M8 15l3 3 5-5"],
 oral:["Экзамен","Устный или письменный","M2 9l10-5 10 5-10 5zM6 12v5q6 5 12 0v-5m4-3v8"],
 duel:["Дуэль","5 раундов с другом","M3 3l5 1 11 12-3 3L4 8zM14 20l6-6m-2 4 3 3M14 7l2-3 5-1-1 5-3 3M9 15l-4 4m-2-5 7 7M3 21l3-3"],
 listen:["Аудио","Билеты и плейлисты","M3 16v-4a9 9 0 0 1 18 0v4M3 13h5v8H5q-2 0-2-2zM21 13h-5v8h3q2 0 2-2z"],
 notebook:["Конспекты","Заметки и выделения","book"],
 insights:["Статистика","Время и готовность","M4 20v-6h3v6zM11 20V4h3v16zM18 20V9h3v11z"],
 awards:["Награды","Уровни и рейтинг","M7 3h10v6q0 6-5 6T7 9zM7 5H3q0 6 5 6M17 5h4q0 6-5 6M12 15v6m-5 0h10"],
 pet:["Фкадик","Образы и реакции","M4 6h16v13H4zM12 3v3M8 10v1m8-1v1m-6 3q2 2 4 0M2 11v3m20-3v3"],
 news:["Объявления","Новости от редакции","M4 17h16l-2-4V9a6 6 0 0 0-12 0v4zM10 21h4"],
 studio:["Редакция","Материалы и исправления","M4 16 17 3l4 4-13 13-5 1zM14 6l4 4"]
};
function launch(keys,compact=false){
 const nav=box(compact?"camp-quick":"camp-grid");
 for(const key of keys){
  const [title,subtitle,path]=toolsMap[key],a=link("","camp-tile","/"+key);
  const badge=path.startsWith("M")?markup('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>',"glyph","span"):icon(path);
  const name=element("strong","",title);
  if(["campus","news"].includes(key) && publicationData.news[0]?.id>hubValue("seen",0)) name.append(element("span","camp-dot"," •"));
  a.append(badge,compact?name:column(name,smallCopy(subtitle)));
  if(compact && key==="campus") a.append(element("span","short-date",new Date().toLocaleDateString("ru-RU",{day:"numeric",month:"short"}).replace(".","")));
  nav.append(a);
 }
 return nav;
}
function homeTools(){
 const area=column(launch(["campus","plan","oral","duel","listen"],true));
 if(publicationData.news[0]?.id>hubValue("seen",0)) area.append(link("Новое объявление · "+publicationData.news[0].text.slice(0,68),"camp-bulletin","/news"));
 return area;
}
const dayPlus=(date,n)=>new Date(Date.parse(date)+86400000*n).toISOString().slice(0,10);
function studyStreak(){
 const days=new Set(campus.days.map(d=>d.day));
 let diff=days.has(campus.today)?0:1,n=0;
 while(days.has(dayPlus(campus.today,-diff-n))) n++;
 return n;
}
function levelPanel(){
 const {xp}=campus;
 return box("camp-banner",column(tagLine("Уровень "+(1+Math.floor(xp/100))+"  ·  "+xp+" XP"),subhead("Серия · "+plural(studyStreak(),["день","дня","дней"])),meterLine(xp%100),smallCopy("Ещё "+(100-xp%100)+" XP до следующего уровня")),linkPet());
}
function linkPet(){
 const a=link("","camp-pet","/pet");a.append(mascotArt(currentOutfit().id));a.setAttribute("aria-label","К Фкадику");return a;
}
function campusHome(root){
 if(campus){
  root.append(levelPanel());
  const exam=campus.exams.find(e=>e.stage<2);
  if(exam) root.append(link("Продолжить экзамен · "+topicIndex.get(exam.topic)?.topic.title,"camp-link","/oral/"+exam.id));
  for(const s of subjects){
   const p=hubValue("plan:"+s.id);
   if(p) root.append(link(shortName(s)+" · "+schedule(s,p).caption,"camp-link","/plan/"+s.id));
  }
 }
 root.append(launch(["plan","oral","duel","listen","notebook","insights","awards","pet","news",...(adminVerified?["studio"]:[])]));
 if(!campus) root.prepend(sheet(smallCopy("Войдите, чтобы сохранить планы, конспекты и результаты на всех устройствах."),link("Войти или зарегистрироваться","primary","/profile")));
}
function refreshCampusPage(){
 if(app.dataset.page==="home") refreshLibraryUI();else render(true);
}
function campusRoute(view,id){
 if(!Object.hasOwn(toolsMap,view)) return false;
 const main=view==="campus";
 heading(toolsMap[view][0],main?"/":"/campus",main?"Предметы":"Мой день",main?"Подготовка, тренировки и прогресс":toolsMap[view][1]);
 const root=box("camp-area camp-stack",smallCopy("Загрузка…"));app.append(root);
 const logged=!!accountSession;
 if(!logged && !["campus","news","listen"].includes(view)){
   if(view==="duel" && /^[a-f0-9]{24}$/.test(id)) pendingRoom=id;
   root.replaceChildren(sheet(subhead("Войдите в аккаунт"),smallCopy("Результаты и настройки будут доступны на всех устройствах."),link("Войти или зарегистрироваться","primary","/profile")));
   return true;
 }
 (async()=>{
   if(logged) await loadCampus();
   if(!root.isConnected) return;
   root.replaceChildren();
   await ({campus:campusHome,plan:planner,oral:oralPage,duel:duelPage,listen:audioPage,notebook:noteIndex,insights:insightsPage,awards:awardsPage,pet:petPage,studio:studioPage,news:newsPage})[view](root,id);
 })().catch(e=>{if(root.isConnected) root.replaceChildren(sheet(smallCopy(e.message),button("Повторить","secondary",()=>render(true))));});
 return true;
}

function latestMarks(){
 const scores=new Map();
 for(const exam of campus.bests) scores.set(exam.topic,exam.score);
 return scores;
}
function schedule(s,p){
 const learned=learnedTickets(),scores=latestMarks(),saved=new Set(savedIds("saved"));
 const priority=t=>scores.has(t.id)&&scores.get(t.id)<6?scores.get(t.id):saved.has(t.id)?6:7;
 const todo=s.topics.filter(t=>!learned.has(t.id)).sort((a,b)=>priority(a)-priority(b));
 const days=Math.max(1,Math.round((Date.parse(p.date)-Date.parse(campus.today))/86400000));
 const done=s.topics.filter(t=>learned.has(t.id)&&campus.completed.includes(t.id)).length;
 const take=Math.max(0,Math.ceil((todo.length+done)/days)-done);
 return {todo,days,take,caption:take?plural(take,["билет","билета","билетов"])+" на сегодня · "+p.minutes+" мин":todo.length?"На сегодня всё!":"Все билеты пройдены"};
}
function planner(root,id){
 const select=courses(false),detail=column();
 select.value=subjects.find(s=>s.id===id)?.id||subjects.find(s=>hubValue("plan:"+s.id))?.id||subjects[0].id;
 root.append(field("Предмет",select),detail);
 select.onchange=draw;
 function draw(){
  const s=subjects.find(s=>s.id===select.value),key="plan:"+s.id,p=hubValue(key);
  const date=entry(p?.date||dayPlus(campus.today,7),10,"date"),minutes=entry(p?.minutes||45,3,"number");
  date.min=campus.today;date.max=dayPlus(campus.today,1095);minutes.min=5;minutes.max=720;
  const form=sheet(box("camp-pair",field("Дата экзамена",date),field("Минут в день",minutes)),bar(job(p?"Обновить план":"Составить план",async()=>{
    if(!date.value || !date.reportValidity() || !minutes.value || !minutes.reportValidity()) throw Error("Проверьте дату и время.");
    await saveHub(key,{date:date.value,minutes:+minutes.value});draw();
  })));
  detail.replaceChildren(form);
  if(!p) {detail.append(smallCopy("Свободное время задаётся для каждого предмета отдельно. Сложные билеты и закладки попадут в начало плана."));return;}
  form.lastChild.append(job("Убрать",async()=>{await saveHub(key,null);draw();},"text-button"));
  const {todo,days,take,caption}=schedule(s,p);
  detail.append(sheet(tagLine("Осталось "+todo.length+" из "+s.topics.length),subhead(caption),meterLine(s.topics.length-todo.length,s.topics.length),
    smallCopy(!take?"Можно проверить себя на пробном экзамене.":p.date<campus.today?"Дата экзамена прошла. Обновите план.":take>p.minutes/5?"Темп высокий. Чтобы выделить по 5 минут на билет, нужно "+take*5+" мин в день.":"Сегодня около "+Math.floor(p.minutes/take)+" мин на билет. График обновляется по мере подготовки.")));
  let start=0;
  for(let n=0;start<todo.length;n++){
   const count=n===0?take:Math.ceil((todo.length-start)/(days-n)),group=todo.slice(start,start+count);
   if(!count) continue;
   const item=element("details","camp-fold");item.open=n===0;
   item.append(element("summary","",(n?prettyDate(dayPlus(campus.today,n)):"Сегодня")+" · "+plural(count,["билет","билета","билетов"])));
   group.forEach(t=>item.append(topicLink(t.id)));
   detail.append(item);start+=count;
  }
  detail.append(link("На пробный экзамен","secondary","/oral/"+s.id));
 }
 draw();
}
function insightsPage(root){
 const secs=new Map(campus.days.map(x=>[x.day,x.seconds]));
 const total=campus.days.reduce((n,x)=>n+x.seconds,0);
 const calendar=box("camp-calendar"),chart=box("camp-bars");
 const last=Array.from({length:28},(_,i)=>dayPlus(campus.today,i-27));
 const max=Math.max(60,...last.slice(-7).map(day=>secs.get(day)||0));
 for(const day of last){
  const n=secs.get(day)||0;
  const cell=element("span","",new Date(day).getUTCDate());
  cell.dataset.grade=n>=1800?3:n>=600?2:n?1:0;
  cell.title=prettyDate(day)+" · "+Math.ceil(n/60)+" мин";calendar.append(cell);
  if(day>=last[21]){
   const b=element("i");b.style.height=Math.max(3,78*n/max)+"px";
   chart.append(column(element("small","",Math.ceil(n/60)),b,element("small","",new Date(day).toLocaleDateString("ru-RU",{weekday:"short"}))));
  }
 }
 root.append(box("camp-pair",sheet(tagLine("За 7 дней · минуты"),chart),sheet(tagLine("28 дней · серия "+studyStreak()),calendar)),
 smallCopy("Время на открытом экране учёбы за период до года · "+Math.floor(total/3600)+" ч "+Math.floor(total%3600/60)+" мин. Чем насыщеннее цвет, тем дольше занятие."));
 const scores=latestMarks();
 root.append(subhead("Готовность к экзамену"),smallCopy("Без экзаменов учитываем долю выученных билетов. После первых ответов 30% оценки даёт средний балл по проверенным темам."));
 const grid=box("camp-pair");
 for(const s of subjects){
   const {count,total}=studyStats(s.topics),marks=s.topics.map(t=>scores.get(t.id)).filter(Boolean);
   const mean=marks.length?marks.reduce((a,b)=>a+b)/marks.length:0;
   const percent=Math.round(count/(total||1)*(mean?70:100)+mean*3);
   grid.append(sheet(tagLine(shortName(s)),subhead(percent+"%"),meterLine(percent),smallCopy(count+" из "+total+" выучено"+(mean?" · балл "+mean.toFixed(1):"")),link("К плану","text-button","/plan/"+s.id)));
 }
 root.append(grid,subhead("Стоит повторить"));
 const weak=[...scores].filter(([,n])=>n<6).sort((a,b)=>a[1]-b[1]);
 for(const [id,n] of weak) root.append(topicLink(id,n+"/10 · "+topicIndex.get(id)?.topic.title));
 if(!weak.length) root.append(smallCopy("Здесь появятся темы с последней оценкой ниже 6 баллов."));
 root.append(link("Проверить знания","secondary","/oral"));
}
async function awardsPage(root){
 const rank=hubValue("ranking",{enabled:false,group:""}),group=entry(rank.group,30);
 const names=sheet(subhead("Рейтинг группы"),smallCopy("После включения участники с таким же кодом увидят ваше имя и опыт. Код можно передать одногруппникам."),field("Код группы",group));
 const prefs=bar(job(rank.enabled?"Сменить группу":"Участвовать",async()=>{
  const code=group.value.trim().toLowerCase();
  if(!/^[a-zа-яё0-9_-]{2,30}$/iu.test(code)) throw Error("Код должен содержать от 2 до 30 букв, цифр, дефисов или подчёркиваний.");
  await saveHub("ranking",{enabled:true,group:code});render(true);
 }));
 if(rank.enabled) prefs.append(job("Выйти из рейтинга",async()=>{await saveHub("ranking",null);render(true);},"text-button"));
 names.append(prefs);
 const achievements=box("camp-pair");
 for(const [label,hint,ok] of [
  ["Первый шаг","Выучить билет",learnedCount()>0],
  ["На волне","Заниматься 3 дня подряд",campus.days.some(x=>[1,2].every(n=>campus.days.some(y=>y.day===dayPlus(x.day,-n))))],
  ["Высший балл","Получить 10 за экзамен",campus.bests.some(x=>x.best===10)],
  ["Дуэлянт","Угадать 10 разных тем",campus.hits>=10],
  ["Коллекционер","Собрать 4 аксессуара",campus.owned.length>=4],
  ["Знаток","Выучить 100 билетов",learnedCount()>=100]
 ]) achievements.append(box("camp-badge"+(ok?" earned":""),icon(ok?"check":"bookmark"),column(element("strong","",label),smallCopy(hint))));
 root.append(levelPanel(),smallCopy("За первый разбор билета +10 XP, за верный ответ в дуэли +5 XP на тему. На экзамене учитываем лучший балл за билет × 2."),subhead("Достижения"),achievements,link("Магазин Фкадика · "+campus.balance+" XP","secondary","/pet"),names);
 if(rank.enabled){
   const {list}=await campusCall("/ranking");
   list.forEach((p,i)=>names.append(box("camp-rank"+(p.me?" earned":""),element("strong","",(i+1)+". "+p.name+(p.me?" · вы":"")),tagLine(p.xp+" XP"))));
 }
}
const extras={pilot:"Авиатор",star:"Звезда",phones:"Диджей",winter:"Север"};
const petPrefs=()=>hubValue("pet",{visible:!readerPrefs.hideMascot,motion:true,taps:0});
function petMood(){
 const date=new Date(),winter=date.getMonth()===11&&date.getDate()>=20||date.getMonth()===0&&date.getDate()<=10;
 return winter?"winter":date.getMonth()===0&&date.getDate()===25?"star":"";
}
function petPage(root){
 const pet={...petPrefs()},caption=smallCopy("Нажми на меня. Я кое-что прячу."),art=button("","camp-pet",()=>{
   pet.taps=Math.min(9999,pet.taps+1);
   caption.textContent=pet.taps%7===0?"Секрет ФКП №7. Даже у минуса есть плюс, если посмотреть на него сбоку.":pet.taps%5===0?"01000110. Моя любимая буква!":mascotLine();
   const face=art.querySelector(".pet-face");
   face.setAttribute("d",[
    "M33 40h7v10h-7zM72 40h7v10h-7zM43 50h5v5h-5zM48 55h16v5H48zM64 50h5v5h-5z",
    "M29 47l8-10 8 10-4 3-4-6-4 6zm38 0 8-10 8 10-4 3-4-6-4 6zM46 51h20Q56 70 46 51",
    "M29 42h15v5H29zM72 39h7v11h-7zM45 51q9 9 21-1v6q-10 9-21 0z",
    "M34 38h7v11h-7zM71 38h7v11h-7zM50 54a6 6 0 1 1 12 0 6 6 0 1 1-12 0"
   ][pet.taps%4]);
   art.classList.toggle("camp-wink",pet.taps%2===1);
   persist();
 });
 art.setAttribute("aria-label","Погладить Фкадика");art.append(mascotArt(currentOutfit().id));
 let timer;
 const persist=()=>{
   document.documentElement.classList.toggle("camp-still",!pet.motion);
   clearTimeout(timer);timer=setTimeout(()=>{if(accountSession?.token===token) saveHub("pet",{...pet}).catch(e=>flash(e.message,true));},280);
 };
 const token=accountSession.token;
 const toggle=(label,key)=>{
   const check=entry(pet[key],1,"checkbox");check.onchange=()=>{pet[key]=check.checked;persist();};
   const row=element("label","camp-row");row.append(check,label);return row;
 };
 root.append(box("camp-banner",column(tagLine(petMood()?"Праздничный образ":"Фкадик · "+pet.taps),subhead(studyStreak()>2?"Вот это серия!":learnedCount()?"Ещё один билет?":"Знакомимся?"),caption),art),
 sheet(toggle("Показывать на главной","visible"),toggle("Анимации","motion"),button("Спросить Фкадика","secondary",()=>openTutor())),
 subhead("Гардероб · "+campus.balance+" XP"),smallCopy("Покупки расходуют доступные очки. Уровень и место в рейтинге сохраняются."));
 const grid=box("camp-pair");
 const wear=async id=>{await saveHub("outfit",id);render(true);};
 for(const [id,title] of Object.entries(extras)){
   const owned=campus.owned.includes(id),active=owned && currentOutfit().id===id,price=campus.prices[id];
   const pick=job(active?"На мне":owned?"Надеть":"Купить · "+price+" XP",async()=>{
    if(!owned) await campusCall("/hub",{action:"buy",item:id},"PUT");
    await wear(id);
   },owned?"secondary":"primary");
   pick.disabled=active||(!owned&&campus.balance<price);
   grid.append(box("camp-look panel",mascotArt(id),element("strong","",title),pick));
 }
 root.append(grid,job("Выбирать образ автоматически",()=>wear("auto"),"secondary"),link("Базовые образы в профиле","text-button","/profile"));
}
