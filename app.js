"use strict";

const app = document.getElementById("app");
const themeButton = document.getElementById("theme");
const darkMedia = matchMedia("(prefers-color-scheme: dark)");
const customKey = "sessia.cards.v1";
const answerLabels = { missing: "Нет ответа в исходнике", partial: "Неполный ответ в исходнике" };
const formatting = document.createElement("template");
let subjects = [];
let topicIndex = new Map();
let custom = {};
let training = null;
let offlineMessage = "Офлайн-копия загружается…";

function element(tag, className = "", text) {
  const result = document.createElement(tag);
  if (className) result.className = className;
  if (text !== undefined) result.textContent = text;
  return result;
}

function button(text, className, action) {
  const result = element("button", className, text);
  result.type = "button";
  result.addEventListener("click", action);
  return result;
}

function link(text, className, path) {
  const result = element("a", className, text);
  result.href = "#" + path;
  return result;
}

function setTheme(value, persist = false) {
  document.documentElement.dataset.theme = value;
  document.querySelector('meta[name="theme-color"]').content = value === "dark" ? "#141e22" : "#faf8f3";
  themeButton.replaceChildren(icon(value === "dark" ? "sun" : "moon"));
  themeButton.setAttribute("aria-label", value === "dark" ? "Включить светлую тему" : "Включить тёмную тему");
  if (persist) {
    syncPreferences();
    try { localStorage.setItem("sessia.theme", value); } catch {}
  }
}

function toggleTheme() {
  setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark", true);
}

setTheme(document.documentElement.dataset.theme || (darkMedia.matches ? "dark" : "light"));
themeButton.addEventListener("click", toggleTheme);

function heading(title, backPath, backTitle, subtitle) {
  if (backPath) { const back = link(backTitle, "back", backPath); back.prepend(icon("back")); app.append(back); }
  const header = element("header", "page-header");
  header.append(element("h1", "", title));
  if (subtitle) header.append(element("p", "", subtitle));
  app.append(header);
}

function plural(count, forms) {
  const form = new Intl.PluralRules("ru").select(count);
  return `${count} ${forms[{ one: 0, few: 1, many: 2 }[form] ?? 2]}`;
}

function cardCount(count) {
  return plural(count, ["карточка", "карточки", "карточек"]);
}

function topicCount(subject, count) {
  return plural(count, subject.sections.length ? ["тема", "темы", "тем"] : ["билет", "билета", "билетов"]);
}

function topicPath(subject, topic) {
  return topic.section ? `/subject/${subject.id}/${topic.section}` : `/subject/${subject.id}`;
}

function cardTotal(topics) {
  return topics.reduce((total, topic) => total + topic.cards.length + (custom[topic.id]?.length || 0), 0);
}

function withCardCount(label, topics) {
  const count = cardTotal(topics);
  return count ? `${label} · ${cardCount(count)}` : label;
}

function trainingLink(label, scope, id) {
  const anchor = link(label, "primary", `/train/${scope}/${id}`);
  anchor.addEventListener("click", () => { training = null; });
  return anchor;
}

