"use strict";
const todayKey=()=>new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
function studyValue(key,otherwise){
 return accountSession?hubValue(key,otherwise):readLocal(listKey(key),otherwise);
}
async function studyWrite(key,value){
 if(accountSession){
  if(!campus)await loadCampus();
  return saveHub(key,value);
 }
 if(!storeLocal(listKey(key),value))throw Error("Не удалось сохранить изменения. Проверьте свободное место.");
}
const folded=()=>new Set(studyValue("hidden",[]));
const examPlan=id=>studyValue("plan:"+id);
const reviewData=id=>studyValue("review:"+id,{});
function examDates(){
 const hidden=folded();
 return subjects.filter(s=>!hidden.has(s.id)&&examPlan(s.id)?.date>=todayKey()).sort((a,b)=>examPlan(a.id).date.localeCompare(examPlan(b.id).date));
}
function remaining(date){
 const days=Math.round((Date.parse(date)-Date.parse(todayKey()))/86400000);
 return days===0?"Сегодня":days===1?"Завтра":plural(days,["день","дня","дней"]);
}
function dialogSignal(d){const abort=new AbortController();d.addEventListener("close",()=>abort.abort(),{once:true});return abort.signal;}
function pop(title){
 const d=element("dialog","glass-sheet");
 const close=button("×","icon-button",()=>d.close());close.setAttribute("aria-label","Закрыть");
 const wrap=column();
 d.append(box("pop-title",subhead(title),close),wrap);
 d.addEventListener("close",()=>d.remove(),{once:true});
 window.addEventListener("hashchange",()=>d.close(),{once:true,signal:dialogSignal(d)});
 d.onclick=e=>{if(e.target===d&&e.clientX!==0){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();}};
 document.body.append(d);d.showModal();
 return {d,wrap};
}
function manageSubjects(){
 const {d,wrap}=pop("Предметы и экзамены");
 const fields=[],pending=new Map(),failed=new Map();
 function persist(key,save,status){
  status.classList.remove("save-error");
  status.textContent="Сохранение…";
  failed.delete(key);
  const task=(pending.get(key)||Promise.resolve()).then(save).then(()=>{
   if(pending.get(key)!==task)return;
   status.textContent="Сохранено";
   if(["home","campus"].includes(app.dataset.page))render(true);
  }).catch(e=>{
   if(pending.get(key)!==task)return;
   status.classList.add("save-error");
   status.textContent=e.message;
   failed.set(key,()=>persist(key,save,status));
  }).finally(()=>{if(pending.get(key)===task)pending.delete(key);});
  pending.set(key,task);
 }
 wrap.append(smallCopy("Убери с главной сданные предметы. Все билеты и отметки останутся в профиле."));
 for(const s of subjects){
  const key="plan:"+s.id,plan=examPlan(s.id);
  const status=smallCopy("");
  status.setAttribute("role","status");
  const date=studyDate("Экзамен · "+shortName(s),plan?.date||"",{optional:true,onCommit:value=>{
   persist(key,()=>studyWrite(key,value?{date:value,minutes:examPlan(s.id)?.minutes||plan?.minutes||45}:null),status);
  }});
  fields.push(date);
  const visibility=element("input");visibility.type="checkbox";visibility.checked=!folded().has(s.id);
  const label=element("label","option-toggle");label.append(visibility,shortName(s));
  visibility.onchange=async()=>{
   visibility.disabled=true;
   const ids=folded();
   if(visibility.checked)ids.delete(s.id);else ids.add(s.id);
   try{await studyWrite("hidden",[...ids]);if(["home","campus"].includes(app.dataset.page))render(true);}
   catch(e){visibility.checked=!visibility.checked;flash(e.message,true);}
   finally{visibility.disabled=false;}
  };
  wrap.append(box("subject-edit",label,date.root,status));
 }
 wrap.append(job("Готово",async()=>{
  for(const field of fields)if(!field.commit()){field.focus();return;}
  for(const retry of [...failed.values()])retry();
  while(pending.size)await Promise.all([...pending.values()]);
  if(!failed.size)d.close();
 }));
}
function countdown(){
 const list=examDates();
 const btn=button("","next-exam",manageSubjects);
 btn.append(icon("day"));
 if(list.length){
  const date=examPlan(list[0].id).date;
  btn.append(column(element("span","",shortName(list[0])+" · "+prettyDate(date)),element("strong","",remaining(date))));
 }else btn.append(element("strong","","Добавить экзамен"));
 btn.title="Экзамены и видимость предметов";
 return btn;
}
function campusWelcome(){
 const name=accountSession?.profile.name?.split(" ")[0];
 const prev=topicIndex.get(savedIds("recent").find(id=>!folded().has(topicIndex.get(id)?.subject.id)));
 const day=new Date().toLocaleDateString("ru-RU",{weekday:"long",day:"numeric",month:"long"});
 const title=element("h1","",name&&name.length<=13?"Привет, "+name+"!":"Подготовка к сессии");
 const ask=button("Чат с Фкадиком","secondary",()=>openTutor());ask.prepend(icon("chat"));
 const cta=prev?link("Продолжить","primary","/theory/"+prev.topic.id):link("Мой день","primary","/campus");
 cta.append(icon("next"));
 const copy=box("hero-copy",element("span","day-caption",day),title,countdown(),bar(cta,ask));
 const model=box("camp-model",buildingFive());
 return box("campus-welcome",copy,model);
}
function commandSearch(){
 const {d,wrap}=pop("Поиск по билетам");
 const {field:inputBox,input}=librarySearch("Предмет, номер или тема");
 const list=box("tickets");wrap.append(inputBox,list);
 const draw=()=>{
   const q=input.value.trim(),items=q?[...topicIndex.values()].filter(e=>matches(e,q)):savedIds("recent").map(id=>topicIndex.get(id));
   list.replaceChildren(...items.map(e=>ticketRow(e,true)));
   if(!items.length)list.append(smallCopy(q?"Ничего не найдено":"Введи тему или номер билета"));
 };
 list.addEventListener("click",e=>{if(e.target.closest("a"))d.close()});
 input.oninput=draw;input.onkeydown=e=>{if(e.key==="Enter")list.querySelector("a")?.click();};
 draw();input.focus();
}
function homeGrid(){
 const grid=box("courses"),hidden=folded();
 const items=subjects.filter(s=>!hidden.has(s.id));
 const section=box("subject-heading",element("h2","","Мои предметы"),bar(button("Настроить","text-button",manageSubjects),viewTools(grid)));
 for(const s of items){
  const tile=course(s),date=examPlan(s.id)?.date;
  if(date>=todayKey())tile.querySelector(".course-info").append(element("span","tile-date",prettyDate(date)));
  grid.append(tile);
 }
 const content=box("home-grid",campusWelcome(),section,grid);
 if(!items.length)content.append(button("Вернуть предметы","secondary",manageSubjects));
 const recent=savedIds("recent").filter(id=>!hidden.has(topicIndex.get(id).subject.id)).slice(0,3);
 if(recent.length)content.append(box("section-bar",element("h2","section-heading","Недавно открытые"),link("История","text-button","/history")),box("tickets",...recent.map(id=>ticketRow(topicIndex.get(id),true))));
 content.append(progressOverview(),drawPanel());
 if(publicationData.news[0]?.id>seenNews())content.prepend(link(publicationData.news[0].text.slice(0,80),"camp-bulletin","/news"));
 app.append(content);
}
function sprintQueue(rescue=false){
 const hidden=folded(),known=learnedTickets(),now=Date.now();
 const items=[...topicIndex.values()].filter(({subject:s,topic:t})=>!hidden.has(s.id)&&t.blocks.length&&!t.answerStatus&&(!known.has(t.id)||!!reviewData(t.id).grade));
 const dates=s=>examPlan(s.id)?.date>=todayKey()?examPlan(s.id).date:"9999-12-31";
 const opened=reviewIds();
 const priority=t=>({red:3,yellow:2})[reviewData(t.id).grade]||+opened.has(t.id);
 const sorted=items.filter(({topic:t})=>rescue?reviewData(t.id).grade==="red":!(reviewData(t.id).due>now))
 .sort((a,b)=>dates(a.subject).localeCompare(dates(b.subject))||priority(b.topic)-priority(a.topic));
 if(rescue)return sorted.filter(x=>dates(x.subject)===dates(sorted[0].subject)).map(x=>x.topic.id);
 return sorted.slice(0,12).map(x=>x.topic.id);
}
function focusDay(root){
 const ids=sprintQueue(),weak=sprintQueue(true);
 const duration=optionsList([[2,"2 мин"],[3,"3 мин"]],3);
 duration.setAttribute("aria-label","Время на билет");
 const launchSprint=button("Начать спринт · "+plural(ids.length,["билет","билета","билетов"]),"primary",()=>startExam(ids,+duration.value));
 launchSprint.disabled=!ids.length;
 const next=sheet(countdown(),bar(launchSprint,duration));
 if(!ids.length)next.append(smallCopy("На сейчас всё. Отложенные билеты вернутся в очередь в назначенное время."));
 const help=button("Спасение перед экзаменом · "+weak.length,"secondary",()=>startExam(weak,+duration.value));
 help.disabled=!weak.length;
 next.append(help,smallCopy(weak.length?"Не помню · "+[...new Set(weak.map(id=>shortName(topicIndex.get(id).subject)))].join(", "):"Сюда попадут билеты с отметкой «Не помню» к ближайшему экзамену."));
 const later=[...topicIndex.keys()].filter(id=>reviewData(id).due>Date.now()&&!folded().has(topicIndex.get(id).subject.id));
 if(later.length){
  const details=element("details","camp-fold");
  details.append(element("summary","","Отложено · "+later.length));
  for(const id of later)details.append(topicLink(id,new Date(reviewData(id).due).toLocaleString("ru-RU")+" · "+topicIndex.get(id).topic.title));
  next.append(details);
 }
 const calendar=sheet(subhead("Экзамены"));
 for(const s of examDates())calendar.append(link(shortName(s)+" · "+prettyDate(examPlan(s.id).date)+" · "+remaining(examPlan(s.id).date),"camp-link","/subject/"+s.id));
 calendar.append(button("Настроить даты","text-button",manageSubjects));
 if(campus?.exams.some(e=>e.stage<2))calendar.append(link("Продолжить устный экзамен","secondary","/oral/"+campus.exams.find(e=>e.stage<2).id));
 root.append(box("agenda-grid",next,calendar),subhead("Подготовка"),launch(["plan","oral","duel","listen"]),subhead("Материалы и результаты"),launch(["notebook","insights","awards","pet","news",...(adminVerified?["studio"]:[])]));
 if(campus)root.append(levelPanel());
}
function ratingSet(onRate){
 const actions=box("focus-grades");
 for(const [i,[grade,name,art]] of [["green","Знаю","check"],["yellow","Сомневаюсь","maybe"],["red","Не помню","again"]].entries()){
  const b=button(name,"rating "+grade,()=>onRate(grade));b.dataset.grade=grade;b.setAttribute("aria-keyshortcuts",String(i+1));
  b.prepend(icon(art));b.append(element("kbd","",String(i+1)));actions.append(b);
 }
 return actions;
}
async function gradeTicket(id,grade,due){
 const old=reviewData(id),level=grade==="green"?Math.min(5,(old.level||0)+1):0;
 const wait=grade==="green"?[0,3,7,14,30,60][level]*86400000:grade==="yellow"?86400000:600000;
 await studyWrite("review:"+id,{...old,grade,level,due:due||Date.now()+wait});
}
function delays(id,finish){
 const tomorrow=new Date();tomorrow.setDate(tomorrow.getDate()+1);tomorrow.setHours(8,0,0,0);
 const plan=examPlan(topicIndex.get(id).subject.id);
 const post=button("После зачёта","text-button",()=>{
  const {wrap,d}=pop("Когда зачёт?");
  const custom=studyDate("Дата зачёта",plan?.date>=todayKey()?plan.date:dayPlus(todayKey(),1),{min:todayKey()});
  wrap.append(box("camp-field","Дата зачёта",custom.root),job("Спросить на следующее утро",async()=>{
    const stamp=custom.read();
    if(!stamp){custom.focus();return;}
    const when=new Date(stamp+"T08:00");when.setDate(when.getDate()+1);
    await finish(+when);d.close();
  }));
 });
 return bar(job("Спросить завтра утром",()=>finish(+tomorrow),"text-button"),post);
}

