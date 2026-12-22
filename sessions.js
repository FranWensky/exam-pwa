"use strict";

const isSessionId=id=>/^[0-9a-f]{24}$/.test(id);
function countdown(ms){
 const n=Math.max(0,Math.ceil(ms/1000));
 return [Math.floor(n/60),n%60].map(x=>String(x).padStart(2,"0")).join(":");
}
async function oralPage(root,id){
 if(!isSessionId(id)){
   const select=courses(),minutes=optionsList([0,1,3,5,10,15,20,30].map(n=>[n,n?n+" мин":"Без таймера"]),5);
   if(subjects.some(s=>s.id===id)) select.value=id;
   root.append(sheet(subhead("Пробный экзамен с Фкадиком"),smallCopy("Случайный билет, ваш ответ и ещё один вопрос. В конце получите оценку по десятибалльной шкале и разбор ошибок."),
     box("camp-pair",field("Предмет",select),field("Подготовка",minutes)),job("Вытянуть билет",async()=>{
       const result=await campusCall("/oral",{action:"start",minutes:+minutes.value,course:select.value});
       if(root.isConnected) location.hash="/oral/"+result.id;
     }),smallCopy("Одна попытка использует два обращения к ИИ из общей с чатом квоты. Можно вернуться позже.")));
   if(campus.exams.length) root.append(subhead("Мои экзамены"));
   for(const e of campus.exams){
    const t=topicIndex.get(e.topic);
    root.append(link(prettyDate(e.started)+" · "+(e.stage===2?e.score+"/10":e.stage?"Ещё вопрос":"Продолжить")+" · "+(t?shortName(t.subject)+" / "+t.topic.title:"Билет"),"camp-link","/oral/"+e.id));
   }
   return;
 }
 const x=await campusCall("/oral?id="+id);
 if(!root.isConnected) return;
 const {subject,topic}=topicIndex.get(x.topic);
 const clock=tagLine(""),delta=x.now-Date.now();
 const tick=()=>{
   const ms=x.deadline-Date.now()-delta;
   clock.textContent=ms>0?"Подготовка · "+countdown(ms):"Время отвечать";
 };
 const head=sheet(tagLine(shortName(subject)+" · "+ticketLabel(topic)),subhead(topicTitle(topic)));
 root.append(head);
 if(x.stage===0 && x.deadline>x.started){tick();head.append(clock);}
 if(x.stage===2){
   root.prepend(box("camp-banner",column(tagLine("Оценка Фкадика"),subhead(x.score+" из 10"),meterLine(x.score,10)),linkPet()));
   root.append(sheet(subhead("Разбор"),tutorText(x.feedback),smallCopy("ИИ может ошибаться. Сверьте выводы с материалами билета."),topicLink(x.topic,"Открыть ответ")));
 }
 if(x.stage>0){
   root.append(sheet(tagLine("Ваш ответ"),tutorText(x.answer),tagLine("Уточняющий вопрос"),tutorText(x.followup)));
 }
 if(x.stage===2){
   root.append(sheet(tagLine("Ваше уточнение"),tutorText(x.reply)),link("Следующий экзамен","primary","/oral"));
   return;
 }
 const key="draft:"+id,answer=entry(hubValue(key,""),3500,"area"),state=smallCopy(""),controls=bar();
 let revision=hubRev(key),timer,pending=Promise.resolve(),mic,paused=false;
 const token=accountSession.token;
 answer.placeholder=x.stage?"Ответьте на вопрос Фкадика…":"Начните с определения и приведите пример…";
 answer.rows=7;
 const save=()=>{
   if(token!==accountSession?.token || paused) return;
   const val=answer.value;
   pending=pending.then(async()=>{
     if(token!==accountSession?.token || paused || hubValue(key,"")===val) return;
     revision=await saveHub(key,val,revision,x.stage);state.textContent="Черновик сохранён";
   }).catch(e=>{state.textContent=e.message;});
 };
 answer.oninput=()=>{clearTimeout(timer);state.textContent="Черновик…";timer=setTimeout(save,750);};
 const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
 const micBtn=job("Диктовать",async()=>{
    if(mic){mic.stop();return;}
    const r=new Recognition();
    r.lang="ru-RU";r.continuous=true;r.interimResults=false;
    r.onresult=event=>{
      if(!root.isConnected || paused) return;
      for(let i=event.resultIndex;i<event.results.length;i++) if(event.results[i].isFinal)
        answer.value=(answer.value+" "+event.results[i][0].transcript).trim().slice(0,3500);
      answer.oninput();
    };
    r.onerror=()=>{state.textContent="Не удалось распознать речь. Проверьте микрофон или напишите ответ.";};
    r.onend=()=>{mic=null;micBtn.textContent="Диктовать";};
    r.start();mic=r;micBtn.textContent="Завершить диктовку";
 },"secondary");
 const submit=job(x.stage?"Получить оценку":"Отправить ответ",async()=>{
   if(!answer.value.trim()) throw Error("Сначала дайте ответ.");
   if(mic) {mic.stop();throw Error("Проверьте распознанную речь и подтвердите отправку.");}
   clearTimeout(timer);answer.disabled=micBtn.disabled=true;
   save();await pending;paused=true;state.textContent="Фкадик читает ваш ответ…";
   try{
    await campusCall("/oral",{id,stage:x.stage,answer:answer.value});

    if(root.isConnected) render();
   }catch(e){paused=false;answer.disabled=micBtn.disabled=false;state.textContent=e.message;throw e;}
 });
 controls.append(submit);
 if(Recognition) controls.append(micBtn);
 root.append(sheet(field("Ваш ответ",answer),controls,state,smallCopy(Recognition?"При диктовке браузер может передавать звук своему сервису распознавания. Сайт сохраняет только текст.":"Для устного ответа включите диктовку на клавиатуре устройства.")));
 resetClock();
 const interval=setInterval(tick,500);
 stopSession=()=>{clearInterval(interval);clearTimeout(timer);mic?.abort();save();};
}