function icon(name) {
  const paths = {
    day:'M6 4.5h12a3 3 0 0 1 3 3V18a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V7.5a3 3 0 0 1 3-3M8 2.5v4m8-4v4M3 10h18M8.5 15l2.2 2.2 4.8-4.8',
    grid:'M4 3h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zm11 0h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM4 14h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1zm11 0h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1z',
    cards:'M5 10h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zM5 6.5h14M8 3h8',
    bookmark:'M5 5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-7-4.5L5 21z',
    user:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4.5 21v-1a6 5 0 0 1 6-5h3a6 5 0 0 1 6 5v1',
    moon:'M20.9 13A9 9 0 0 1 11 3a9 9 0 1 0 9.9 10z',
    sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
    book:'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
    search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0M16 16l5 5',
    check:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M8 12l3 3 5-6',
    dice:'M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3ZM8 8h.4v.4H8zM15.6 8h.4v.4h-.4zM8 16h.4v-.4H8zM15.6 16h.4v-.4h-.4zM11.8 12h.4v.4h-.4z',
    back:'m14 6-6 6 6 6', up:'m6 15 6-6 6 6', down:'m6 9 6 6 6-6'
  };
  return markup('<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[name]+'"/></svg>', 'glyph','span');
}

function subjectName(s) {
  return s.publicTitle || ({1:"Математический анализ", 2:"Линейная алгебра и аналитическая геометрия", 4:"ОКПрог"})[s.id] || s.title;
}
function shortName(s) {
  return s.publicTitle || ({1:"Матанализ",2:"ЛАиАГ",3:"ОАиП",4:"ОКПрог"})[s.id] || s.title;
}
function ticketLabel(topic) { return topic.title.split(".")[0]; }
function topicTitle(topic) { return topic.title.replace(/^Билет № \d+\.\s*/,""); }
function bookmarkButton(topic, full = false) {
  const control = button("", full ? "secondary bookmark" : "icon-button bookmark", () => {
    const ids = savedIds("saved");
    changeLists([["saved",topic.id,!ids.includes(topic.id)]]);
    if (app.dataset.page === "saved") render(true);
    else update();
  });
  function update() {
    const on = savedIds("saved").includes(topic.id);
    control.replaceChildren(icon("bookmark"));
    if (full) control.append(on ? "В закладках" : "В закладки");
    control.title = on ? "Убрать из закладок" : "Добавить в закладки";
    control.setAttribute("aria-label",control.title+" · "+ticketLabel(topic));
    control.setAttribute("aria-pressed",String(on));
  }
  control.addEventListener("sync", update);
  update();
  return control;
}

function ticketRow({subject,topic}, mixed = false) {
  const row = element("div", "ticket-row subject-"+subject.id);
  const a = link("", "ticket", "/theory/"+topic.id);
  const meta = element("span","row-meta");
  const number=element("span","ticket-index",ticketLabel(topic).match(/\d+/)?.[0].padStart(2,"0") || "•");
  number.setAttribute("aria-label",ticketLabel(topic));
  if (mixed) meta.append(element("span","",shortName(subject)));
  if (learnedTickets().has(topic.id)) meta.append(element("span","done","Выучено"));
  if (answerLabels[topic.answerStatus]) meta.append(element("span","answer-"+topic.answerStatus,answerLabels[topic.answerStatus]));
  const cards = cardTotal([topic]);
  if (cards) meta.append(element("span","",cardCount(cards)));
  a.append(number,box("ticket-copy",element("span","row-title",topicTitle(topic)),meta));
  row.append(a, bookmarkButton(topic));
  return row;
}

function neighbours(subject, topic) {
  const nav = element("div","neighbours");
  const i = subject.topics.indexOf(topic);
  for (const [other,label] of [[subject.topics[i-1],"Предыдущий"],[subject.topics[i+1],"Следующий"]]) {
    const slot = element("div");
    if (other) {
      const a = link("", "panel","/theory/"+other.id);
      a.append(element("span","muted",label+" билет № "+ticketLabel(other).split(" ").at(-1)),element("strong","",topicTitle(other)));
      slot.append(a);
    }
    nav.append(slot);
  }
  return nav;
}

function librarySearch(placeholder) {
  const field = element("label","library-search");
  const input = element("input");
  input.type = "search";
  input.placeholder = placeholder;
  input.setAttribute("aria-label",placeholder);
  field.append(icon("search"),input,element("kbd","","/"));
  input.addEventListener("keydown",event=>{
    if(event.key==="Escape") { input.value=""; input.dispatchEvent(new Event("input")); input.blur(); }
  });
  return {field,input};
}
document.addEventListener("keydown", event=>{
  if (event.ctrlKey || event.metaKey || event.altKey || event.target.matches("input,textarea,select") || document.querySelector("dialog[open]")) return;
  if (event.key==="/" || event.code==="Slash") {
    const input = document.querySelector(".library-search input, #theory-search");
    if (input) { event.preventDefault(); input.focus(); }
  }
});
function normalized(text) { return text.toLowerCase().replaceAll("ё","е").replace(/№\s*/g,"").trim(); }
function matches(entry, query) {
  const {subject,topic} = entry;
  const key = normalized(query);
  if (!key) return true;
  if (/^(билет\s*)?\d+$/.test(key)) return normalized(ticketLabel(topic))==="билет "+key.match(/\d+$/)[0];
  const title = normalized([topic.title,subjectName(subject),shortName(subject)].join(" "));
  return key.split(/\s+/).every(word=>/^\d+$/.test(word) ? normalized(ticketLabel(topic)) === "билет "+word : title.includes(word));
}

function course(subject) {
  const a = link("", "course subject-"+subject.id, "/subject/"+subject.id);
  const {count,total} = studyStats(subject.topics);
  const percent = total ? Math.round(count/total*100) : 0;
  const illustration = element("div","cover");
  illustration.setAttribute("aria-hidden","true");
  const info = element("div","course-info");
  info.append(icon("book"),topicCount(subject,total));
  const n = cardTotal(subject.topics);
  if(n) info.append(icon("cards"),cardCount(n));
  const meter = element("progress");
  meter.max = total || 1;
  meter.value = count;
  meter.setAttribute("aria-label","Выученные билеты");
  const summary = element("div","summary");
  summary.append(element("span","","Выучено "+count+" из "+total),element("strong","",percent+"%"),meter);
  a.append(illustration,element("h2","",subjectName(subject)),info,summary);
  return a;
}

function randomTicketButton(select) {
  return button("Вытянуть билет","primary",()=>{
    const choices=[...topicIndex.values()].filter(e=>(!select?.value || select.value===e.subject.id) && e.topic.blocks.length);
    if(choices.length) location.hash="/theory/"+choices[Math.floor(Math.random()*choices.length)].topic.id;
  });
}

function drawPanel(subject) {
  const panel = element("section","draw panel");
  const label = element("h2","","Случайный билет");
  const select = element("select");
  select.setAttribute("aria-label","Предмет для случайного билета");
  select.append(new Option("Все предметы",""));
  for (const item of subjects) select.append(new Option(shortName(item),item.id));
  if (subject) select.value=subject.id;
  const draw=randomTicketButton(select);
  panel.append(icon("dice"),label,select,draw);
  return panel;
}
function home() {
  const {field,input}=librarySearch("Поиск по всем билетам");
  const intro=box("dashboard-top",field,link("История","history-link","/history"));
  const grid = element("div","courses");
  for (const subject of subjects) grid.append(course(subject));
  const content = element("div");
  const section=box("subject-heading",element("h2","","Мои предметы"),viewTools(grid));
  content.append(dashboardBanner(),homeTools(),section,grid);
  const recent = savedIds("recent").slice(0,3);
  if (recent.length) {
    const list = element("div","tickets");
    for (const id of recent) list.append(ticketRow(topicIndex.get(id),true));
    const bar = element("div","section-bar");
    bar.append(element("h2","section-heading","Недавно открытые"),link("Вся история","text-button","/history"));
    content.append(bar,list);
  }
  content.append(drawPanel());
  const results = element("section");
  results.hidden=true;
  const count = element("h2","section-heading");
  count.setAttribute("aria-live","polite");
  const found = element("div","tickets");
  results.append(count,found);
  input.addEventListener("input",()=>{
    const query=input.value.trim();
    history.replaceState({query},"");
    content.hidden=!!query;
    results.hidden=!query;
    if(!query) {
      const recentList = content.querySelector(".tickets");
      if (recentList) recentList.replaceChildren(...recent.map(id=>ticketRow(topicIndex.get(id),true)));
      return;
    }
    const entries = [...topicIndex.values()].filter(e=>matches(e,query));
    count.textContent=entries.length ? topicCount(subjects[0],entries.length) : "По этому запросу билетов нет";
    found.replaceChildren(...entries.map(e=>ticketRow(e,true)));
  });
  app.append(intro,content,results);
  if(history.state?.query) {
    input.value=history.state.query;
    input.dispatchEvent(new Event("input"));
  }
}

function savedPage(historyView = false) {
  heading(historyView ? "История" : "Закладки");
  const tabs = element("div","library-tabs");
  const saved = link("Закладки","","/saved");
  const recent = link("История","","/history");
  (historyView ? recent : saved).setAttribute("aria-current","page");
  tabs.append(saved,recent,link("Конспекты","","/notebook"));
  const line = element("div","library-bar");
  line.append(tabs,accountSession ? syncRow() : link("Войти для синхронизации","text-button","/profile"));
  app.append(line);
  if (historyView) app.append(element("p","muted","Последние 12 билетов в порядке открытия."));
  const list = element("div","tickets");
  const ids = savedIds(historyView ? "recent" : "saved");
  if (!ids.length) {
    const panel = element("section","panel welcome");
    if (historyView) panel.append(icon("book"),element("h2","","Вы ещё не открывали билеты"),link("К предметам","primary","/"));
    else panel.append(icon("bookmark"),element("h2","","Здесь появятся выбранные билеты"),element("p","muted","Нажмите на значок закладки в списке билетов или в самом билете."),link("К предметам","primary","/"));
    app.append(panel);
  } else {
    for(const id of ids) list.append(ticketRow(topicIndex.get(id),true));
    app.append(list);
  }
}

function practice() {
  heading("Тренировка");
  const decks=box("deck-grid");
  for (const s of subjects.filter(s=>cardTotal(s.topics))) {
    const row = element("section","panel deck subject-"+s.id);
    const copy = element("div");
    copy.append(element("h2","",subjectName(s)),element("span","muted",cardCount(cardTotal(s.topics))));
    row.append(element("div","cover"),copy,trainingLink("Начать тренировку","subject",s.id));
    decks.append(row);
  }
  app.append(paneGroup(["Экзамен","Карточки","Случайный билет"],[examSetup(),decks,drawPanel()],"practiceMode"),
    element("h2","section-heading","Другие способы подготовки"),launch(["oral","duel","plan","listen"]));
}
function browse(subject,section) {
  const topics = section ? subject.topics.filter(t=>t.section===section.id) : subject.topics;
  heading(section?.title || subjectName(subject),section?"/subject/"+subject.id:"/",section?"К разделам":"Предметы",withCardCount(progressText(topics),topics));
  const actions = element("div","actions");
  if (cardTotal(topics)) actions.append(trainingLink("Тренировка по карточкам",section?"section":"subject",section?.id||subject.id));
  subjectHeader(subject,topics,actions);
  if (!section && subject.sections.length) {
    for(const item of subject.sections) app.append(link(item.title,"panel section-link","/subject/"+subject.id+"/"+item.id));
    return;
  }
  const {field,input} = librarySearch("Номер или название билета");
  const options=[["all","Все билеты"],["new","Не выучены"],["done","Выучены"],["saved","В закладках"]];
  let status=options.some(([k])=>k===history.state?.filter)?history.state.filter:"all";
  const filters = element("div","filters");
  filters.append(field);
  const list = element("div","tickets");
  const empty = element("p","empty","Нет билетов с такими условиями поиска.");
  const entries = topics.map(topic=>({subject,topic}));
  const rows = entries.map(e=>ticketRow(e));
  list.append(...rows);
  if (history.state?.query) input.value=history.state.query;
  function filter() {
    history.replaceState({query:input.value,filter:status},"");
    const learned = learnedTickets();
    const saved = savedIds("saved");
    let visible=0;
    entries.forEach((entry,index)=>{
      const id=entry.topic.id;
      const visibleStatus = {all:true,new:!learned.has(id),done:learned.has(id),saved:saved.includes(id)}[status];
      rows[index].hidden=!visibleStatus || !matches(entry,input.value);
      if(!rows[index].hidden) visible++;
    });
    empty.hidden=visible>0;
  }
  input.addEventListener("input",filter);
  list.addEventListener("click",event=>{ if(event.target.closest(".bookmark")) filter(); });
  filter();
  const states=switcher(options,status,value=>{
    status=value;
    filter();
  },"Статус билета");
  app.append(filters,states,list,empty);
}


function markup(html, className = "", tag = "div") {
  const result = element(tag, className);
  result.innerHTML = html;
  return result;
}

function typesetVectors(root) {
  if (!root.textContent.includes("\u20d7")) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) {
    if (walker.currentNode.data.includes("\u20d7") && !walker.currentNode.parentElement.closest("math")) {
      nodes.push(walker.currentNode);
    }
  }
  for (const node of nodes) {
    const parts = document.createDocumentFragment();
    let cursor = 0;
    // An arrow belongs to both letters of AB or A₁B₁, or to a single symbol.
    for (const match of node.data.matchAll(/((?:[A-ZА-ЯЁ][₀-₉]*){2}|[\p{L}\p{N}][₀-₉]*)\u20d7/gu)) {
      parts.append(node.data.slice(cursor, match.index));
      const vector = element("span", "vector", match[1]);
      vector.append(element("span", "vector-source", "\u20d7"));
      parts.append(vector);
      cursor = match.index + match[0].length;
    }
    if (cursor) {
      parts.append(node.data.slice(cursor));
      node.replaceWith(parts);
    }
  }
}