function outlineSteps(topic){
 const steps=column(), parts=topic.blocks;
 const text=b=>b.text||plain(b.html||"");
 const first=parts.find(b=>!["heading","subheading","figure"].includes(b.kind)&&text(b).trim());
 const theorem=parts.find(b=>b!==first&&/теорем|формул|правил|свойств/i.test(text(b)))||parts.find(b=>b.kind==="math-block"||b.kind==="code");
 const proof=parts.find(b=>/доказательств|пример|обоснование/i.test(text(b)))||parts.find(b=>["figure","code","example"].includes(b.kind));
 const question=topic.cards[0]?plain(topic.cards[0].question):"Какие условия здесь обязательны? Приведи пример из темы «"+topicTitle(topic)+"».";
 const used=new Set();
 for(const [name,b] of [["Определение и суть",first],["Формула или правило",theorem],["Доказательство или пример",proof],["Возможный вопрос экзаменатора",{text:question,kind:"paragraph"}]]){
  if(!b||used.has(b))continue;
  const item=element("details","camp-fold");
  item.append(element("summary","",name));
  const body=box("theory");
  if(b.kind==="paragraph"&&!b.html)body.append(element("p","",b.text));
  else{
   let i=parts.indexOf(b);
   for(let j=i;j<parts.length;j++){
    const current=parts[j];
    if(j>i&&(["heading","subheading"].includes(current.kind)||current===proof||current===theorem||/^(Опр\.|Теорема|Пример|Следствие)/i.test(text(current))))break;
    body.append(theoryBlock(current));used.add(current);
    if(b===first&&j===i&&!/[:–]$/.test(text(current)))break;
   }
  }
  item.append(body);steps.append(item);
 }
 const btn=button("Чек-лист ответа","secondary",()=>{steps.hidden=!steps.hidden;btn.textContent=steps.hidden?"Чек-лист ответа":"Скрыть подсказки";});
 steps.hidden=true;return column(btn,steps);
}
function quickReference(topic,article){
 const chosen=box("theory reference-body");
 for(const node of article.querySelectorAll("h2,h3,math,pre,.comparison-table,.math-block,figure,.formula,.equation,.figure,.theory-example table")){
  if(node.parentElement.closest("figure,pre,.math-block,.comparison-table,.formula,.equation"))continue;
  if(node.matches("h2,h3"))continue;
  if(node.localName==="math"&&(node.getAttribute("data-formula")||node.textContent).length<5)continue;
  if(node.matches("figure")){const block=topic.blocks.find(b=>b.kind==="figure"&&node.querySelector("img")?.getAttribute("src")===b.src);if(block){chosen.append(theoryFigure(block));continue;}}
  const copy=node.cloneNode(true);copy.removeAttribute("id");
  if(node.localName==="math"){const p=element("p");p.append(copy);chosen.append(p);}
  else chosen.append(copy);
 }
 const fold=element("details","camp-fold");fold.append(element("summary","","Только формулы, схемы и код"),chosen);
 if(!chosen.childElementCount)for(const b of topic.blocks){
  if(b.kind==="paragraph"&&b.html?.includes("<code>"))chosen.append(theoryBlock(b));
 }
 if(!chosen.childElementCount)chosen.append(smallCopy("В этом билете нет отдельных формул, схем или блоков кода."));
 return fold;
}
function resources(topic){
 const fold=element("details","camp-fold");fold.append(element("summary","","Метки и материалы"));
 fold.addEventListener("toggle",async()=>{
  if(!fold.open)return;
  if(accountSession&&!campus)try{await loadCampus()}catch(e){flash(e.message,true);return;}
  while(fold.children.length>1)fold.lastChild.remove();
  const id=topic.id,record=reviewData(id);
  const tags=entry((record.tags||[]).join(" "),260);
  tags.placeholder="#допвопрос #слабое_место";
  const url=entry(record.url||"",1024,"url"),ref=entry(record.ref||"",160);
  url.placeholder="https://…";ref.placeholder="Лекция 3, стр. 12";
  if(record.url){const a=element("a","camp-link",record.ref||"Открыть источник");a.href=record.url;a.target="_blank";a.rel="noopener noreferrer";fold.append(a);}
  if(topic.sourcePages?.length)fold.append(smallCopy("Страницы рукописи · "+topic.sourcePages.join(", ")));
  const diagram=diagramInput(record);
  const save=job("Сохранить",async()=>{
   const words=[...new Set(tags.value.split(/[\s,]+/u).filter(Boolean).map(t=>"#"+t.replace(/^#+/,"")))];
   if(words.length>8||words.some(t=>!/^#[\p{L}\p{N}_-]{1,32}$/u.test(t)))throw Error("До 8 меток из букв, цифр, дефисов и подчёркиваний.");
   if(url.value&&!/^https?:\/\//i.test(url.value))throw Error("Подходит ссылка http или https.");
   if(!url.reportValidity())return;
   await studyWrite("review:"+id,{...reviewData(id),tags:words,url:url.value,ref:ref.value,image:await diagram.read()});
   if(words.length&&!savedIds("saved").includes(id)){changeLists([["saved",id,true]]);app.querySelector(".bookmark")?.dispatchEvent(new Event("sync"));}
   fold.open=false;flash("Материалы сохранены");
  });
  fold.append(column(field("Метки в закладках",tags),field("Страница или лекция",ref),field("Ссылка на PDF или схему",url),diagram.node,save));
 });
 return fold;
}
function tagFilters(list,ids){
 const tags=[...new Set(ids.flatMap(id=>reviewData(id).tags||[]))],chosen=new Set(),row=bar();
 if(!tags.length)return;
 for(const tag of tags){
  const btn=button(tag,"secondary",()=>{
   chosen.has(tag)?chosen.delete(tag):chosen.add(tag);
   btn.setAttribute("aria-pressed",String(chosen.has(tag)));
   [...list.children].forEach((el,i)=>el.hidden=![...chosen].every(t=>reviewData(ids[i]).tags?.includes(t)));
   empty.hidden=[...list.children].some(el=>!el.hidden);
  });
  btn.setAttribute("aria-pressed","false");row.append(btn);
 }
 const empty=smallCopy("Нет закладок со всеми выбранными метками.");empty.hidden=true;
 list.before(row,empty);
}
function profileExtras(){
 const files=element("input");files.type="file";files.accept=".json,application/json";files.hidden=true;
 const exportBtn=button("Экспорт JSON","secondary",()=>{
  const data={version:1,learned:[...learnedTickets()],saved:savedIds("saved"),opened:[...reviewIds()],hidden:[...folded()],plans:subjects.map(s=>[s.id,examPlan(s.id)]).filter(x=>x[1]),reviews:[...topicIndex.keys()].map(id=>[id,reviewData(id)]).filter(x=>Object.keys(x[1]).length)};
  const a=element("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));a.download="sessia-"+todayKey()+".json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
 });
 files.onchange=async()=>{
  try{
   if(!files.files[0]||files.files[0].size>18000000)throw Error();
   const data=JSON.parse(await files.files[0].text());
   const course=id=>subjects.some(s=>s.id===id);
   if(data.version!==1||![data.saved,data.learned,data.opened].every(a=>Array.isArray(a)&&a.every(id=>topicIndex.has(id)))||!data.hidden.every(course)||
     !data.plans.every(([id,v])=>course(id)&&/^\d{4}-\d{2}-\d{2}$/.test(v.date)&&Number.isFinite(Date.parse(v.date))&&Number.isInteger(v.minutes)&&v.minutes>=5&&v.minutes<=720)||
     !data.reviews.every(([id,v])=>topicIndex.has(id)&&validReview(v)))throw Error();
   const {wrap,d}=pop("Объединить прогресс?");
   const owner=listKey("opened");
   wrap.append(smallCopy("Добавится до "+data.learned.length+" выученных билетов и "+data.saved.length+" закладок. Совпадающие даты и метки заменятся данными из файла."),job("Импортировать",async()=>{
    const check=()=>{if(owner!==listKey("opened"))throw Error("Аккаунт изменился.");};
    check();
    const changes=data.saved.filter(id=>!savedIds("saved").includes(id)).map(id=>["saved",id,true]);
    if(changes.length)changeLists(changes);
    storeLocal(owner,[...new Set([...reviewIds(),...data.opened])]);
    for(const id of new Set(data.learned)){
     check();if(learnedTickets().has(id))continue;
     if(accountSession){
      await requestAccount("/progress",{method:"PUT",data:{topic:id,learned:true},token:accountSession.token});
      check();setAccount({...accountSession,learned:[...learnedTickets(),id]});
     }else{guestLearned.add(id);storeLocal(guestKey,[...guestLearned]);}
    }
    check();await studyWrite("hidden",[...new Set([...folded(),...data.hidden])]);
    for(const [id,v] of data.plans){check();await studyWrite("plan:"+id,v);}
    for(const [id,v] of data.reviews){check();await studyWrite("review:"+id,v);}
    d.close();render(true);flash("Прогресс объединён");
   }));
  }catch{flash("Не удалось прочитать файл прогресса Сессии.",true);}
  files.value="";
 };
 const summary=smallCopy("Проверяем офлайн-копию…");
 async function measure(){
  try{
   const key=(await caches.keys()).find(k=>k.startsWith("sessia:"+new URL("./",location.href).href+":"));
   if(!key){summary.textContent="Офлайн-копия ещё не создана";return;}
   const cache=await caches.open(key),items=await cache.keys();
   const sizes=await Promise.all(items.map(async req=>(await (await cache.match(req)).blob()).size));
   const date=(await cache.match("./data.json"))?.headers.get("last-modified");
   summary.textContent="Кэш · "+(sizes.reduce((a,b)=>a+b,0)/1048576).toFixed(1)+" МБ · "+items.length+" файлов. Материалы · "+(date?new Date(date).toLocaleString("ru-RU"):"дата не указана");
  }catch{summary.textContent="Кэш недоступен в этом браузере";}
 }
 measure();
 const refresh=job("Обновить офлайн-копию",async()=>{
  if(!navigator.serviceWorker?.controller)throw Error("Перезагрузи страницу после установки приложения.");
  const channel=new MessageChannel();
  await new Promise((ok,no)=>{
   const timer=setTimeout(()=>no(Error("Превышено время ожидания")),35000);
   channel.port1.onmessage=e=>{clearTimeout(timer);e.data?ok():no(Error("Не удалось обновить кэш. Проверь сеть."));};
   navigator.serviceWorker.controller.postMessage("refresh", [channel.port2]);
  });
  if(accountSession){await syncLibrary(true);await loadCampus();}
  await measure();location.reload();
 });
 return sheet(subhead("Материалы и прогресс"),button("Предметы и экзамены","secondary",manageSubjects),bar(exportBtn,button("Импорт JSON","secondary",()=>files.click()),files),summary,refresh);
}
function validReview(v){
 return !!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).every(key=>["image","url","ref","tags","level","grade","due"].includes(key))&&
 (v.image===undefined||typeof v.image==="string"&&v.image.length<=105000&&/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(v.image))&&
 (v.url===undefined||typeof v.url==="string"&&v.url.length<=1024&&(!v.url||/^https?:\/\/[^\s]+$/i.test(v.url)))&&
 (v.ref===undefined||typeof v.ref==="string"&&v.ref.length<=160)&&
 (v.tags===undefined||Array.isArray(v.tags)&&v.tags.length<=8&&v.tags.every(t=>typeof t==="string"&&/^#[\p{L}\p{N}_-]{1,32}$/u.test(t)))&&
 (v.level===undefined||Number.isInteger(v.level)&&v.level>=0&&v.level<=5)&&
 (v.grade===undefined||["red","yellow","green"].includes(v.grade))&&
 (v.due===undefined||Number.isSafeInteger(v.due)&&v.due>0&&v.due<8640000000000000);
}
function floatPet(){
 document.querySelector(".live-pet")?.remove();
 if(!petPrefs().visible)return;
 const key=listKey("pet-position"),pos=readLocal(key,null);
 const pet=button("","live-pet",()=>{});
 pet.title="Фкадик · перетащи или нажми для чата";
 pet.setAttribute("aria-label",pet.title);
 pet.append(mascotArt(currentOutfit().id));document.body.append(pet);
 const limit=(v,n)=>Math.max(4,Math.min(v,n-4));
 function place(x,y){
  pet.style.left=limit(x,innerWidth-pet.offsetWidth)+"px";
  pet.style.top=limit(y,innerHeight-pet.offsetHeight)+"px";
 }
 if(pos)place(pos.x*innerWidth,pos.y*innerHeight);
 let drag=null,skip=false;
 pet.onpointerdown=e=>{
  if(e.button)return;
  skip=false;drag=[e.clientX,e.clientY,pet.offsetLeft,pet.offsetTop];pet.setPointerCapture(e.pointerId);
 };
 pet.onpointermove=e=>{
  if(!drag)return;
  const dx=e.clientX-drag[0],dy=e.clientY-drag[1];
  if(Math.abs(dx)+Math.abs(dy)>5)skip=true;
  if(skip){pet.classList.add("flying");place(drag[2]+dx,drag[3]+dy);}
 };
 pet.onpointercancel=pet.onpointerup=()=>{
  pet.classList.remove("flying");drag=null;
  if(skip)storeLocal(key,{x:pet.offsetLeft/innerWidth,y:pet.offsetTop/innerHeight});
 };
 pet.onclick=e=>{if(skip&&e.detail){skip=false;return;}openTutor(app.dataset.page==="theory"?topicIndex.get(location.hash.split("/")[2])?.topic:undefined);};
 pet.onmouseenter=()=>pet.classList.add("wave");
 pet.onfocus=()=>pet.classList.add("wave");
 pet.onmouseleave=()=>pet.classList.remove("wave");
}
window.addEventListener("resize",()=>{const p=document.querySelector(".live-pet");if(p&&p.style.left&&!p.classList.contains("flying")){p.style.left=Math.max(2,Math.min(p.offsetLeft,innerWidth-p.offsetWidth))+"px";p.style.top=Math.max(2,Math.min(p.offsetTop,innerHeight-p.offsetHeight))+"px";}});
document.addEventListener("keydown",e=>{
 if(e.defaultPrevented||e.repeat||document.querySelector("dialog[open],[aria-modal=true]"))return;
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){e.preventDefault();commandSearch();return;}
 if(e.ctrlKey||e.metaKey||e.altKey||e.target.closest("input,textarea,select,[contenteditable]"))return;
 if(["1","2","3"].includes(e.key)) {
  const b=app.querySelectorAll("[data-grade]")[+e.key-1];
  if(b?.getClientRects().length){e.preventDefault();b.click();}
 }
});
async function diagramData(file){
 if(!file||!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>12*1024*1024)throw Error("Выбери PNG, JPEG или WebP до 12 МБ.");
 const picture=await createImageBitmap(file);
 try{
  const c=document.createElement("canvas"),ctx=c.getContext("2d");
  for(let size=1480;size>=480;size-=200){
   const ratio=Math.min(1,size/Math.max(picture.width,picture.height));
   c.width=Math.max(1,Math.round(picture.width*ratio));c.height=Math.max(1,Math.round(picture.height*ratio));
   ctx.fillStyle="white";ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(picture,0,0,c.width,c.height);
   const img=c.toDataURL("image/jpeg",.84);
   if(img.length<=105000)return img;
  }
  throw Error("Схема слишком подробная. Прикрепи ссылку на оригинал.");
 }finally{picture.close();}
}
function diagramInput(record){
 const pick=element("input");pick.type="file";pick.accept="image/png,image/jpeg,image/webp";
 const image=element("img","attached");image.alt="Моя схема";
 let data=record.image;
 const clear=button("Убрать схему","text-button",()=>{data=undefined;pick.value="";paint();});
 const enlarge=button("","",()=>{const {wrap}=pop("Моя схема");wrap.append(image.cloneNode());});
 enlarge.append(image);
 const paint=()=>{clear.hidden=enlarge.hidden=!data;if(data)image.src=data;};
 paint();
 return {node:column(enlarge,clear,field("Скриншот схемы",pick)),read:async()=>pick.files[0]?diagramData(pick.files[0]):data};
}
