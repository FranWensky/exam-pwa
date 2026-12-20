"use strict";

const accountRoles={owner:"Владелец",admin:"Администратор",editor:"Редактор",student:"Студент",blocked:"Заблокирован"};
const adminActions={login:"Вход",register:"Регистрация",logout:"Выход",read:"Открытие билета",save:"Добавление закладки",
  unsave:"Удаление закладки",library:"Синхронизация билетов",learn:"Билет выучен",unlearn:"Возврат к изучению",
  assistant:"Вопрос Фкадику",newChat:"Создание чата",deleteChat:"Удаление чата",clearChat:"Очистка чата",
  renameChat:"Переименование чата",config:"Настройки сайта",access:"Изменение прав"};
let adminFilters={q:"",role:"",page:1};
let adminRefresh=null;
function clearAdminState() {
  adminFilters={q:"",role:"",page:1};
  adminRefresh=null;
  app.querySelector(".admin-workspace")?.remove();
}
function adminDate(stamp) {
  return stamp>1000000000000 ? new Date(stamp).toLocaleString("ru",{day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"}) : "Нет данных";
}
function roleBadge(role) {return element("span","access-badge access-"+role,accountRoles[role]);}
function adminMetrics(items) {
  const box=element("div","admin-metrics");
  for(const [name,value] of items) {
    const cell=element("div");
    cell.append(element("strong","",String(value)),element("small","muted",name));
    box.append(cell);
  }
  return box;
}
function adminIdentity(person,stamp) {
  const box=element("div","admin-identity");
  const avatar=element("span","admin-avatar",Array.from(person.name)[0]?.toUpperCase());
  avatar.setAttribute("aria-hidden","true");
  const text=element("div");
  const online=person.sessions>0 && stamp-person.seen<120000;
  if(online) avatar.classList.add("present");
  text.append(element("strong","",person.name),element("small","muted","@"+person.login+" · № "+person.id));
  box.append(avatar,text);
  return box;
}
function adminTicket(topic) {
  const doc=topicIndex.get(topic);
  return doc ? shortName(doc.subject)+" · "+ticketLabel(doc.topic) : "";
}

const adminAreas={campus:"Мой день",plan:"План",listen:"Аудио",oral:"Пробный экзамен",duel:"Дуэль",awards:"Награды",studio:"Редакция",news:"Объявления",notebook:"Конспекты",pet:"Фкадик",insights:"Статистика",home:"Предметы",theory:"Читает",subject:"Выбор билета",exam:"Экзамен",practice:"Тренировка",
  train:"Карточки",result:"Результаты",saved:"Закладки",history:"Недавние билеты",profile:"Профиль",
  settings:"Настройки",admin:"Управление аккаунтами",chat:"Чат с Фкадиком"};
function currentArea(person,stamp) {
  if(!person.sessions || !person.page_at || stamp-person.page_at>=120000) return "";
  return person.area==="theory" ? adminTicket(person.topic) : adminAreas[person.area] || "";
}
// Send only recognised application sections and public lesson IDs. Never capture
// URLs, form fields, chat names, private messages or search strings.
let presenceTimer,lastPresence=0;
function schedulePresence() {
  clearTimeout(presenceTimer);
  if(!accountSession || !accountApi || document.hidden || !navigator.onLine) return;
  presenceTimer=setTimeout(()=>{
    if(!accountSession || document.hidden || !navigator.onLine) return;
    const area=document.querySelector("dialog.tutor[open]") ? "chat" : app.dataset.page;
    if(!Object.hasOwn(adminAreas,area)) return;
    const topic=area==="theory" ? location.hash.split("/")[2] : null;
    if(area==="theory" && !topicIndex.has(topic)) return;
    lastPresence=Date.now();
    requestAccount("/presence",{method:"PUT",data:{area,topic},token:accountSession.token}).catch(()=>{});
  },Math.max(800,lastPresence+3500-Date.now()));
}
window.addEventListener("hashchange",schedulePresence);
window.addEventListener("online",schedulePresence);
document.addEventListener("visibilitychange",schedulePresence);
setInterval(schedulePresence,55000);

function adminPage(section="") {
  const session=accountSession;
  const detail=/^[1-9]\d*$/.test(section);
  heading(detail ? "Профиль пользователя" : "Аккаунты и доступ",detail?"/admin":"/profile",detail?"Все аккаунты":"Профиль");
  if(!session || !adminVerified) {
    app.append(element("p","muted","Доступ только для администраторов."),link("Перейти в профиль","primary","/profile"));
    return;
  }
  const token=session.token;
  const root=element("section","admin-workspace stack");
  app.append(root);
  const alive=()=>root.isConnected && adminVerified && accountSession?.token===token;
  let sequence=0;
  const note=element("p","admin-notice muted");
  note.setAttribute("role","status");
  function errorMessage(e) {
    if(!alive()) return;
    if(e.status===401) {
      setAccount(null);
      location.hash="/profile";
      return;
    }
    note.textContent=e.message || "Не удалось обновить данные.";
    note.classList.add("error");
  }
  const result=element("div","admin-data stack");
  const reload=button("Обновить","text-button",()=>load());
  const bar=element("div","admin-nav");
  if(!detail) {
    const tabs=element("nav","admin-tabs");
    tabs.setAttribute("aria-label","Управление аккаунтами");
    for(const [key,text] of [["","Аккаунты"],["activity","Действия"],["access","Права"]]) {
      const tab=link(text,"",key?"/admin/"+key:"/admin");
      if(key===section) tab.setAttribute("aria-current","page");
      tabs.append(tab);
    }
    bar.append(tabs);
  } else bar.append(element("span","muted","Аккаунт № "+section));
  bar.append(reload);
  root.append(bar);
  const stats=element("div");
  if(!section) {
    const inputs=element("div","admin-search");
    const search=element("input");
    search.type="search";
    search.autocomplete="off";
    search.placeholder="Имя, логин или номер";
    search.setAttribute("aria-label","Поиск аккаунтов");
    search.value=adminFilters.q;
    const filter=element("select");
    filter.setAttribute("aria-label","Фильтр по роли");
    filter.add(new Option("Все роли",""));
    for(const [key,label] of Object.entries(accountRoles)) filter.add(new Option(label,key));
    filter.value=adminFilters.role;
    let timer;
    function change() {
      if(!alive()) return;
      adminFilters={role:filter.value,q:search.value,page:1};
      clearTimeout(timer);
      timer=setTimeout(()=>load(),200);
    }
    search.addEventListener("input",change);
    filter.addEventListener("change",change);
    inputs.append(search,filter);
    root.append(stats,inputs);
  }
  root.append(note,result);
  const pagePath=section==="access" ? "kind=access" : detail ? "id="+section : "";
  function timeline(data) {
    const list=element("section","panel admin-feed");
    list.append(element("h2","",section==="access"?"Журнал изменения прав":"Последние действия"));
    function appendPage(page) {
      if(!page.items.length) list.append(element("p","muted","Пока нет записей."));
      for(const row of page.items) {
        const node=element("div","admin-event");
        const copy=element("div");
        copy.append(link("@"+row.login,"","/admin/"+row.actor),document.createTextNode(" · "+(adminActions[row.action] || "Действие")));
        if(row.topic && topicIndex.has(row.topic)) copy.append(link(adminTicket(row.topic),"event-extra","/theory/"+row.topic));
        if(row.action==="access") {
          const line=element("div","event-extra");
          if(row.target) line.append(link("@"+row.targetLogin,"","/admin/"+row.target));
          line.append(document.createTextNode(" · "+accountRoles[row.oldRole]+" → "+accountRoles[row.newRole]));
          copy.append(line);
        }
        node.append(copy,element("small","muted",adminDate(row.stamp)));
        list.append(node);
      }
      if(page.more) {
        const more=button("Показать ещё","text-button",async()=>{
          more.disabled=true;
          try {
            const next=await requestAccount("/admin/events?"+pagePath+"&before="+page.items.at(-1).id,{token});
            if(!alive() || !list.isConnected) return;
            more.remove();list.dataset.expanded="1";appendPage(next);
          } catch(e) {errorMessage(e);more.disabled=false;}
        });
        list.append(more);
      }
    }
    appendPage(data);
    return list;
  }
  function directory(data) {
    const {total,online,daily,admins}=data.stats;
    stats.replaceChildren(adminMetrics([["Всего",total],["На связи",online],["За сутки",daily],["Администраторы",admins]]));
    const box=element("div","panel admin-directory");
    if(!data.people.length) box.append(element("p","muted","Нет аккаунтов с такими параметрами."));
    for(const person of data.people) {
      const row=link("","admin-person","/admin/"+person.id);
      const event=element("div","admin-latest");
      event.append(element("span","",currentArea(person,data.stamp) ? "На связи · "+currentArea(person,data.stamp) : adminActions[person.lastAction] || "Пока нет действий"),element("small","muted",adminDate(person.seen)));
      row.append(adminIdentity(person,data.stamp),roleBadge(person.role),event,element("span","admin-go","›"));
      box.append(row);
    }
    const nav=element("div","section-bar");
    const totalPages=Math.max(1,Math.ceil(data.found/24));
    if(totalPages>1 || adminFilters.page>1) {
      const prev=button("Назад","secondary",()=>{adminFilters.page--;load();});
      const next=button("Далее","secondary",()=>{adminFilters.page++;load();});
      prev.disabled=adminFilters.page<=1;
      next.disabled=adminFilters.page>=totalPages;
      nav.append(prev,element("span","muted",adminFilters.page+" / "+totalPages),next);
    }
    result.replaceChildren(box,nav,element("p","muted admin-help","Зелёная точка означает, что сайт связывался с сервером за последние две минуты. Время в строке показывает последнюю связь."));
  }
  function permissions(p) {
    const panel=element("section","panel admin-rights");
    panel.append(element("h2","","Уровень доступа"));
    const owner=session.profile.role==="owner";
    if(p.role==="owner" || p.id===session.profile.id || (p.role==="admin" && !owner)) {
      panel.append(element("p","muted",p.role==="owner"?"Права владельца защищены.":p.id===session.profile.id?"Свою роль изменить нельзя.":"Роль администратора меняет только владелец."));
      return panel;
    }
    const hints={
      student:"Доступны личный прогресс, закладки и чаты с Фкадиком.",
      editor:"Может менять оформление сайта и объявления. Список аккаунтов закрыт.",
      admin:"Может видеть аккаунты и действия, менять настройки и управлять студентами и редакторами. Назначать других администраторов может только владелец.",
      blocked:"Вход в аккаунт будет закрыт. Прогресс и чаты сохранятся. Публичные материалы останутся доступны."
    };
    const form=element("form","form");
    const role=element("select");
    role.setAttribute("aria-label","Новая роль");
    for(const key of ["student","editor","admin","blocked"]) {
      if(key!=="admin" || owner) role.add(new Option(accountRoles[key],key));
    }
    role.value=p.role;
    const hint=element("p","muted",hints[p.role]);
    const confirm=element("div","admin-confirm");
    const warning=element("p");
    const account=element("input");
    account.type="text";account.hidden=true;account.readOnly=true;
    account.autocomplete="username";account.value=session.profile.login;
    const pw=element("input");
    pw.type="password";pw.autocomplete="current-password";
    pw.placeholder="Ваш пароль администратора";
    pw.setAttribute("aria-label",pw.placeholder);
    pw.minLength=8;pw.maxLength=128;
    const submit=element("button","primary","Подтвердить изменение");
    submit.type="submit";
    const cancel=button("Отмена","secondary",()=>{role.value=p.role;change();});
    const buttons=element("div","actions");
    buttons.append(submit,cancel);
    const feedback=element("p","notice error");
    feedback.setAttribute("role","status");
    confirm.append(warning,account,pw,buttons,feedback);
    function change() {
      hint.textContent=hints[role.value];
      confirm.hidden=role.value===p.role;
      pw.disabled=confirm.hidden;
      pw.required=!confirm.hidden;
      pw.value="";feedback.textContent="";
      warning.textContent="@"+p.login+" · "+accountRoles[p.role]+" → "+accountRoles[role.value]+". Все сеансы этого пользователя завершатся.";
    }
    change();
    role.addEventListener("change",change);
    form.append(role,hint,confirm);
    form.addEventListener("submit",async e=>{
      e.preventDefault();
      if(!alive() || submit.disabled || confirm.hidden || role.value===p.role) return;
      role.disabled=submit.disabled=cancel.disabled=true;
      const data={id:p.id,version:p.version,role:role.value,password:pw.value};
      pw.value="";
      try {
        await requestAccount("/admin/access",{token,method:"PUT",data});
        if(!alive()) return;
        await load(false,"Роль изменена. Пользователю нужно войти заново.");
      } catch(err) {
        if(err.status===401) errorMessage(err);
        else feedback.textContent=err.message;
      } finally {role.disabled=submit.disabled=cancel.disabled=false;}
    });
    panel.append(form);
    return panel;
  }
  function personView(data) {
    const p=data.person;
    const card=element("section","panel admin-card");
    const row=element("div","section-bar");
    row.append(adminIdentity(p,data.stamp),roleBadge(p.role));
    const facts=element("div","admin-facts");
    for(const [label,value] of [["Регистрация",adminDate(p.created)],["Последняя связь",adminDate(p.seen)],["Действующие сеансы",p.sessions]]) {
      const field=element("div");
      field.append(element("small","muted",label),element("strong","",String(value)));
      facts.append(field);
    }
    card.append(row,facts);
    const area=currentArea(p,data.stamp);
    if(area) card.append(element("p","admin-area","На связи · "+area));
    const tickets=element("section","panel admin-tickets");
    tickets.append(element("h2","","Учёба"));
    for(const [label,items] of [["Недавние билеты",data.lists.filter(r=>r.kind==="recent")],["Закладки",data.lists.filter(r=>r.kind==="saved")],["Выученные билеты",data.learned]]) {
      const group=element("details");
      group.append(element("summary","",label+" · "+items.length));
      for(const row of items) {
        const doc=topicIndex.get(row.topic);
        if(!doc) continue;
        const entry=link("","","/theory/"+row.topic);
        entry.append(element("strong","",adminTicket(row.topic)),element("span","",topicTitle(doc.topic)));
        if(row.stamp>1000000000000) entry.append(element("small","muted",adminDate(row.stamp)));
        group.append(entry);
      }
      tickets.append(group);
    }
    result.replaceChildren(card,adminMetrics([["Выучено",p.learned],["Закладки",p.saved],["Чаты",p.chats],["Вопросы",p.questions]]),permissions(p),tickets,timeline(data.feed));
  }
  async function load(automatic=false,success="") {
    if(!alive()) return;
    const key=++sequence;
    const params=new URLSearchParams(adminFilters);
    const path=detail ? "/admin/user?id="+section : section ? "/admin/events?"+pagePath : "/admin/users?"+params;
    reload.disabled=true;
    if(!automatic) note.textContent="Загружаю…";
    try {
      const data=await requestAccount(path,{token});
      if(!alive() || key!==sequence) return;
      if(detail) personView(data);
      else if(section) result.replaceChildren(timeline(data));
      else directory(data);
      note.classList.remove("error");
      note.textContent=success || (detail ? "События за последние 30 дней" : section==="access" ? "Кто и когда менял уровень доступа" : section==="activity" ? "Действия за последние 30 дней" :
        "Найдено "+data.found+" · Обновлено в "+new Date().toLocaleTimeString("ru"));
    } catch(e) {
      if(!alive() || key!==sequence) return;
      if(e.status===403) result.replaceChildren();
      errorMessage(e);
    } finally {if(sequence===key) reload.disabled=false;}
  }
  adminRefresh=()=>{
    if(!alive() || document.hidden || reload.disabled || detail || root.querySelector("[data-expanded]") || result.contains(document.activeElement)) return;
    load(true);
  };
  load();
}
setInterval(()=>adminRefresh?.(),30000);
