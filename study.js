"use strict";

const preferencesKey = "sessia.reading.v1";
const readerPrefs = {size:"normal",spaced:false,noSnow:false, ...readLocal(preferencesKey,{})};
function applyReader() {
  const root = document.documentElement;
  root.dataset.size = readerPrefs.size;
  root.classList.toggle("spaced",readerPrefs.spaced);
  storeLocal(preferencesKey,readerPrefs);
  applyAppearance();
}

function readingPreferences() {
  const panel = element("section","panel reading-prefs");
  panel.append(element("h2","","Настройки чтения"),element("p","muted",accountSession?"Сохраняются в аккаунте":"Для этого устройства"));
  const text = element("div","reader-sample","Предел функции в точке не зависит от её значения в этой точке.");
  const group = element("div","size-group");
  group.setAttribute("role","group");
  group.setAttribute("aria-label","Размер текста билета");
  for (const [value,name] of [["normal","Обычный"],["large","Крупный"],["xl","Ещё крупнее"]]) {
    const control = button(name,"",()=>{
      readerPrefs.size = value;
      applyReader();syncPreferences();
      for (const b of group.children) b.setAttribute("aria-pressed",String(b===control));
    });
    control.setAttribute("aria-pressed",String(value===readerPrefs.size));
    group.append(control);
  }
  panel.append(group,text);
  for (const [key,label] of [["spaced","Больше места между строками"],["noSnow","Скрывать снег на сайте"]]) {
    const line = element("label","option-toggle");
    const box = element("input");
    box.type = "checkbox";
    box.checked = readerPrefs[key];
    box.addEventListener("change",()=>{readerPrefs[key]=box.checked;applyReader();syncPreferences();});
    line.append(label,box);
    panel.append(line);
  }
  return panel;
}
function readerMenu() {
  return button("Аа · Текст","text-button",()=>{
    const dialog = element("dialog","reader-dialog");
    dialog.setAttribute("aria-label","Настройки чтения");
    const panel = readingPreferences();
    panel.append(button("Готово","primary",()=>dialog.close()));
    dialog.append(panel);
    dialog.addEventListener("click",event=>{if(event.target===dialog) dialog.close();});
    dialog.addEventListener("close",()=>dialog.remove(),{once:true});
    app.append(dialog);
    dialog.showModal();
  });
}

