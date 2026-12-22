"use strict";

function deskNav(view) {
  const rail=document.getElementById("study-nav");
  const links=launch(["plan","oral","duel","listen","notebook","insights"]);
  for(const item of links.children){
    item.lastElementChild.querySelector(".camp-copy").remove();
    if(item.hash==="#/"+view){
      item.setAttribute("aria-current","page");
      document.querySelector(".dock [aria-current]")?.classList.add("parent-tab");
    }
  }
  const ask=button("Чат с Фкадиком","rail-chat",()=>openTutor(view==="theory"?topicIndex.get(location.hash.split("/")[2])?.topic:undefined));
  ask.prepend(petPrefs().visible ? mascotArt(currentOutfit().id) : icon("book"));
  rail.replaceChildren(element("span","nav-label","Учёба"),links,ask);
  const bell=document.getElementById("announcements");
  if(!bell.childElementCount) bell.append(launch(["news"]).querySelector(".glyph"));
  bell.classList.toggle("unread",publicationData.news[0]?.id>seenNews());
}

function switcher(items,initial,choose,label) {
  const container=box("switcher");
  container.setAttribute("role","group");
  container.setAttribute("aria-label",label);
  for(const [key,name,art] of items){
    const option=button(art?"":name,"",()=>{
      choose(key);
      for(const item of container.children) item.setAttribute("aria-pressed",String(item===option));
    });
    if(art){option.append(art);option.title=name;option.setAttribute("aria-label",name);}
    option.setAttribute("aria-pressed",String(key===initial));
    container.append(option);
  }
  return container;
}

function viewTools(grid){
  const list=markup('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h1m4 0h11M4 12h1m4 0h11M4 18h1m4 0h11"/></svg>',"glyph","span");
  const layout=readLocal("sessia.layout","grid")==="list"?"list":"grid";
  grid.dataset.layout=layout;
  return switcher([["grid","Плитки",icon("grid")],["list","Список",list]],layout,mode=>{
    grid.dataset.layout=mode;
    storeLocal("sessia.layout",mode);
  },"Вид предметов");
}

