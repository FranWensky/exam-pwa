"use strict";

let tutorSession, tutorGuide;
function resetTutor() {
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

function openTutor(topic) {
  const id = topic?.id || "";
  if (tutorSession?.id===id && tutorSession.connected===navigator.onLine) {
    tutorSession.dialog.showModal();
    return;
  }
  resetTutor();
  const dialog = element("dialog","tutor");
  const session = tutorSession = {id,dialog,connected:navigator.onLine};
  const online = () => Boolean(accountSession && accountApi && navigator.onLine);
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
  const fresh = button("Сначала","text-button",()=>{resetTutor();openTutor(topic);});
  fresh.title = "Очистить диалог";
  const close = button("×","icon-button",()=>dialog.close());
  close.setAttribute("aria-label","Закрыть чат");
  head.append(face,name,fresh,close);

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
      "Cloudflare Workers AI получит вопрос, прошлую реплику с ответом и выдержки. Не вводи личные данные. Сверяй ответы с билетами." :
      "Поиск на устройстве. Вопросы не отправляются.";
  }
  mode();
  compose.append(field,send);
  form.append(compose,privacy);
  dialog.append(head,feed,form);
  document.body.append(dialog);

  let busy=false, previous="", previousId="";
  function addMessage(text,cls="") {
    const item=element("div","tutor-msg "+cls,text);
    feed.append(item);
    while(feed.children.length>24) feed.firstChild.remove();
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
    send.disabled=busy || !field.value.trim();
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
  dialog.showModal();
  face.blur();
  feed.scrollTop=0;

  async function ask(question) {
    if (busy || !question || session!==tutorSession) return;
    busy=true;
    const remote=aiAvailable && online();
    mode();
    send.disabled=true;
    prompts.remove();
    field.value="";
    resize();
    addMessage(question,"tutor-mine");
    const item=addMessage(remote?"Читаю билеты и готовлю ответ…":"Ищу в билетах…","tutor-wait");
    try {
      const {makeGuide,lookup,hasSecret}=await import("./guide.js");
      if(session!==tutorSession) return;
      if(hasSecret(question)){
        item.textContent="Похоже, в вопросе есть пароль или ключ. Убери его и задай вопрос заново. Ничего не отправлено.";
        item.previousElementSibling.textContent="Сообщение скрыто";
        return;
      }
      tutorGuide ??= makeGuide(subjects);
      const {matches,clarify}=lookup(tutorGuide,question,id,previousId);
      const ids=matches.map(m=>m.id);
      if(clarify){
        item.textContent=clarify;
        showSources(item,ids);
        return;
      }
      let reply,reason="";
      if(remote) {
        const data={question,topic:id,previousId,previous};
        if(new TextEncoder().encode(JSON.stringify(data)).length>4096) data.previous="";
        try {
          reply=await requestAccount("/assistant",{method:"POST",data,token:accountSession.token});
          if(session!==tutorSession) return;
          if(reply.kind==="limit") reason="Общая квота ИИ на сегодня закончилась.";
          else if(reply.kind!=="answer") reason="Не удалось получить полный ответ ИИ.";
        } catch(error) {
          reason=error.status===429 ? "Достигнут лимит запросов. Попробуй позже." :
            error.status===401 ? "Войди снова для ответов ИИ." : "ИИ сейчас недоступен.";
        }
      }
      item.replaceChildren();
      const generated=reply?.kind==="answer";
      const keys=generated ? reply.sources : ids;
      previousId=keys[0];
      if(generated) {
        item.append(element("small","tutor-kind","Ответ ИИ"),tutorText(reply.answer));
        previous=(question.slice(0,180)+"\n"+reply.answer).slice(0,640);
      } else {
        previous="";
        if(reason) item.append(element("p","muted",reason));
        item.append(element("small","tutor-kind","Выдержка из материалов"));
        const text=matches[0].text;
        item.append(element("div","tutor-copy",text.length>640 ? text.slice(0,640).trimEnd()+"…" : text));
      }
      for(const key of keys) {
        const doc=tutorGuide.byId.get(key);
        if(doc?.note) item.append(element("small","tutor-note",doc.label+" · "+doc.note));
      }
      showSources(item,keys);
    } catch {
      item.textContent="Не удалось загрузить материалы. Обнови страницу при подключении к сети.";
    } finally {
      item.classList.remove("tutor-wait");
      busy=false;
      resize();
      mode();
      feed.scrollTop=Math.min(feed.scrollHeight,item.offsetTop-16);
    }
  }
}