let exam = null;
let examInterval;
function stopExamClock() { clearInterval(examInterval); }
function startExam(ids,minutes) {
  exam = {ids,minutes,index:0,repeat:[],draft:"",revealed:false,
    deadline:Date.now()+minutes*60000, owner:listKey("exam")};
  if (location.hash==="#/exam") render();
  else location.hash="/exam";
}
function examSetup() {
  const panel = element("section","panel exam-setup");
  const title = element("h2","","Пробный экзамен");
  const info = element("p","","Ответьте по памяти, сверьтесь с конспектом и повторите сложные билеты. В подборку входят только билеты с полными ответами.");
  const grid = element("div","exam-grid");
  const defaults = readLocal("sessia.exam-options", {});
  function option(label,key,choices,fallback) {
    const field = element("label","",label);
    const select = element("select");
    for (const [value,name] of choices) select.append(new Option(name,value));
    select.value = defaults?.[key] ?? fallback;
    if (select.selectedIndex<0) select.value=fallback;
    field.append(select);
    grid.append(field);
    return select;
  }
  const course = option("Предмет","course",[["","Все предметы"],...subjects.map(s=>[s.id,shortName(s)])],"");
  const source = option("Билеты","source",[["any","С ответами"],["new","Не выучены"],["saved","Из закладок"]],"any");
  const count = option("Количество","count",[[3,"3 билета"],[5,"5 билетов"],[10,"10 билетов"]],5);
  const duration = option("На ответ","duration",[[0,"Без таймера"],[1,"1 минута"],[2,"2 минуты"],[3,"3 минуты"],[5,"5 минут"]],3);
  const footer = element("div","exam-footer");
  const hint = element("span","muted");
  hint.setAttribute("aria-live","polite");
  function choices() {
    const saved = new Set(savedIds("saved"));
    const learned = learnedTickets();
    return [...topicIndex.values()].filter(({subject,topic})=>
      topic.blocks.length && !topic.answerStatus && (!course.value || subject.id===course.value) &&
      (source.value==="any" || (source.value==="saved" ? saved.has(topic.id) : !learned.has(topic.id)))
    ).map(({topic})=>topic.id);
  }
  const begin = button("Начать экзамен","primary",()=>{
    const ids = choices();
    if (!ids.length) return describe();
    for(let i=ids.length-1;i>0;i--) {
      const j = Math.floor(Math.random()*(i+1));
      [ids[i],ids[j]]=[ids[j],ids[i]];
    }
    storeLocal("sessia.exam-options",{course:course.value,source:source.value,count:count.value,duration:duration.value});
    startExam(ids.slice(0,Number(count.value)),Number(duration.value));
  });
  function describe() {
    const n = Math.min(choices().length, Number(count.value));
    begin.disabled=!n;
    hint.textContent = n ? topicCount(subjects[0],n)+(duration.value==="0" ? " · Без таймера" : " · до "+(n*Number(duration.value))+" мин на ответы") :
      "Подходящих билетов нет. Смените предмет или список.";
  }
  grid.addEventListener("change",describe);
  panel.addEventListener("sync",describe);
  describe();
  footer.append(hint,begin);
  panel.append(title,info,grid,footer);
  if (exam?.owner===listKey("exam") && exam.index<exam.ids.length) {
    panel.append(link("Продолжить экзамен · "+(exam.index+1)+" из "+exam.ids.length,"secondary","/exam"));
  }
  return panel;
}
function examPage() {
  if (!exam || exam.owner!==listKey("exam")) {
    heading("Пробный экзамен","/practice","Тренировка");
    app.append(examSetup());
    return;
  }
  if (exam.index===exam.ids.length) {
    heading("Результат","/practice","Тренировка");
    const n = exam.ids.length-exam.repeat.length;
    const recap = element("section","panel result");
    const score = Math.round(n*100/exam.ids.length);
    const ring = element("div","ring "+(score>=75?"green":score>=50?"yellow":"red"));
    ring.style.setProperty("--score",score+"%");
    ring.append(element("strong","",score+"%"));
    recap.append(ring,element("h2","","Знаю · "+n+" из "+exam.ids.length),
      element("p","muted","Самооценка за попытку. Отметки «Выучено» не изменились."));
    app.append(recap);
    if (exam.repeat.length) {
      const rows = element("div","tickets");
      for (const id of exam.repeat) rows.append(ticketRow(topicIndex.get(id),true));
      app.append(element("h2","section-heading","Стоит повторить"),rows,
        button("Повторить сложные","primary retry-exam",()=>startExam([...exam.repeat],exam.minutes)));
    }
    app.append(link("Новая попытка","secondary retry-exam","/practice"));
    return;
  }
  const {subject,topic} = topicIndex.get(exam.ids[exam.index]);
  heading("Пробный экзамен","/practice","Тренировка");
  const bar = element("div","exam-status");
  const timer = element("span","timer");
  bar.append(element("strong","","Вопрос "+(exam.index+1)+" из "+exam.ids.length),timer);
  const meter = element("progress");
  meter.max=exam.ids.length;
  meter.value=exam.index;
  meter.setAttribute("aria-label","Завершено вопросов");
  const question = element("section","panel question");
  const tools = element("div","reader-tools");
  tools.append(element("span","kicker",shortName(subject)+" · "+ticketLabel(topic)),bookmarkButton(topic));
  question.append(tools,element("h2","",topicTitle(topic)));
  app.append(bar,meter,question);
  if (!exam.revealed) {
    const draft = element("textarea","draft");
    draft.setAttribute("aria-label","Черновик ответа");
    draft.placeholder="Черновик ответа. Можно отвечать вслух.";
    draft.value=exam.draft;
    draft.addEventListener("input",()=>{exam.draft=draft.value;});
    const reveal = button("Сверить с конспектом","primary",()=>{
      exam.revealed=true;
      remember(topic);
      render();
    });
    question.append(draft,outlineSteps(topic),element("p","muted","Черновик виден только вам и исчезнет после оценки."),reveal);
    if (exam.minutes) {
      const tick = ()=>{
        const left = Math.max(0,Math.ceil((exam.deadline-Date.now())/1000));
        timer.textContent = left ? Math.floor(left/60)+":"+String(left%60).padStart(2,"0") : "Время вышло";
        timer.classList.toggle("ending",left<15);
        if (!left) stopExamClock();
      };
      examInterval=setInterval(tick,500);
      tick();
    } else timer.textContent="Без таймера";
  } else {
    timer.textContent="Самопроверка";
    if (exam.draft.trim()) question.append(element("p","draft-copy",exam.draft));
    if (topic.answerStatus && answerLabels[topic.answerStatus]) question.append(element("p","muted",answerLabels[topic.answerStatus]));
    const actions = column();
    function grade(repeat) {
      if (repeat) exam.repeat.push(topic.id);
      exam.index++;
      exam.draft="";
      exam.revealed=false;
      exam.deadline=Date.now()+exam.minutes*60000;
      render();
    }
    let locked=false;
    const commit=async(value,due)=>{
      if(locked)return;
      locked=true;
      try{
        await gradeTicket(topic.id,value,due);
        if(app.contains(actions))grade(value!=="green");
      }catch(e){flash(e.message,true);}finally{locked=false;}
    };
    actions.append(ratingSet(value=>commit(value)),delays(topic.id,due=>commit("yellow",due)));
    app.append(actions,theoryArticle(topic));
  }
}