function codeBlock(text) {
  const pre = element("pre", "code-block");
  const code = element("code");
  const tokens = /\/\*[\s\S]*?\*\/|\/\/[^\n]*|#[ \t]*[a-z]+|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b(?:auto|bool|break|case|char|class|const|continue|default|delete|do|double|else|enum|float|for|if|int|long|namespace|new|return|short|signed|sizeof|static|struct|switch|typedef|union|unsigned|void|while)\b|\b(?:0x[\da-f]+|\d+(?:\.\d+)?)\b/gi;
  let cursor = 0;
  for (const match of text.matchAll(tokens)) {
    const token = match[0];
    code.append(text.slice(cursor, match.index));
    const kind = token.startsWith("/") ? "comment" : /^["']/.test(token) ? "string"
      : /^\d/.test(token) ? "number" : "keyword";
    code.append(element("span", `tok-${kind}`, token));
    cursor = match.index + token.length;
  }
  code.append(text.slice(cursor));
  pre.append(code);
  return pre;
}

function figureImage(block) {
  const image = element("img");
  image.alt = block.alt;
  image.width = block.width;
  image.height = block.height;
  image.decoding = "async";
  image.src = block.src;
  return image;
}

function openFigure(block, trigger) {
  const dialog = element("dialog", "figure-viewer");
  dialog.setAttribute("aria-label", block.caption);
  const toolbar = element("div", "figure-toolbar");
  const image = figureImage(block);
  const viewport = element("div", "figure-viewport");
  const zoom = button("Увеличить", "secondary", () => {
    const enlarged = viewport.classList.toggle("enlarged");
    zoom.textContent = enlarged ? "Уместить на экране" : "Увеличить";
    zoom.setAttribute("aria-pressed", String(enlarged));
  });
  zoom.setAttribute("aria-pressed", "false");
  const close = button("×", "icon-button", () => dialog.close());
  close.setAttribute("aria-label", "Закрыть рисунок");
  toolbar.append(zoom, close);
  viewport.append(image);
  dialog.append(toolbar, viewport);
  dialog.addEventListener("close", () => {
    dialog.remove();
    trigger.focus({ preventScroll: true });
  }, { once: true });
  app.append(dialog);
  dialog.showModal();
  close.focus();
}

function theoryFigure(block) {
  const figure = element("figure", "theory-figure");
  const preview = button("", "figure-preview", () => openFigure(block, preview));
  preview.setAttribute("aria-label", `Открыть крупнее: ${block.caption}`);
  const image = figureImage(block);
  image.loading = "lazy";
  preview.append(image);
  figure.append(preview, element("figcaption", "", block.caption));
  return figure;
}

function theoryBlock(block) {
  if(block.kind==="authored") return tutorText(block.text);
  if (block.kind === "heading") return element("h2", "", block.text);
  if (block.kind === "subheading") {
    return block.html ? markup(block.html, "theory-subheading", "h3")
      : element("h3", "theory-subheading", block.text);
  }
  if (block.kind === "figure") return theoryFigure(block);
  if (block.kind === "rich" || block.kind === "math-block") return markup(block.html, block.kind);
  if (block.kind === "code") return codeBlock(block.text);
  if (block.text !== undefined) return element("pre", "", block.text);
  return markup(block.html, block.kind === "paragraph" ? "" : `callout ${block.kind}`, "p");
}

// The imported notes store many worked examples as several independent blocks.
// Each pair identifies the start and the first block after a worked example.
const workedExamples = {
  "ma-ticket-1": [[/^Примеры из конспекта/, "Краткая теория"]],
  "ma-ticket-3": [[/^8\. Найти/, "Краткая теория"]],
  "ma-ticket-4": [
    [/^На числовой прямой для/, "Пример. Доказать"],
    [/^Пример\. Доказать/, "2.2. Свойства"],
  ],
  "ma-ticket-6": [
    [/^Пример 1\s/, "Пример 4"],
    [/^Пример 4\s/, "Пример 6"],
    [/^Пример 6\s/, "2.5. Монотонные"],
  ],
  "ma-ticket-7": [[/^Пример 2\s/, "Краткая теория"]],
  "ma-ticket-8": [
    [/^Пример\. Доказать по Коши/, "4.1. Предел на бесконечности"],
    [/^Пример\. Найти односторонние пределы/, "4.3. Свойства"],
  ],
  "ma-ticket-10": [
    [/^Примеры сравнения/, "Пример на определение"],
    [/^Пример на определение/, "Основные эквивалентности"],
    [/^Примеры вычисления пределов/, "Краткая теория"],
  ],
  "ma-ticket-11": [[/^Пример\. Доказать непрерывность/, "Краткая теория"]],
  "ma-ticket-13": [
    [/^Пример\. Разные односторонние пределы/, "Точка устранимого разрыва"],
    [/^Пример\. Устранить разрыв/, "Точка разрыва II рода"],
    [/^Пример\. Определить род/, "Порядок нахождения"],
  ],
  "ma-ticket-17": [
    [/^Пример 1\./, "Пример 2."],
    [/^Пример 2\./, "Теорема о производной обратной функции"],
  ],
  "ma-ticket-18": [
    [/^Пример 1\. Найти производную/, "Замечание."],
    [/^Пример\. Найти производную из соотношения/, "10.3. Производная"],
    [/^Пример\. Найти вторую производную/, "Краткая теория"],
  ],
  "ma-ticket-20": [[/^Пример\. Приближённо вычислить/, "9.2. Инвариантность"]],
  "ma-ticket-21": [[/^Пример 2\. Найти/, "10.2. Дифференциалы"]],
  "ma-ticket-24": [
    [/^Пример\.$/, "Пример 1"],
    [/^Пример 1$/, "Теорема для неопределённости"],
    [/^Пример$/, "Краткая теория"],
  ],
  "ma-ticket-25": [[/^Пример$/, "2. Неопределённость"]],
  "ma-ticket-28": [[/^Пример\.$/, "Краткая теория"]],
  "la-ticket-8": [[/^Пример\. Для A =/, "Матричные уравнения"]],
  "la-ticket-14": [[/^Пример$/, "Краткая теория"]],
  "la-ticket-28": [[/^Пример из конспекта$/, "Краткая теория"]],
  "la-ticket-45": [[/^Пример:/, null]],
  "la-ticket-46": [[/^Примеры из конспекта$/, "Краткая теория"]],
  "okprog-ticket-23": [[/^class Person\s*\{/, null]],
  "okprog-ticket-25": [[/^Animal\[\] animals\s*=/, null]],
  "okprog-ticket-28": [[/^abstract class Shape\s*\{/, null]],
};
const exampleLabel = /^(?:\d+[.)]\s*)?(?:Пример(?:ы)?(?=$|[\s.:])|Какой пример\s)/iu;
const exampleInText = /(?:^|\s)(?:например,|примеры —)/iu;

function theoryArticle(topic) {
  const article = element("article", "theory");
  const nodes = topic.blocks.map(theoryBlock);
  const labels = nodes.map(node => node.textContent.replace(/\s+/gu, " ").trim());
  const ranges = new Map();
  for (const [start, end] of workedExamples[topic.id] || []) {
    const first = labels.findIndex(label => start.test(label));
    if (first === -1) continue;
    const after = end === null ? nodes.length
      : labels.findIndex((label, index) => index > first && label.startsWith(end));
    if (after > first) ranges.set(first, after);
  }

  for (let index = 0; index < nodes.length;) {
    const kind = topic.blocks[index].kind;
    let after = ranges.get(index);
    // A standalone example heading introduces the whole solution, including
    // equations and the final answer. Explicit ranges handle nested headings.
    if (after === undefined && kind === "subheading" && exampleLabel.test(labels[index])) {
      after = index + 1;
      while (after < nodes.length) {
        const next = topic.blocks[after].kind;
        if (next === "heading" || (next === "subheading" &&
            !/^(?:Решение|Ответ|Проверка)(?:[.:\s]|$)/iu.test(labels[after]))) break;
        after++;
      }
    }
    if (after === undefined && (kind === "code" || topic.blocks[index + 1]?.kind === "code")) {
      // Short introductions belong with the code they describe.
      const codeStart = kind === "code" ? index
        : (kind === "example" || (kind === "paragraph" && labels[index].length <= 100) ? index + 1 : -1);
      if (codeStart >= 0) {
        after = codeStart + 1;
        while (topic.blocks[after]?.kind === "code") after += 1;
      }
    }
    if (after === undefined && (
      kind === "example" || (kind !== "heading" && kind !== "figure" &&
        (exampleLabel.test(labels[index]) || exampleInText.test(labels[index])))
    )) after = index + 1;

    if (after === undefined) {
      article.append(nodes[index]);
      index += 1;
    } else {
      const example = element("div", "theory-example");
      example.append(...nodes.slice(index, after));
      article.append(example);
      index = after;
    }
  }
  typesetVectors(article);
  return article;
}

function searchableParts(block) {
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (node.parentElement?.closest("math")) return NodeFilter.FILTER_REJECT;
      return node.nodeType === Node.TEXT_NODE || node.localName === "math"
        ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
    },
  });
  const parts = [];
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const math = node.localName === "math";
    parts.push({ node, math, text: (math && node.getAttribute("data-formula")) || node.textContent });
  }
  return parts;
}