function campusScene(){
  const art=markup(`<svg viewBox="0 0 600 240" aria-hidden="true">
   <defs>
    <pattern id="windows" width="23" height="22" patternUnits="userSpaceOnUse"><path fill="var(--glass)" d="M3 4h15v14H3z"/><path stroke="var(--wall)" d="M10 4v14"/></pattern>
    <g id="tree"><path d="M0 0q-31 13-27 53 3 19 27 19t27-19Q31 13 0 0Z"/><path stroke="var(--branch)" stroke-width="3" fill="none" d="M0 87V21M0 49l-12-12M0 58l16-15"/></g>
    <path id="spark" d="M0-9Q1-1 8 0Q1 1 0 9Q-1 1-8 0Q-1-1 0-9" fill="#fff9cd"/>
   </defs>
   <circle cx="395" cy="111" r="95" fill="#ffefae" opacity=".27"/><circle cx="395" cy="111" r="76" fill="#fff2b0"/>
   <circle class="moon-shade" cx="365" cy="81" r="76"/>
   <g fill="#fff" opacity=".65" class="clouds">
    <path d="M46 109q1-18 25-16 18-51 64-12 33-4 35 15 20-1 26 13zm362-52q4-18 30-17 26-44 66-4 51-6 55 21z"/>
    <path d="M223 145q15-24 36-16 15-46 60-10 34-3 49 26z"/>
   </g>
   <g class="stars"><use href="#spark" x="85" y="52"/><use href="#spark" x="311" y="63"/><use href="#spark" x="491" y="19"/><use href="#spark" x="568" y="56"/><use href="#spark" x="226" y="113"/></g>
   <path d="M0 224q115-89 237-49 57-68 150-37 137-61 213-33v135H0z" fill="var(--hill)"/>
   <g transform="translate(432,73) skewY(-6)">
    <path d="M0 0h109v166H0z" fill="var(--wall)"/><path d="M109 0l44 19v160h-44z" fill="var(--shade)"/>
    <path fill="url(#windows)" d="M7 25h95v129H7z"/><path fill="var(--branch)" d="M-5-3h118v6H-5z"/>
    <text fill="var(--branch)" font-size="16" letter-spacing="3.5" font-weight="830" x="15" y="21">БГУИР</text>
    <path fill="none" stroke="var(--branch)" stroke-width="3" d="M53-3v-33m-7 12h14m-11-6h8"/>
    <path stroke="var(--wall)" stroke-width="6" d="M121 16v128m15-121v128"/>
   </g>
   <path fill="var(--foliage)" d="M104 237q15-35 43-27 30-60 89-24 24-37 69-22 60-40 119 27 54-41 86 5 18-34 90-36v80H104Z"/>
   <g fill="var(--leaf)"><use href="#tree" transform="translate(185 158) scale(.8)"/><use href="#tree" transform="translate(389 143) scale(1.16)"/><use href="#tree" transform="translate(551 114) scale(1.5)"/></g>
   <g fill="var(--autumn)"><use href="#tree" transform="translate(421 171) scale(.86)"/><use href="#tree" transform="translate(589 149) scale(1.1)"/><use href="#tree" transform="translate(218 183) scale(.7)"/></g>
   <path class="plane-trail" d="M100 54C23 120 207 190 195 117S60 168 260 61" fill="none" stroke="var(--branch)" stroke-width="2" stroke-dasharray="5 6" opacity=".65"/>
   <g transform="translate(246 37) rotate(-5)"><path fill="#fff" d="M0 14 67 0 32 41 22 25Z"/><path fill="#c6a9a0" d="m22 25 45-25-47 20-7 15z"/><path fill="#977977" d="M13 35l9-10 4 5z"/></g>
   <path fill="var(--desk)" d="M70 240 600 219v21z"/>
   <g transform="translate(229 197) rotate(-2)">
    <rect x="3" y="21" width="170" height="23" rx="6" fill="#334678"/><path d="M16 26h155v13H16z" fill="#fff3cd"/>
    <path fill="#d7bca9" d="M34 31h137v2H34z"/><path fill="#f5894c" d="M133 27h13v23l-7-5-6 5z"/>
    <rect x="18" y="0" width="142" height="22" rx="5" fill="#d44f36"/><path fill="#fff6d8" d="M20 5h124v12H20z"/>
    <path fill="#dfc5a5" d="M20 9h98v2H20z"/>
   </g>
   <g transform="translate(458 174)"><path d="M38 12h10q23 0 9 18-4 5-18 6" fill="none" stroke="#fdf1d9" stroke-width="7"/><path fill="#fff3d8" d="M0 5h46l-4 39q0 7-7 7H11q-7 0-7-7z"/>
   <ellipse fill="#8a493b" stroke="#fff3d8" stroke-width="4" cx="23" cy="5" rx="22" ry="5"/>
   <path fill="#ec6440" d="M23 39q-17-12-9-17 5-4 9 2 4-6 9-2 8 5-9 17Z"/>
   <path stroke="#fff" opacity=".77" stroke-width="3" stroke-linecap="round" fill="none" d="M19-8q-8-7 0-15t-2-16M31-6q-8-6 0-16"/></g>
  </svg>`,"campus-scene");
  if(petPrefs().visible) art.append(mascotWidget());
  return art;
}

function dashboardBanner() {
  const now=new Date(),hour=now.getHours();
  const greeting=hour<5?"Доброй ночи":hour<12?"Доброе утро":hour<18?"Добрый день":"Добрый вечер";
  const name=accountSession?.profile.name?.split(" ")[0];
  const title=element("h1","",greeting+(name?", "+name:"")+"!");
  const date=now.toLocaleDateString("ru-RU",{weekday:"long",day:"numeric",month:"long"});
  const {count,total}=studyStats(subjects.flatMap(s=>s.topics));
  const recent=topicIndex.get(savedIds("recent")[0]);
  const start=recent ? link("Продолжить","primary","/theory/"+recent.topic.id) : randomTicketButton();
  start.prepend(icon(recent?"book":"dice"));
  if(recent) start.title=shortName(recent.subject)+" · "+ticketLabel(recent.topic);
  const ask=button("Спросить Фкадика","ask-link",()=>openTutor());
  const copy=box("banner-text",element("span","date-line",date),title,
    box("total-study",element("span","","Выучено билетов · "+count+" из "+total),meterLine(count/(total||1)*100)),
    box("banner-buttons",start,ask));
  return box("dashboard-banner",copy,campusScene());
}


