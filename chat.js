"use strict";

let tutorSession, tutorGuide;
function resetTutor(preserve=false) {
  if(!preserve) tutorWorkspace={chosen:"",drafts:new Map()};
  const prior = tutorSession;
  tutorSession = null;
  prior?.dialog.close();
  prior?.dialog.remove();
}
window.addEventListener("storage", event => {
  if (event.key === null || (event.key === accountKey && readLocal(accountKey,null)?.token !== accountSession?.token)) resetTutor();
});
window.addEventListener("hashchange", () => tutorSession?.dialog.close());

function tutorButton(topic) {
  const ask = button("Фкадик","text-button tutor-entry",()=>openTutor(topic));
  ask.setAttribute("aria-label","Спросить Фкадика об этом билете");
  ask.prepend(mascotArt(currentOutfit().id));
  return ask;
}

function tutorText(value) {
  const copy = element("div","tutor-copy");
  // Only text nodes, emphasis, code and restricted MathML. No model HTML or links.
  const parts = value.split(/(```[\s\S]*?```|`[^`\n]+`|\*\*[^*\n]+\*\*|\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]|\$\$[\s\S]*?\$\$|\$[^$\n]+\$)/g);
  parts.forEach((s,i) => {
    if (!(i%2)) copy.append(s);
    else if (s.startsWith("```")) copy.append(element("pre","",s.slice(3,-3).replace(/^[\w#+.-]*\n/,"").trimEnd()));
    else if (s.startsWith("`")) copy.append(element("code","",s.slice(1,-1)));
    else if (s.startsWith("**")) copy.append(element("strong","",s.slice(2,-2)));
    else {
      const block = s.startsWith("\\[") || s.startsWith("$$");
      const size = block || s.startsWith("\\") ? 2 : 1;
      const tex = s.slice(size,-size);
      const target = element("span",block ? "tutor-math" : "",tex);
      copy.append(target);
      if (tex.length>480 || /\\(?:def|gdef|let|newcommand|renewcommand|href|url|includegraphics|html|class|style|require|unicode|color|rule|space|kern)/i.test(tex)) return;
      import("./katex.min.js").then(()=>{
        window.katex.render(tex,target,{output:"mathml",displayMode:block,trust:false,
          strict:"error",throwOnError:true,maxSize:6,maxExpand:120});
      }).catch(()=>{target.textContent=tex;});
    }
  });
  return copy;
}