function searchPanel(article) {
  const panel = element("div", "search-panel");
  const label = element("label", "", "Поиск по теории");
  label.htmlFor = "theory-search";
  const input = element("input", "search");
  input.type = "search";
  input.id = "theory-search";
  input.placeholder = "Поиск по тексту и формулам";
  const searchRow = element("div", "search-controls");
  const top = button("Наверх", "secondary", () => window.scrollTo(0, 0));
  top.setAttribute("aria-label", "Наверх");
  input.setAttribute("aria-label", label.textContent);
  searchRow.append(icon("search"), input, top);
  const controls = element("div", "search-controls");
  const counter = element("output", "muted");
  counter.setAttribute("aria-live", "polite");
  const previous = button("↑", "icon-button", () => selectMatch(current - 1));
  const next = button("↓", "icon-button", () => selectMatch(current + 1));
  previous.setAttribute("aria-label", "Предыдущее совпадение");
  next.setAttribute("aria-label", "Следующее совпадение");
  previous.replaceChildren(icon("up"));
  next.replaceChildren(icon("down"));
  controls.append(counter, previous, next);
  controls.hidden = true;
  panel.append(label, searchRow, controls);
  let matches = [];
  let current = 0;
  const normalize = text => text.toLocaleLowerCase("ru").replaceAll("ё", "е");
  function selectMatch(index) {
    if (!matches.length) return;
    for (const mark of matches[current] || []) mark.classList.remove("current");
    current = (index + matches.length) % matches.length;
    for (const mark of matches[current]) mark.classList.add("current");
    matches[current][0].scrollIntoView({ block: "center" });
    counter.textContent = `${current + 1} из ${matches.length}`;
  }
  input.addEventListener("input", () => {
    for (const mark of matches.flat()) {
      if (mark.localName === "math") mark.classList.remove("math-match", "current");
      else {
        const parent = mark.parentNode;
        mark.replaceWith(document.createTextNode(mark.textContent));
        parent.normalize();
      }
    }
    matches = [];
    current = 0;
    const query = normalize(input.value.trim());
    controls.hidden = !query;
    if (!query) return;
    for (const block of article.querySelectorAll(":scope > :not(.theory-example), :scope > .theory-example > *")) {
      const parts = searchableParts(block);
      const haystack = normalize(parts.map(part => part.text).join(""));
      const ranges = [];
      for (let position = haystack.indexOf(query); position >= 0; position = haystack.indexOf(query, position + query.length)) {
        const marks = [];
        ranges.push({ start: position, end: position + query.length, marks });
      }
      if (!ranges.length) continue;
      let offset = 0;
      for (const { node, math, text } of parts) {
        const limit = offset + text.length;
        const fragment = document.createDocumentFragment();
        let cursor = 0;
        for (const range of ranges) {
          if (range.end <= offset) continue;
          if (range.start >= limit) break;
          if (math) {
            if (!node.classList.contains("math-match")) {
              node.classList.add("math-match");
              range.marks.push(node);
            }
            continue;
          }
          const start = Math.max(0, range.start - offset);
          const end = Math.min(text.length, range.end - offset);
          const mark = element("mark", "", text.slice(start, end));
          fragment.append(text.slice(cursor, start), mark);
          range.marks.push(mark);
          cursor = end;
        }
        if (cursor) {
          fragment.append(text.slice(cursor));
          node.replaceWith(fragment);
        }
        offset = limit;
      }
      for (const { marks } of ranges) {
        if (marks.length) matches.push(marks);
      }
    }
    counter.textContent = matches.length ? `Найдено: ${matches.length}` : "Совпадений нет";
    previous.disabled = next.disabled = !matches.length;
    current = matches.length - 1;
  });
  input.addEventListener("keydown", event => {
    if (event.key === "Enter" && matches.length) {
      event.preventDefault();
      selectMatch(current + 1);
    }
  });
  return panel;
}