function paneGroup(names,panes,key) {
  const active=names.includes(history.state?.[key])?history.state[key]:names[0];
  const change=name=>{
    panes.forEach((pane,index)=>pane.hidden=names[index]!==name);
    history.replaceState({...history.state,[key]:name},"");
  };
  change(active);
  return box("pane-group",switcher(names.map(name=>[name,name]),active,change,"Разделы"),...panes);
}

function subjectHeader(subject,topics,actions) {
  const header=app.querySelector(".page-header");
  const {count,total}=studyStats(topics);
  header.classList.add("subject-head","subject-"+subject.id);
  header.append(meterLine(count,total||1));
  if(actions.childElementCount) header.append(actions);
  header.append(box("cover"));
}

function readingSpace(subject,topic,actions,article) {
  const desk=readerDesk(topic,article);
  const side=element("aside","study-side");
  side.append(actions);
  const sections=[...article?.querySelectorAll("h2,h3")||[]];
  if(sections.length>1){
    const outline=element("details","outline camp-fold");

    outline.append(element("summary","","В билете"));
    for(const node of sections) {
      const jump=button(node.textContent.trim(),"",()=>{
        node.scrollIntoView({block:"start"});
        node.tabIndex=-1;
        node.focus({preventScroll:true});
      });
      outline.append(jump);
    }
    desk.firstElementChild.after(outline);
  }
  const toggle=button("Инструменты","secondary desk-toggle",()=>{
    if(!desk.classList.toggle("expanded")) {
      for(const fold of desk.querySelectorAll("details")) fold.open=false;
    }
    toggle.setAttribute("aria-expanded",String(desk.classList.contains("expanded")));
  });
  toggle.append(icon("down"));
  toggle.setAttribute("aria-expanded","false");
  desk.firstElementChild.querySelector("a").after(toggle);
  for(const fold of desk.querySelectorAll("details")){
    fold.addEventListener("toggle",()=>{
      if(fold.open && !matchMedia("(min-width:1100px)").matches){
        desk.classList.add("expanded");
        toggle.setAttribute("aria-expanded","true");
      }
    });
  }
  side.append(desk);
  const page=box("reading-page");
  if(article) page.append(searchPanel(article),article);
  page.append(neighbours(subject,topic));
  app.append(box("reading-space",side,page));
  return page;
}

function dailyAgenda(root) {
  const today=campus?.today || new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
  const week=box("week");
  const start=(new Date(today).getUTCDay()+6)%7;
  const activity=new Set(campus?.days.map(item=>item.day));
  for(let i=0;i<7;i++){
    const date=dayPlus(today,i-start);
    const day=box("week-day",element("span","",["Пн","Вт","Ср","Чт","Пт","Сб","Вс"][i]),element("strong","",Number(date.slice(-2))));
    if(date===today) day.setAttribute("aria-current","date");
    if(activity.has(date)) {day.classList.add("studied");day.title="Была учебная активность";}
    week.append(day);
  }
  const month=new Date(today).toLocaleDateString("ru-RU",{day:"numeric",month:"long",timeZone:"UTC"});
  const tasks=column();
  if(campus){
    const exam=campus.exams.find(e=>e.stage<2);
    if(exam) tasks.append(link("Продолжить экзамен · "+(topicIndex.get(exam.topic)?.topic.title||"Открыть"),"camp-link","/oral/"+exam.id));
    for(const s of subjects){
      const p=hubValue("plan:"+s.id);
      if(!p) continue;
      const {caption,take,todo}=schedule(s,p);
      tasks.append(link(shortName(s)+" · "+caption,"camp-link","/plan/"+s.id));
      if(take && todo[0]) tasks.append(ticketRow({subject:s,topic:todo[0]},true));
    }
    if(!tasks.childElementCount) tasks.append(smallCopy("Укажите дату экзамена, чтобы распределить билеты по дням."),link("Составить план","primary","/plan"));
  } else tasks.append(smallCopy("Войдите, чтобы составить план, сохранять конспекты и следить за прогрессом."),link("Войти в аккаунт","primary","/profile"));
  const agenda=sheet(subhead("Сегодня, "+month),week,tasks);
  const facts=campus?levelPanel():sheet(subhead("С чего начать"),link("Открыть предметы","camp-link","/"),link("Попробовать тренировку","camp-link","/practice"));
  root.append(box("agenda-grid",agenda,facts),subhead("Подготовка"),launch(["plan","oral","duel","listen"]),
    subhead("Мои материалы и результаты"),launch(["notebook","insights","awards","pet","news",...(adminVerified?["studio"]:[])]));
}