const outfits = [
  {id:"plain",title:"Без аксессуаров",at:0},
  {id:"bow",title:"Бантик",at:1},
  {id:"specs",title:"Очки",at:5},
  {id:"crown",title:"Корона",at:15},
  {id:"grad",title:"Шапочка выпускника",at:30}
];
function learnedCount() { return [...learnedTickets()].filter(id=>topicIndex.has(id)).length; }
function currentOutfit() {
  const count = learnedCount();
  const unlocked = outfits.filter(item=>item.at<=count);
  const id=hubValue("outfit",readLocal(listKey("outfit"),"auto"));
  if(campus?.owned.includes(id)) return {id,title:extras[id]};
  if(id==="auto" && petMood()) return {id:petMood(),title:"Праздничный образ"};
  return unlocked.find(item=>item.id===id) || unlocked.at(-1);
}

let mascotSerial = 0;
function mascotArt(style) {
  // Local gradients need independent IDs when several outfits appear together.
  const key = "fcad-" + ++mascotSerial + "-";
  const clothes = {
    plain:"",
    pilot:'<path d="M22 37h30l-5 15q-15 9-22-3zm38 0h30l-3 12q-7 12-22 3z" fill="#2493aa" stroke="#7cfaff" stroke-width="2"/><path d="M50 41h12M30 43l9-4m31 4 9-4" stroke="white" stroke-width="2"/>',
    star:'<path d="M82 3l5 10 11 2-8 8 2 11-10-5-10 5 2-11-8-8 11-2z" stroke="#f77347" stroke-width="2" fill="#ffd757"/>',
    phones:'<path d="M7 47C7 0 105 0 105 47" fill="none" stroke="#8f56db" stroke-width="7"/><path d="M7 41v20m98-20v20" stroke="#ee60c2" stroke-width="12" stroke-linecap="round"/>',
    winter:'<path d="M23 23Q44-8 80 7L97 24Q70 11 23 23" fill="#db334c"/><path d="M23 24Q55 13 83 21" fill="none" stroke="white" stroke-width="8" stroke-linecap="round"/><circle cx="97" cy="24" r="7" fill="white"/>',
    bow:'<path d="M56 91 40 84Q36 93 40 101L56 95 72 101Q76 93 72 84L56 91" fill="#ec328c" stroke="#ab2168" stroke-width="2"/><rect x="51" y="88" width="10" height="10" rx="3" fill="#ff86c1"/>',
    specs:'<g stroke="#b899ff" stroke-width="3" fill="none"><rect x="24" y="37" width="24" height="17" rx="5"/><rect x="64" y="37" width="24" height="17" rx="5"/><path d="M48 43h16M16 40h8m64 0h8"/></g>',
    crown:'<path d="M35 21 29 4 46 12 56 1 66 12 83 4 77 21Q56 17 35 21Z" fill="#ffcb32" stroke="#c7760b" stroke-width="2" stroke-linejoin="round"/><path d="M34 10 46 16 56 6" fill="none" stroke="#fff499" stroke-width="2"/><circle cx="56" cy="13" r="3" fill="#eb367e"/>',
    grad:'<path d="M31 13h50v12Q56 19 31 25Z" fill="#5134a4"/><path d="M10 12 56 1 102 12 56 24Z" stroke="#9382d6" stroke-width="2" fill="#291e56"/><path d="M56 12h38v20" stroke="#ffc439" fill="none" stroke-width="2.5"/><path d="M91 39 94 29 97 39Z" fill="#efb12e"/>'
  };
  const art = `<svg viewBox="0 0 112 106" aria-hidden="true">
    <defs>
      <linearGradient id="KEYshell" x1="30%" y1="0%" x2="70%" y2="100%">
        <stop stop-color="#fff"/><stop offset=".46" stop-color="#f8f6ff"/><stop offset=".78" stop-color="#d8d6ed"/><stop offset="1" stop-color="#a79dc7"/>
      </linearGradient>
      <linearGradient id="KEYscreen" x1=".2" y1="0" x2=".8" y2="1">
        <stop stop-color="#352a46"/><stop offset=".48" stop-color="#100f1a"/><stop offset="1" stop-color="#20142e"/>
      </linearGradient>
      <pattern id="KEYdots" width="3" height="3" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".45" fill="#6c5a95" opacity=".48"/></pattern>
    </defs>
    <g stroke="#aaa3c1" stroke-width="1.5" fill="url(#KEYshell)">
      <path d="M32 81Q24 77 15 86L12 95Q18 101 29 94ZM80 81Q88 77 97 86L100 95Q94 101 83 94Z"/>
      <path d="M32 103Q21 84 41 80Q56 77 71 80Q91 84 80 103Q56 107 32 103Z"/>
      <path d="M49 73h14v10Q56 86 49 83Z" fill="#454056" stroke="#252234"/>
    </g>
    <g transform="rotate(-5 56 52)">
      <g fill="url(#KEYshell)" stroke="#aea6c6" stroke-width="1.4">
        <rect x="3" y="39" width="16" height="24" rx="6"/><rect x="93" y="39" width="16" height="24" rx="6"/>
        <path d="M13 44C17 22 35 14 56 14S95 22 99 44Q104 71 81 76Q56 81 31 76Q8 71 13 44Z"/>
      </g>
      <path d="M17 48C18 27 36 19 56 19S94 27 95 48Q94 67 56 67T17 48" fill="url(#KEYscreen)"/>
      <path d="M17 48C18 27 36 19 56 19S94 27 95 48Q94 67 56 67T17 48" fill="url(#KEYdots)"/>
      <path d="M25 35Q33 23 54 23" stroke="white" opacity=".17" stroke-width="3" stroke-linecap="round" fill="none"/>
      <path class="pet-face" d="M33 40h7v10h-7zM72 40h7v10h-7zM43 50h5v5h-5zM48 55h16v5H48zM64 50h5v5h-5z" fill="#ff40cf"/>
      <path d="M30 70Q44 76 70 73" fill="none" stroke="white" stroke-width="2.2" stroke-linecap="round"/>
      ${style==="bow"?"":clothes[style]||""}
    </g>
    ${style==="bow"?clothes.bow:'<circle cx="56" cy="94" r="6" fill="#7451ce"/><circle cx="56" cy="94" r="3" fill="#f257eb"/>'}
  </svg>`;
  return markup(art.replaceAll("KEY",key),"mascot-art","span");
}
function mascotWidget() {
  const wrap=element("div","mascot-widget");
  const pet=button("","mascot-pet",()=>openTutor());
  pet.setAttribute("aria-label","Спросить Фкадика");
  pet.title="Спросить Фкадика";
  pet.append(mascotArt(currentOutfit().id),element("span","pet-chat","Спросить"));
  wrap.append(pet);
  return wrap;
}
let mascotTaps=0;
function mascotLine() {
    const n=learnedCount();
    const next=outfits.find(item=>item.at>n);
    const lines=[
      next ? "До награды «"+next.title+"» ещё "+topicCount(subjects[0],next.at-n)+"." : "Все награды собраны. ФКП одобряет!",
      "Проверил расписание. Сейчас пара минут на отдых.",
      savedIds("saved").length ? "Я присмотрю за твоими закладками." : "Трудные билеты складывай в закладки.",
      "Я вылупился из яйца в горошек. Что у вас в первом билете?",
      n ? "Уже "+topicCount(subjects[0],n)+"! Дай пять!" : "Первый билет принесёт мне бантик.",
      "Ошибка 404. Страх перед экзаменом не найден."
    ];
    return lines[mascotTaps++%lines.length];
}
function petSettings() {
  const panel=element("section","panel pet-settings");
  const line=element("div","pet-heading");
  const copy=element("div");
  const n=learnedCount();
  copy.append(element("h2","","Фкадик"),element("p","muted","Отмечайте билеты как выученные, чтобы открывать аксессуары."));
  const source = element("a","mascot-source","История маскота ФКП БГУИР");
  source.href = "https://t.me/fcad_bsuir/1256";
  source.target = "_blank";
  source.rel = "noopener noreferrer";
  copy.append(source);
  line.append(copy);
  const toggle=element("label","option-toggle","Показывать Фкадика на главной");
  const box=element("input");
  box.type="checkbox";
  box.checked=petPrefs().visible;
  box.addEventListener("change",async()=>{try{if(accountSession) await saveHub("pet",{...petPrefs(),visible:box.checked});readerPrefs.hideMascot=!box.checked;applyReader();floatPet();}catch(e){box.checked=!box.checked;flash(e.message,true);}});
  toggle.append(box);
  const rack=element("div","outfit-rack");
  const caption=element("p","muted");
  const auto=button("Надевать новые автоматически","text-button",()=>choose("auto"));
  async function choose(id) {
    if(accountSession) try {await saveHub("outfit",id);} catch(e){flash(e.message,true);return;}
    storeLocal(listKey("outfit"),id);
    fill();
  }
  function fill() {
    line.querySelector(".mascot-widget")?.remove();
    line.append(mascotWidget());
    const current=currentOutfit();
    const next=outfits.find(item=>item.at>n);
    caption.textContent=next ? "Следующая награда — "+next.title.toLowerCase()+". Выучено "+n+" из "+next.at+"." : "Все аксессуары открыты!";
    auto.hidden=hubValue("outfit",readLocal(listKey("outfit"),"auto"))==="auto";
    rack.replaceChildren();
    for(const look of outfits) {
      const item=button("","outfit",()=>choose(look.id));
      item.setAttribute("aria-pressed",String(current.id===look.id));
      item.disabled=n<look.at;
      item.append(mascotArt(look.id),element("span","",look.title));
      if (item.disabled) item.append(element("small","",topicCount(subjects[0],look.at)));
      rack.append(item);
    }
  }
  fill();
  panel.append(line,rack,caption,auto,toggle,link("Гардероб и магазин","secondary","/pet"));
  return panel;
}
function unlockPet() {
  floatPet();
  const buddy=document.querySelector(".live-pet");
  if(buddy){buddy.classList.add("celebrate");setTimeout(()=>buddy.classList.remove("celebrate"),920);}
  const unlocked=outfits.find(item=>item.at===learnedCount());
  if (!unlocked || !petPrefs().visible) return;
  document.querySelector(".reward")?.remove();
  const notice=element("div","reward");
  notice.setAttribute("role","status");
  notice.append(mascotArt(unlocked.id),link("Фкадик получил аксессуар «"+unlocked.title+"»!","","/profile"));
  document.body.append(notice);
  const dismiss=()=>notice.remove();
  notice.addEventListener("click",dismiss);
  setTimeout(dismiss,4400);
}