function theory(subject, topic) {
  heading(topicTitle(topic), topicPath(subject, topic), shortName(subject));
  const header = app.querySelector(".page-header");
  const row = element("div","reader-tools");
  row.append(element("div","kicker",ticketLabel(topic)),tutorButton(topic),readerMenu());
  header.prepend(row);
  const status = answerLabels[topic.answerStatus];
  if (status) {
    const notice = element("aside", `answer-notice answer-${topic.answerStatus}`);
    notice.append(element("strong", "", status));
    if (topic.answerNote) notice.append(element("p", "", topic.answerNote));
    app.append(notice);
  }
  const actions = element("div", "actions");
  if (cardTotal([topic])) actions.append(trainingLink("Начать тренировку", "topic", topic.id));
  actions.append(ticketProgressButton(topic), bookmarkButton(topic, true));
  if (!topic.blocks.length) {
    readingSpace(subject,topic,actions);
    return;
  }
  const article = theoryArticle(topic);
  const footer = element("div", "actions end-actions");
  footer.append(button("Наверх", "secondary", () => window.scrollTo(0, 0)));
  if (cardTotal([topic])) footer.append(trainingLink("Начать тренировку", "topic", topic.id));
  readingSpace(subject,topic,actions,article).append(footer);
}

function plain(html) {
  formatting.innerHTML = html;
  return formatting.content.textContent;
}