async function duelPage(root,id){
 if(!id){
  const course=courses();
  root.append(sheet(subhead("Пять вопросов на двоих"),smallCopy("Решайте короткие задачи по формулам, коду и определениям. На каждый вопрос — 20 секунд. Верный ответ приносит 10 очков. В конце можно разобрать ошибки и открыть теорию."),field("Предмет",course),
    job("Создать комнату",async()=>{
      const r=await campusCall("/duel",{action:"create",course:course.value});
      if(root.isConnected) location.hash="/duel/"+r.id;
    })));
  const rooms=campus.rooms.filter(r=>r.started||r.created>Date.now()-86400000);
  if(rooms.length) root.append(subhead("Мои дуэли"));
  for(const r of rooms){
    const s=subjects.find(s=>s.id===r.subject);
    root.append(link((!r.started?"Ожидание":r.started+100000>Date.now()?"Игра идёт":"Итоги")+" · "+(s?shortName(s):"Все предметы")+" · "+prettyDate(r.created,true),"camp-link","/duel/"+r.id));
  }
  return;
 }
 if(!isSessionId(id)) throw Error("Неверная ссылка.");
 const scores=box("camp-pair"),stage=column(),ticker=tagLine(""),message=smallCopy("");
 root.append(scores,ticker,stage,message);
 let last,offset=0,ends=0,closed=false,running=false,timeout,round=-1;
 const draw=r=>{
   const subject=subjects.find(s=>s.id===r.subject);
   if(r.invite){
    stage.replaceChildren(sheet(subhead(r.host+" приглашает на дуэль"),smallCopy((subject?shortName(subject):"Все предметы")+" · Начало через 5 секунд после входа."),
      job("Принять вызов",()=>poll({action:"join"}))));
    return;
   }
   offset=r.now-Date.now();ends=r.started&&!r.done?r.ends:0;round=r.index;
   scores.replaceChildren(...r.board.map(p=>sheet(tagLine(p.me?"Вы":p.name||"Соперник"),subhead(p.points+" / 50"))));
   const signature=[r.started,r.index,r.choice,r.done].join("/");
   if(last===signature) return;
   last=signature;stage.replaceChildren();
   if(r.done){
     const n=r.board.find(p=>p.me).points-r.board.find(p=>!p.me).points;
     ticker.textContent="";
     stage.append(subhead(n>0?"Победа!":n===0?"Ничья":"Победа соперника"));
     for(const q of r.rounds) {
       const t=topicIndex.get(q.topic);
       if(!q.question){if(t) stage.append(topicLink(q.topic,(q.correct?"Верно":"Повторить")+" · "+t.topic.title));continue;}
       const card=sheet(tagLine(q.correct?"Верно · +10":q.selected?"Ошибка":"Нет ответа"),subhead(q.question));
       if(q.selected&&!q.correct) card.append(smallCopy("Ваш ответ — "+q.selected));
       card.append(element("strong","","Ответ — "+q.solution),smallCopy(q.explanation));
       if(t) card.append(topicLink(q.topic,shortName(t.subject)+" · "+ticketLabel(t.topic)));
       stage.append(card);
     }
     stage.append(link("Ещё дуэль","primary","/duel"));return;
   }
   if(!r.started){
     const url=entry(location.hostname.endsWith(".chatgpt.site")?"https://franwensky.github.io/exam-pwa/#/duel/"+id:location.href);url.readOnly=true;url.onclick=()=>url.select();
     stage.append(sheet(subhead("Ждём второго игрока"),smallCopy("Ссылка работает сутки. Можно закрыть страницу и вернуться из «Моих дуэлей»."),field("Ссылка для друга",url),
       job("Скопировать ссылку",async()=>{url.select();await navigator.clipboard.writeText(url.value);flash("Ссылка скопирована");})));
     return;
   }
   if(round<0){stage.append(subhead("Оба игрока на месте!"));return;}
   const q=sheet(tagLine(r.quiz?"Выберите ответ":"К какому билету относится текст?"),element("p","camp-snippet",r.snippet));
   r.choices.forEach((name,i)=>{
    const choice=button(name,"camp-choice",()=>{
      q.querySelectorAll("button").forEach(b=>b.disabled=true);
      poll({action:"answer",round:r.index,choice:i});
    });
    choice.prepend(element("span","choice-letter","АБВГ"[i]));
    if(r.choice!==undefined){
     choice.disabled=true;
     if(r.correct===i) choice.classList.add("earned");
     else if(r.choice===i) choice.classList.add("missed");
    }
    q.append(choice);
   });
   if(r.choice!==undefined) q.append(tagLine(r.correct===r.choice?"Верно! +10":"Ответ — "+r.choices[r.correct]),smallCopy(r.explanation||""));
   stage.append(q);if(!studyClock) resetClock();
 };
 let queued;
 async function poll(data){
   if(closed || (document.hidden && last && !data)) return;
   if(running){if(data) queued=data;return;}
   clearTimeout(timeout);
   running=true;
   try{
    const r=await campusCall(data?"/duel":"/duel?id="+id,data?{id,...data}:undefined);
    if(closed) return;
    message.textContent="";draw(r);
    if(!r.done && !r.invite) timeout=setTimeout(()=>poll(),ends?Math.max(180,Math.min(1900,ends-offset-Date.now()+40)):2400);
   }catch(e){
    message.textContent=e.message;last=null;
    if(!e.status || e.status===409 || e.status>=500) timeout=setTimeout(()=>poll(),1500);
   }finally{
    running=false;
    if(queued){const next=queued;queued=null;poll(next);}
   }
 }
 const onVisibility=()=>{clearTimeout(timeout);if(!document.hidden) poll();};
 const timer=setInterval(()=>{if(ends) ticker.textContent=(round<0?"Начало":"Раунд "+(round+1)+" / 5")+" · "+countdown(ends-Date.now()-offset);},160);
 document.addEventListener("visibilitychange",onVisibility);
 stopSession=()=>{closed=true;clearTimeout(timeout);clearInterval(timer);document.removeEventListener("visibilitychange",onVisibility);};
 await poll();
}
