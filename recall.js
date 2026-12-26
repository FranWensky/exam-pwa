"use strict";

const statusNames={fresh:"Не открывал",review:"Повторить",done:"Выучено"};
function reviewIds(){
  return new Set([...savedIds("opened"),...savedIds("recent")]);
}
function trackOpening(topic){
  const opened=reviewIds();
  opened.add(topic.id);
  storeLocal(listKey("opened"),[...opened]);
}
function studyState(id,known=learnedTickets(),seen=reviewIds()){
  return known.has(id)?"done":seen.has(id)?"review":"fresh";
}
function statusLabel(key){
  return element("span","state state-"+key,statusNames[key]);
}

function arrowButton(direction,action){
  const control=button("","icon-button step-"+direction,action);
  control.append(icon("back"));
  control.title=direction==="prev"?"Назад (←)":"Далее (→)";
  control.setAttribute("aria-label",control.title);
  return control;
}

function recallControls(subject,topic,article,page){
  const pref=listKey("recall");
  const mode=element("label","recall-mode");
  const check=element("input");
  check.type="checkbox";
  check.checked=readLocal(pref,false)===true;
  mode.append(check,element("span","","Скрывать ответы"));
  const at=subject.topics.indexOf(topic);
  const step=i=>{const target=subject.topics[at+i];if(target)location.hash="/theory/"+target.id;};
  const prev=arrowButton("prev",()=>step(-1)), next=arrowButton("next",()=>step(1));
  prev.disabled=at<=0;
  next.disabled=at>=subject.topics.length-1;
  const toggle=button("","secondary reveal",()=>show(article.hidden));
  const recall=box("recall-bar",prev,toggle,next);
  const prompt=button("","recall-prompt",()=>show(true));
  const reveal=element("span","primary","Показать ответ");
  reveal.append(element("kbd","","Пробел"));
  prompt.append(icon("cards"),element("strong","","Вспомни ответ по памяти"),reveal);
  const rating=ticketProgressButton(topic);
  const nav=box("recall-nav",recall,rating);
  const options=box("recall-options",mode,element("span","shortcut-hint","← →  Билеты   ·   Пробел  Ответ"));
  const search=page.querySelector(".search-panel");
  const outline=app.querySelector(".study-side .outline");
  article.id="ticket-answer";
  for(const control of [toggle,prompt])control.setAttribute("aria-controls",article.id);
  page.prepend(options,nav,prompt);
  function show(visible){
    const wasHidden=article.hidden;
    article.hidden=!visible;
    prompt.hidden=visible;
    search.hidden=!visible;
    if(outline)outline.hidden=!visible;
    toggle.textContent=visible?"Скрыть ответ":"Открыть ответ";
    toggle.setAttribute("aria-expanded",String(visible));
    if(wasHidden!==article.hidden&&nav.getBoundingClientRect().top<0)options.scrollIntoView({block:"start"});
  }
  check.addEventListener("change",()=>{
    storeLocal(pref,check.checked);
    show(!check.checked);
  });
  show(!check.checked);
}

// Navigate the remaining cards without silently grading them.
function deckSteps(session,card){
  function move(direction){
    if(session.queue.length<2)return;
    if(direction>0)session.queue.push(session.queue.shift());
    else session.queue.unshift(session.queue.pop());
    session.flipped=false;
    renderCard();
    window.scrollTo(0,0);
  }
  const prev=arrowButton("prev",()=>move(-1)),next=arrowButton("next",()=>move(1));
  prev.disabled=next.disabled=session.queue.length<2;
  card.after(box("deck-steps",prev,element("span","muted","Нажми на карточку или пробел"),next));
}
document.addEventListener("keydown",event=>{
  if(event.defaultPrevented||event.repeat||event.isComposing||event.altKey||event.metaKey||event.ctrlKey||
    document.querySelector("dialog[open], [aria-modal=true]")||event.target.isContentEditable||
    event.target.closest("input,textarea,select,audio,video,[role=slider]"))return;
  const train=app.dataset.page==="train";
  if(!train&&app.dataset.page!=="theory")return;
  const space=event.code==="Space"||event.key===" ";
  let target;
  if(space){
    if(event.target.closest("button,a,summary,[role=button]"))return;
    target=app.querySelector(train?".flip-card":".reveal");
  }else if(event.key==="ArrowLeft"||event.key==="ArrowRight"){
    if(event.shiftKey||!getSelection().isCollapsed||event.target.closest(".code-block,.comparison-table"))return;
    target=app.querySelector(event.key==="ArrowLeft"?".step-prev":".step-next");
  }
  if(target&&!target.disabled){event.preventDefault();target.click();}
});