function cardKey(question, answer) {
  return JSON.stringify([question.trim(), answer.trim()]);
}

function topicCards(topic) {
  return topic.cards.map(card => ({ ...card, plainQuestion: plain(card.question), plainAnswer: plain(card.answer) }))
    .concat((custom[topic.id] || []).map(card => ({
      ...card, plainQuestion: card.question, plainAnswer: card.answer, custom: true,
    })));
}

function deckFor(topics) {
  const cards = new Map();
  for (const topic of topics) {
    for (const card of topicCards(topic)) {
      const key = cardKey(card.plainQuestion, card.plainAnswer);
      if (!cards.has(key)) cards.set(key, card);
    }
  }
  const deck = [...cards.values()];
  for (let index = deck.length - 1; index > 0; index -= 1) {
    const other = Math.floor(Math.random() * (index + 1));
    [deck[index], deck[other]] = [deck[other], deck[index]];
  }
  return deck;
}

function scopeData(scope, id) {
  if (scope === "topic" && topicIndex.has(id)) {
    const { topic } = topicIndex.get(id);
    return { title: topic.title, topics: [topic], back: `/theory/${id}` };
  }
  for (const subject of subjects) {
    if (scope === "subject" && subject.id === id) {
      return { title: subject.title, topics: subject.topics, back: `/subject/${id}` };
    }
    const section = subject.sections.find(item => item.id === id);
    if (scope === "section" && section) {
      return { title: section.title, topics: subject.topics.filter(topic => topic.section === id),
        back: `/subject/${subject.id}/${id}` };
    }
  }
  return null;
}

function review(scope, id) {
  const info = scopeData(scope, id);
  if (!info) return unavailable();
  const path = `/train/${scope}/${id}`;
  if (!training || training.path !== path || training.complete) {
    const queue = deckFor(info.topics);
    training = { ...info, path, queue, total: queue.length, known: 0, flipped: false, complete: false };
  }
  if (!training.total) {
    heading("Тренировка", info.back, "К материалам", info.title);
    app.append(element("p", "empty", "В этой теме пока нет карточек."));
    return;
  }
  renderCard();
}

function renderCard() {
  const session = training;
  app.replaceChildren();
  heading("Тренировка", session.back, "К материалам", session.title);
  const progress = element("div", "progress-line muted");
  progress.append(element("span", "", "Выучено"), element("strong", "", `${session.known} из ${session.total}`));
  const meter = element("progress");
  meter.max = session.total;
  meter.value = session.known;
  meter.setAttribute("aria-label", "Выученные карточки");
  const item = session.queue[0];
  const card = element("div", "flip-card");
  card.tabIndex = 0;
  card.setAttribute("role", "button");
  const inner = element("div", "flip-inner");
  const front = element("div", "flip-face");
  const back = element("div", "flip-face flip-back");
  const face = (parent, title, value) => {
    const content = item.custom ? element("div", "formatted", value) : markup(value, "formatted");
    typesetVectors(content);
    parent.append(element("h2", "", title), content);
  };
  face(front, "Вопрос", item.question);
  face(back, "Ответ", item.answer);
  inner.append(front, back);
  card.append(inner);
  const actions = element("div", "actions");
  const flipButton = button("Показать ответ", "primary", flip);
  const ratings = element("div", "list");
  for (const [grade, label] of [
    ["green", "Знаю"], ["yellow", "Почти знаю"], ["red", "Не знаю"],
  ]) ratings.append(button(label, `rating ${grade}`, () => rate(grade)));
  const stop = button("Завершить тренировку", "secondary danger", finish);
  function updateFace() {
    card.classList.toggle("flipped", session.flipped);
    card.setAttribute("aria-pressed", String(session.flipped));
    card.setAttribute("aria-label", session.flipped ? `Ответ: ${item.plainAnswer}` : `Вопрос: ${item.plainQuestion}`);
    front.setAttribute("aria-hidden", String(session.flipped));
    back.setAttribute("aria-hidden", String(!session.flipped));
    flipButton.hidden = session.flipped;
    ratings.hidden = !session.flipped;
  }
  function flip() {
    const wasFlipButton = document.activeElement === flipButton;
    session.flipped = !session.flipped;
    updateFace();
    if (wasFlipButton) card.focus({ preventScroll: true });
  }
  card.addEventListener("click", flip);
  card.addEventListener("keydown", event => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      flip();
    }
  });
  actions.append(flipButton, ratings, stop);
  app.append(progress, meter, card, actions);
  updateFace();
}