function openTutor(topic,preferred) {
  const id = topic?.id || "";
  if (preferred===undefined && tutorSession?.id===id && tutorSession.connected===navigator.onLine) {
    tutorSession.dialog.showModal();
    schedulePresence();
    tutorSession.refresh();
    return;
  }
  if(preferred!==undefined) tutorWorkspace.chosen=preferred;
  resetTutor(true);
  const dialog = element("dialog","tutor");
  const session = tutorSession = {id,dialog,connected:navigator.onLine};
  const online = () => Boolean(accountSession && accountApi && navigator.onLine);
  const token=accountSession?.token;
  const startedOnline = online();
  dialog.setAttribute("aria-label","Фкадик · Помощь с билетами");
  const head = element("header","tutor-head");
  const face = button("","mascot-pet",()=>{
    if (!busy) addMessage(mascotLine());
  });
  face.title = "Что скажешь, Фкадик?";
  face.setAttribute("aria-label",face.title);
  face.append(mascotArt(currentOutfit().id));
  const name = element("div","tutor-name");
  name.append(element("strong","","Фкадик"),element("small","",id ?
    shortName(topicIndex.get(id).subject)+" · "+ticketLabel(topic) : "Все билеты · "+topicIndex.size));
  const fresh = button(startedOnline ? "Очистить" : "Сначала","text-button",()=>{
    if(!startedOnline || !newest) {resetTutor();openTutor(topic);return;}
    confirmBar.hidden=!confirmBar.hidden;
    if(!confirmBar.hidden) cancel.focus();
  });
  fresh.title = "Очистить диалог";
  const close = button("×","icon-button",()=>dialog.close());
  close.setAttribute("aria-label","Закрыть чат");
  head.append(face,name);
  if(!startedOnline) head.append(fresh);
  head.append(close);

  const feed = element("section","tutor-feed");
  feed.setAttribute("role","log");
  feed.setAttribute("aria-label","Диалог с Фкадиком");
  const form = element("form","tutor-form");
  const compose = element("div","tutor-compose");
  const field = element("textarea");
  field.maxLength=600;
  field.rows=1;
  field.placeholder="Вопрос по билетам…";
  field.setAttribute("aria-label","Вопрос по билетам");
  const send = element("button","tutor-send","↑");
  send.type="submit";
  send.setAttribute("aria-label","Отправить вопрос");
  send.disabled=true;
  const privacy = element("small","tutor-privacy");
  let aiAvailable=false;
  function mode() {
    aiAvailable=startedOnline && online();
    privacy.textContent=aiAvailable ?
      "История хранится в аккаунте. Cloudflare Workers AI видит вопрос, прошлый обмен и выдержки. Не указывай личные данные." :
      "Поиск на устройстве. Вопросы не отправляются.";
  }
  mode();
  compose.append(field,send);
  form.append(compose,privacy);
  const syncBar=element("div","tutor-status");
  const syncLabel=element("span","","Загружаю переписку…");
  syncLabel.setAttribute("role","status");
  const refresh=button("Обновить","",()=>sync());
  const confirmBar=element("div","tutor-confirm");
  confirmBar.hidden=true;
  const cancel=button("Отмена","secondary",()=>{confirmBar.hidden=true;fresh.focus();});
  const erase=button("Удалить","primary",clear);
  confirmBar.append(element("strong","","Очистить сообщения этого чата на всех устройствах?"),cancel,erase);
  syncBar.append(syncLabel,refresh);
  const older=button("Показать предыдущие сообщения","tutor-older",()=>sync(true));
  older.hidden=true;
  feed.prepend(older);
  const controls=element("div","tutor-controls");
  if (startedOnline) controls.append(syncBar,confirmBar);
  let threads;
  if(startedOnline) {
    dialog.classList.add("with-threads");
    name.lastChild.prepend("Фкадик · ");
    threads=threadPanel({
      dialog,token,current:()=>current(),title:name.firstChild,
      refresh:()=>sync(),
      choose:(key,removed=false)=>{
        if(!current()) return;
        if(!removed && threads.key) tutorWorkspace.drafts.set(threads.key,field.value);
        if(dialog.open) openTutor(topic,key);
        else {tutorWorkspace.chosen=key;resetTutor(true);}
      },
      clear:()=>fresh.click()
    });
    head.prepend(threads.open);
    close.before(threads.quick);
    dialog.append(threads.panel);
  }
  dialog.append(head,controls,feed,form);
  document.body.append(dialog);

  let busy=false, previous="", previousId="";
  let revision=null, oldest=0, newest=0, cursor=0, polling, clearing=false;
  const seen=new Map();
  const current=()=>session===tutorSession && token===accountSession?.token;
  const timestamp=new Intl.DateTimeFormat("ru",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"});
  function updateButtons() {
    send.disabled=busy || clearing || !field.value.trim();
    fresh.disabled=busy || clearing || (startedOnline && !newest && !feed.querySelector(".tutor-mine"));
    refresh.disabled=older.disabled=busy || clearing || Boolean(polling);
    erase.disabled=clearing || busy || Boolean(polling);
  }
  function status(text,problem=false) {
    syncLabel.textContent=text;
    syncBar.classList.toggle("problem",problem);
  }
  function synced() {
    status(accountSession?.profile?.admin ? "Чат в аккаунте · без личного лимита" : newest ? "Сохранено в аккаунте" : "Чат сохраняется в аккаунте");
  }
  function context(row) {
    previous="";
    previousId="";
    if(!row || (id && row.topic!==id) || row.kind==="clarify") return;
    previousId=row.sources[0] || "";
    if(row.kind==="answer") previous=(row.question.slice(0,180)+"\n"+row.answer).slice(0,640);
  }
  function drawReply(item,row,reason="") {
    item.replaceChildren();
    if (row.kind==="answer") item.append(element("small","tutor-kind","Ответ ИИ"),tutorText(row.answer));
    else if (row.kind==="clarify") item.append(element("div","tutor-copy",row.answer));
    else {
      if(reason) item.append(element("p","muted",reason));
      item.append(element("small","tutor-kind","Выдержка из материалов"),element("div","tutor-copy",row.answer));
    }
    for(const key of row.sources) {
      const doc=tutorGuide?.byId.get(key);
      if(doc?.note) item.append(element("small","tutor-note",doc.label+" · "+doc.note));
    }
    showSources(item,row.sources);
  }
  function record(row,pair) {
    if(seen.has(row.id)) return;
    const label=element("small","tutor-date",timestamp.format(row.created));
    const ticket=topicIndex.get(row.topic);
    if(ticket) label.append(" · "+shortName(ticket.subject)+" · "+ticketLabel(ticket.topic));
    if(pair) pair.before(label);
    else {
      const mine=element("div","tutor-msg tutor-mine",row.question);
      const response=element("div","tutor-msg");
      drawReply(response,row);
      let next=null;
      for(const [key,node] of seen) if(key>row.id && (!next || key<next.key)) next={key,node};
      const anchor=next?.node || (welcome.isConnected ? welcome : null);
      for(const part of [label,mine,response]) feed.insertBefore(part,anchor);
    }
    seen.set(row.id,label);
    if (!oldest || row.id<oldest) oldest=row.id;
    if (row.id>newest) {
      confirmBar.hidden=true;
      newest=row.id;
      context(row);
    }
  }
  function restart(nextRevision) {
    seen.clear();
    oldest=newest=cursor=0;
    revision=nextRevision;
    context(null);
    older.hidden=confirmBar.hidden=true;
    welcome.append(prompts);
    feed.replaceChildren(older,welcome);
  }
  async function readPages(back) {
    const nearEnd=feed.scrollHeight-feed.scrollTop-feed.clientHeight<70;
    const initial=!newest;
    const anchor=seen.get(oldest);
    const top=anchor?.getBoundingClientRect().top;
    const {makeGuide}=await import("./guide.js");
    if(!current()) return;
    tutorGuide ??= makeGuide(subjects);
    if(!back) await threads.load();
    if(!current()) return;
    if(!threads.ready) return;
    if(revision===null && !field.value && threads.key) {
      field.value=tutorWorkspace.drafts.get(threads.key) || "";
      resize();
    }
    if(!threads.key) {revision=0;synced();return;}
    for(let page=0;page<6;page++) {
      const query=back ? "?before="+oldest : cursor ? "?after="+cursor : "";
      const result=await requestAccount("/assistant/history?chat="+threads.key+(query ? "&"+query.slice(1) : ""),{token});
      if(!current()) return;
      if(revision!==null && revision!==result.revision) {
        restart(result.revision);
        back=false;
        if(query) continue;
      }
      revision=result.revision;
      if(back || !cursor) older.hidden=!result.more;
      if(!back && result.items.length && (newest || !id || result.items.at(-1).topic===id)) welcome.remove();
      for(const row of result.items) {
        record(row);
        if(!back) cursor=row.id;
      }
      if(back || !query || !result.more) break;
    }
    if(back && anchor?.isConnected) feed.scrollTop+=anchor.getBoundingClientRect().top-top;
    else if(initial || nearEnd) feed.scrollTop=feed.scrollHeight;
    synced();
  }
  function sync(back=false) {
    if(polling) return polling;
    if(!current() || !startedOnline || busy || clearing || !dialog.open) return;
    mode();
    if(!online()) {
      status("Нет сети · только на устройстве",true);
      return;
    }
    if(back || revision===null) status("Загружаю переписку…");
    polling=readPages(back).catch(error=>{
      if(!current()) return;
      if(error.status===401) {
        threads.forget();
        restart(null);
        status("Для синхронизации войди снова",true);
      } else status("Не удалось обновить чат",true);
    }).finally(()=>{polling=null;updateButtons();});
    updateButtons();
    return polling;
  }
  session.refresh=()=>sync();
  async function clear() {
    if(!current() || busy || clearing || polling) return;
    clearing=true;
    confirmBar.hidden=true;
    updateButtons();
    try {
      status("Удаляю переписку…");
      const result=await requestAccount("/assistant/history",{method:"PUT",token,data:{chat:threads.key,revision,lastId:newest}});
      if(!current()) return;
      restart(result.revision);
      await threads.load();
      synced();
    } catch(error) {
      if(!current()) return;
      status(error.status===409 ? "Чат изменился. Сначала обнови его." : "Не удалось удалить переписку",true);
    } finally {clearing=false;updateButtons();}
  }
  function addMessage(text,cls="") {
    const item=element("div","tutor-msg "+cls,text);
    feed.append(item);
    if(!startedOnline && feed.children.length>25) feed.querySelector(".tutor-msg")?.remove();
    feed.scrollTop=feed.scrollHeight;
    return item;
  }
  function showSources(item,ids) {
    const group=element("div","tutor-sources");
    for (const key of ids) {
      const entry=topicIndex.get(key);
      if (!entry) continue;
      const ref=link(shortName(entry.subject)+" · "+ticketLabel(entry.topic)+" ↗","", "/theory/"+entry.topic.id);
      ref.title=topicTitle(entry.topic);
      ref.addEventListener("click",()=>dialog.close());
      group.append(ref);
    }
    item.append(group);
  }
  function resize() {
    field.style.height="auto";
    field.style.height=Math.min(105,field.scrollHeight)+"px";
    updateButtons();
  }
  field.addEventListener("input",resize);
  field.addEventListener("keydown",event=>{
    if(event.key==="Enter" && !event.shiftKey && !event.isComposing && !matchMedia("(pointer:coarse)").matches) {
      event.preventDefault();
      if(!send.disabled) form.requestSubmit();
    }
  });
  form.addEventListener("submit",event=>{event.preventDefault();ask(field.value.trim());});
  dialog.addEventListener("click",event=>{if(event.target===dialog)dialog.close();});

  const welcome = addMessage(undefined,"tutor-welcome");
  if(petPrefs().visible) welcome.append(mascotArt(currentOutfit().id));
  welcome.append(element("h2","",id ? topicTitle(topic) : "Что разберём?"));
  welcome.append(element("p","", online() ? (id ?
    "Я вижу этот билет. Могу объяснить его на примере или задать вопрос как на экзамене." :
    "Назови тему или укажи предмет и номер билета. Я объясню главное и покажу, где почитать подробнее.") :
    "Найду нужный фрагмент в конспектах и карточках. Для объяснений и проверки знаний нужен вход и интернет."));
  if (!accountSession && accountApi) welcome.append(link("Войти для ответов ИИ →","tutor-login","/profile"));
  const prompts=element("div","tutor-prompts");
  const variants = id ? (online() ? ["Объясни проще","Приведи пример","Проверь меня"] : ["Покажи конспект"]) :
    ["Как работает метод Гаусса?", "Матанализ, билет 28", "Циклы в C#"];
  for (const suggestion of variants) prompts.append(button(suggestion,"",()=>ask(suggestion)));
  welcome.append(prompts);
  dialog.addEventListener("close",schedulePresence);
  dialog.showModal();
  schedulePresence();
  face.blur();
  feed.scrollTop=0;
  updateButtons();
  sync();

  async function ask(question) {
    if (busy || clearing || !question || !current()) return;
    if (polling) {
      await polling;
      if (busy || clearing || !current() || !dialog.open) return;
    }
    busy=true;
    const remote=aiAvailable && online() && revision!==null && threads?.ready;
    mode();
    confirmBar.hidden=true;
    welcome.remove();
    field.value="";
    if(threads?.key) tutorWorkspace.drafts.delete(threads.key);
    resize();
    const mine=addMessage(question,"tutor-mine");
    const item=addMessage(remote?"Читаю билеты и готовлю ответ…":"Ищу в билетах…","tutor-wait");
    let conflict=false;
    try {
      const {makeGuide,lookup,hasSecret}=await import("./guide.js");
      if(!current()) return;
      if(hasSecret(question)){
        item.textContent="Похоже, в вопросе есть пароль или ключ. Убери его и задай вопрос заново. Ничего не отправлено.";
        mine.textContent="Сообщение скрыто";
        return;
      }
      tutorGuide ??= makeGuide(subjects);
      let reply,reason="";
      if(remote) {
        const chat=await threads.ensure();
        if(!current()) return;
        const data={question,topic:id,previousId,previous,revision,chat};
        if(new TextEncoder().encode(JSON.stringify(data)).length>4096) data.previous="";
        status("Жду ответа Фкадика…");
        try {
          reply=await requestAccount("/assistant",{method:"POST",data,token});
          if(!current()) return;
          if(reply.kind==="limit") reason="Общая квота ИИ на сегодня закончилась.";
          else if(reply.kind==="fallback") reason="Не удалось получить полный ответ ИИ.";
        } catch(error) {
          if(!current()) return;
          if(error.status===409) {
            conflict=true;
            field.value=question;
            return;
          }
          if(error.status===401) {threads.forget();restart(null);status("Войди снова для синхронизации",true);return;}
          reason=error.status===429 ? "Достигнут лимит запросов. Попробуй позже." : "ИИ сейчас недоступен.";
          status("Проверь синхронизацию чата",true);
        }
      }
      if(reply?.id) {
        const row={...reply,answer:reply.answer ?? reply.excerpt,question,topic:id};
        drawReply(item,row,reason);
        record(row,mine);
        synced();
        threads.load().catch(()=>{if(current())status("Обнови список чатов",true);});
      } else {
        const {matches,clarify}=lookup(tutorGuide,question,id,previousId);
        const text=matches[0]?.text || "";
        const local={kind:clarify?"clarify":"fallback",sources:matches.map(m=>m.id),
          answer:clarify || (text.length>640 ? text.slice(0,640).trimEnd()+"…" : text)};
        drawReply(item,local,reason);
        if(startedOnline) item.append(element("small","tutor-note","Локальный поиск · только в этой вкладке"));
        else if(!clarify) previousId=local.sources[0];
      }
    } catch {
      item.textContent="Не удалось загрузить материалы. Обнови страницу при подключении к сети.";
    } finally {
      item.classList.remove("tutor-wait");
      busy=false;
      resize();
      mode();
      if(conflict) {
        mine.remove();item.remove();
        await sync();
        if(current()) status("Чат обновился. Отправь вопрос ещё раз.",true);
      } else if(item.isConnected) feed.scrollTop=Math.min(feed.scrollHeight,item.offsetTop-16);
    }
  }
}

function refreshTutor() {
  if(!document.hidden && tutorSession?.dialog.open) tutorSession.refresh();
}
window.addEventListener("online",refreshTutor);
window.addEventListener("offline",refreshTutor);
document.addEventListener("visibilitychange",refreshTutor);
setInterval(refreshTutor,20000);
