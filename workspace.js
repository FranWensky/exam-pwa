"use strict";

function deskNav(view) {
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

function progressOverview(){
  const stats={done:0,review:0,fresh:0};
  const known=learnedTickets(),seen=reviewIds();
  for(const id of topicIndex.keys())stats[studyState(id,known,seen)]++;
  const percent=topicIndex.size?Math.round(stats.done*100/topicIndex.size):0;
  const chart=box("progress-chart",element("strong","",percent+"%"));
  const ring=markup('<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="44"/><circle class="value" cx="50" cy="50" r="44" pathLength="100"/></svg>',"circle-art");
  ring.querySelector(".value").style.strokeDashoffset=100-percent;
  chart.prepend(ring);
  const legend=box("legend");
  for(const key of ["done","review","fresh"]){
    const row=button("","legend-item",()=>{location.hash="/progress/"+key;});
    row.append(statusLabel(key),element("strong","",stats[key]));
    legend.append(row);
  }
  const heading=link("Общий прогресс","stats-title","/insights");
  heading.append(icon("back"));
  return box("readiness",heading,box("stats-body",chart,legend));
}

function progressList(key) {
  if(!Object.hasOwn(statusNames,key))return unavailable();
  const seen=reviewIds(),known=learnedTickets(),list=box("tickets");
  heading(statusNames[key],"/","Предметы");
  for(const [id,entry] of topicIndex)if(studyState(id,known,seen)===key)list.append(ticketRow(entry,true));
  app.append(list.children.length?list:element("p","empty","В этой группе пока нет билетов."));
}

function renderHeader(view){
  const slot=document.getElementById("search-slot");
  slot.replaceChildren();
  const search=button("","icon-button",commandSearch);
  search.setAttribute("aria-label","Поиск по билетам");search.title="Поиск · Ctrl / ⌘ K";search.append(icon("search"));slot.append(search);
  const profile=document.getElementById("profile-link");
  const name=accountSession?.profile.name||accountSession?.profile.login;
  profile.replaceChildren(name?element("span","avatar",name[0].toUpperCase()):icon("user"),element("span","",name||"Профиль"));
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
  if(article)desk.append(resources(topic),quickReference(topic,article));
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

function dailyAgenda(root){focusDay(root);}