function rate(grade) {
  const session = training;
  const card = session.queue.shift();
  if (grade === "green") session.known += 1;
  else {
    const distance = grade === "red" ? 5 : 15 + Math.floor(Math.random() * 6);
    session.queue.splice(Math.min(distance, session.queue.length), 0, card);
  }
  session.flipped = false;
  if (session.queue.length) {
    renderCard();
    window.scrollTo(0, 0);
  } else finish();
}

function finish() {
  training.complete = true;
  location.hash = "/result";
}

function result() {
  if (!training?.complete) return unavailable();
  const { known, total, title, path, back } = training;
  const percent = Math.round(100 * known / total);
  const color = percent >= 75 ? "green" : percent >= 50 ? "yellow" : "red";
  const feedback = {
    green: "Отлично", yellow: "Ещё немного практики", red: "Стоит повторить теорию",
  };
  heading("Результат", back, "К материалам", title);
  const panel = element("section", "panel result");
  const ring = element("div", `ring ${color}`);
  ring.style.setProperty("--score", `${percent}%`);
  ring.append(element("strong", "", `${percent}%`));
  panel.append(ring, element("h2", "", feedback[color]),
    element("p", "", `Выучено ${known} из ${total}`),
    element("p", "muted", `Осталось закрепить: ${total - known}`));
  const actions = element("div", "actions");
  const repeat = link("Повторить тренировку", "primary", path);
  repeat.addEventListener("click", () => { training = null; });
  actions.append(repeat, link("К материалам", "secondary", back));
  app.append(panel, actions);
}

function validCard(item) {
  return item && typeof item.question === "string" && typeof item.answer === "string" &&
    item.question.trim() && item.answer.trim();
}

function saveCards(value) {
  localStorage.setItem(customKey, JSON.stringify(value));
  custom = value;
}

function addCards(existing, topic, incoming) {
  const cards = existing[topic.id] || [];
  const keys = new Set(topic.cards.map(card => cardKey(plain(card.question), plain(card.answer))));
  for (const card of cards) keys.add(cardKey(card.question, card.answer));
  const added = [];
  for (const card of incoming) {
    const question = card.question.trim();
    const answer = card.answer.trim();
    const key = cardKey(question, answer);
    if (keys.has(key)) continue;
    keys.add(key);
    added.push({ question, answer });
  }
  if (added.length) existing[topic.id] = [...cards, ...added];
  return added.length;
}

function parseCards(text) {
  return text.split(/\r?\n/).flatMap((line, index) => {
    if (!line.trim()) return [];
    const separator = line.includes(" | ") ? " | " : "|";
    const split = line.indexOf(separator);
    const card = { question: line.slice(0, split).trim(), answer: line.slice(split + separator.length).trim() };
    if (split < 0 || !validCard(card)) throw new Error(`Строка ${index + 1}: нужен формат «Вопрос | Ответ».`);
    return [card];
  });
}

function downloadBackup() {
  const data = JSON.stringify({ version: 1, subjects, customCards: custom }, null, 2);
  const url = URL.createObjectURL(new Blob([data], { type: "application/json" }));
  const anchor = element("a");
  anchor.href = url;
  anchor.download = "sessia-backup.json";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function settings() {
  if (!adminVerified && accountSession?.profile.role!=="editor") {
    heading("Настройки администратора", "/profile", "Профиль");
    app.append(element("p", "muted", "Войдите под аккаунтом администратора."), link("Открыть профиль", "primary", "/profile"));
    return;
  }
  heading(adminVerified ? "Настройки администратора" : "Оформление сайта", "/profile", "Профиль");
  if(!adminVerified) {app.append(adminAppearancePanel());return;}
  const stack = element("div", "stack");
  const preferences = element("section", "panel");
  const themeRow = element("div", "setting-row");
  themeRow.append(element("strong", "", "Тема"), button("Переключить", "secondary", toggleTheme));
  const offline = element("p", "muted", offlineMessage);
  offline.id = "offline-status";
  preferences.append(themeRow, offline);
  const panel = element("section", "panel");
  panel.append(element("h2", "settings-title", "Управление базой"),
    element("p", "muted", "Ваши карточки сохраняются на этом устройстве. Резервная копия включает и исходные материалы."));
  const form = element("form", "form");
  const topicLabel = element("label", "", "Тема или билет");
  topicLabel.htmlFor = "edit-topic";
  const select = element("select");
  select.id = "edit-topic";
  for (const subject of subjects) {
    const group = element("optgroup");
    group.label = subject.title;
    for (const topic of subject.topics) {
      const option = element("option", "", topic.title);
      option.value = topic.id;
      group.append(option);
    }
    select.append(group);
  }
  const cardLabel = element("label", "", "Новые карточки");
  cardLabel.htmlFor = "edit-cards";
  const text = element("textarea");
  text.id = "edit-cards";
  text.placeholder = "Вопрос | Ответ\nОдна карточка на строку";
  text.required = true;
  const add = element("button", "primary", "Добавить карточки");
  add.type = "submit";
  const notice = element("p", "notice muted");
  notice.setAttribute("role", "status");
  const show = (message, error = false) => {
    notice.textContent = message;
    notice.classList.toggle("error", error);
  };
  form.addEventListener("submit", event => {
    event.preventDefault();
    try {
      const incoming = parseCards(text.value);
      if (!incoming.length) throw new Error("Введите хотя бы одну карточку.");
      const updated = { ...custom };
      const count = addCards(updated, topicIndex.get(select.value).topic, incoming);
      if (count) saveCards(updated);
      text.value = "";
      show(count ? `Добавлено: ${cardCount(count)}.` : "Эти карточки уже есть в теме.");
    } catch (error) {
      show(error instanceof DOMException ? "Не удалось сохранить карточки на устройстве." : error.message, true);
    }
  });
  const restore = element("input");
  restore.type = "file";
  restore.accept = ".json,application/json";
  restore.hidden = true;
  restore.addEventListener("change", async () => {
    if (!restore.files[0]) return;
    try {
      const backup = JSON.parse(await restore.files[0].text());
      if (backup?.version !== 1 || !backup.customCards || Array.isArray(backup.customCards) ||
          typeof backup.customCards !== "object") throw new Error();
      const updated = { ...custom };
      let count = 0;
      let missing = 0;
      for (const [id, cards] of Object.entries(backup.customCards)) {
        if (!Array.isArray(cards) || !cards.every(validCard)) throw new Error();
        if (topicIndex.has(id)) count += addCards(updated, topicIndex.get(id).topic, cards);
        else missing += cards.length;
      }
      if (count) saveCards(updated);
      show(`Восстановлено: ${cardCount(count)}.${missing ? ` Без темы: ${missing}.` : ""}`);
    } catch {
      show("Не удалось прочитать или сохранить резервную копию Сессии.", true);
    } finally {
      restore.value = "";
    }
  });
  form.append(topicLabel, select, cardLabel, text, add,
    button("Скачать резервную копию", "secondary", downloadBackup),
    button("Восстановить свои карточки", "secondary", () => restore.click()), restore, notice);
  panel.append(form);
  if(adminVerified) stack.append(link("Редакция материалов","secondary","/studio"));
  stack.append(link("Аккаунты и доступ","primary","/admin"),adminAppearancePanel(), preferences, panel);
  app.append(stack);
}

function unavailable() {
  heading("Материалы не найдены", "/", "Предметы");
}

function render(keepScroll = false) {
  const position = keepScroll === true ? window.scrollY : history.state?.scrollY || 0;
  const [view, id, sectionId] = (location.hash.slice(2) || "").split("/");
  document.querySelector(".reward")?.remove();
  stopExamClock();
  countStudy(); stopSession?.(); stopSession=null;
  adminRefresh=null;
  app.replaceChildren();
  app.setAttribute("aria-busy", "false");
  app.dataset.page = view || "home";
  resetClock();
  const current = ({campus:"campus",news:"campus",studio:"profile",awards:"profile",pet:"profile",insights:"profile",notebook:"saved",oral:"practice",duel:"practice",listen:"practice",plan:"practice",admin:"profile",settings:"profile",profile:"profile",history:"saved",exam:"practice",practice:"practice",train:"practice",result:"practice",saved:"saved"})[view] || "home";
  for (const [key, glyph] of Object.entries({home:"grid",practice:"cards",campus:"day",saved:"bookmark",profile:"user"})) {
    const elementId = "nav-" + key;
    const active = current === key;
    const item = document.getElementById(elementId);
    if (!item) continue;
    item.classList.remove("parent-tab");
    if (!item.querySelector("svg")) item.prepend(icon(glyph));
    if (active) item.setAttribute("aria-current", "page");
    else item.removeAttribute("aria-current");
  }
  deskNav(view);
  if (!view) home();
  else if (view === "practice") practice();
  else if (view === "saved" || view === "history") savedPage(view === "history");
  else if (view === "exam") examPage();
  else if (view === "subject") {
    const subject = subjects.find(item => item.id === id);
    const section = subject?.sections.find(item => item.id === sectionId);
    if (!subject || (sectionId && !section)) unavailable();
    else browse(subject, section);
  } else if (view === "theory" && topicIndex.has(id)) {
    const { subject, topic } = topicIndex.get(id);
    if (keepScroll !== true) remember(topic);
    theory(subject, topic);
  } else if (view === "train") review(id, sectionId);
  else if (view === "result") result();
  else if (view === "profile") profilePage();
  else if (view === "settings") settings();
  else if (view === "admin") adminPage(id);
  else if (!campusRoute(view,id)) unavailable();
  window.scrollTo(0, position);
  document.title = view ? (app.querySelector("h1")?.textContent || "Предметы") + " · Сессия" : "Сессия — подготовка к экзаменам";
}

async function prepareOffline() {
  try {
    await navigator.serviceWorker.register("./sw.js");
    await navigator.serviceWorker.ready;
    offlineMessage = "Материалы готовы к работе без интернета.";
  } catch {
    offlineMessage = "Офлайн-копия пока недоступна.";
  }
  const status = document.getElementById("offline-status");
  if (status) status.textContent = offlineMessage;
}

async function start() {
  try {
    const response = await fetch("./data.json");
    if (!response.ok) throw new Error();
    const data = await response.json();
    await installCatalog(data.subjects);
    try {
      const stored = JSON.parse(localStorage.getItem(customKey) || "{}");
      for (const [id, cards] of Object.entries(stored)) {
        if (topicIndex.has(id) && Array.isArray(cards)) custom[id] = cards.filter(validCard);
      }
    } catch {}
    document.addEventListener("click", event => {
      const target = event.target.closest('a[href^="#/"]');
      if (!target || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (target.hash === "#/" && location.hash === "#/") {
        event.preventDefault();
        history.replaceState(null, "");
        render();
      } else history.replaceState({...history.state, scrollY:window.scrollY}, "");
    });
    applyReader();
    prepareLibrary();
    window.addEventListener("hashchange", render);
    render();
    startAccounts();
    if(accountSession && !Object.hasOwn(toolsMap,app.dataset.page) && app.dataset.page!=="theory") loadCampus().then(()=>{if(["home","profile"].includes(app.dataset.page)) refreshLibraryUI();}).catch(()=>{});
    prepareOffline();
  } catch {
    app.setAttribute("aria-busy", "false");
    app.replaceChildren(element("p", "empty", "Материалы не загрузились. Подключитесь к интернету и попробуйте ещё раз."),
      button("Повторить", "primary", () => location.reload()));
  }
}

start();
