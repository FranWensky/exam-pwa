"use strict";

function seenNews(){
  return accountSession?hubValue("seen",0):readLocal("sessia.news-seen",0);
}

function noticeLink(target) {
  const [,page,id]=(target||"").split("/");
  if(page==="subject"){
    const course=subjects.find(s=>s.id===id);
    if(course) return link(subjectName(course),"camp-link",target);
  }
  if(page==="theory"){
    const record=topicIndex.get(id);
    if(record) return link(shortName(record.subject)+" · "+ticketLabel(record.topic),"camp-link",target);
  }
  if(["campus","practice","duel","plan","listen","oral","notebook","awards"].includes(page))return link(page==="practice"?"Тренировка":toolsMap[page][0],"camp-link","/"+page);
}

function broadcastForm(){
  const form=element("details","camp-fold broadcast");
  const input=entry("",600,"area");
  input.placeholder="Например, к завтрашней консультации повторите формулу Тейлора.";
  const destination=optionsList([["","Без ссылки"],["material","Предмет или билет"],["campus","Мой день"],["practice","Тренировка"],["plan","План"],["duel","Дуэль"],["oral","Экзамен"],["listen","Аудио"],["notebook","Конспекты"],["awards","Награды"]]);
  const course=courses(false),ticket=optionsList([]);
  const fields=box("camp-pair",field("Предмет",course),field("Билет",ticket));
  function populate(){
    const s=subjects.find(s=>s.id===course.value);
    ticket.replaceChildren(new Option("Весь предмет",""),...(s?.topics||[]).map(t=>new Option(t.title,t.id)));
  }
  course.onchange=populate;populate();
  destination.onchange=()=>fields.hidden=destination.value!=="material";
  destination.onchange();
  const preview=column();
  const compose=column(field("Текст уведомления",input),field("Куда перейти",destination),fields);
  const review=button("Предпросмотр","primary",()=>{
    if(!input.value.trim()){input.focus();return;}
    const material=destination.value==="material";
    const payload={action:"send",text:input.value.trim(),course:material?course.value:"",topic:material?ticket.value:"",section:material?"":destination.value};
    const target=payload.topic?"/theory/"+payload.topic:payload.course?"/subject/"+payload.course:payload.section?"/"+payload.section:"";
    const card=sheet(tagLine("Предпросмотр"),element("p","camp-snippet",payload.text));
    const a=noticeLink(target);
    if(a)card.append(a);
    const cancel=button("Изменить","secondary",()=>{preview.replaceChildren();compose.hidden=false;});
    const send=job("Отправить всем",async()=>{
      cancel.disabled=true;
      try{await campusCall("/notifications",payload);}
      catch(error){cancel.disabled=false;throw error;}
      preview.replaceChildren(smallCopy("Уведомление опубликовано."));
      input.value="";flash("Уведомление опубликовано");
      await refreshCatalog().catch(()=>{});
      if(form.isConnected && app.dataset.page==="news")render(true);
    });
    preview.replaceChildren(card,smallCopy("Сообщение увидят все посетители сайта. Подписчикам отправится push. Не указывайте личные данные."),box("camp-pair",cancel,send));
    compose.hidden=true;
  });
  compose.append(review);
  form.append(element("summary","","Создать рассылку"),compose,preview);
  return form;
}

async function deviceSetting(node){
  if(!accountSession){node.append(link("Войти для настройки уведомлений","text-button","/profile"));return;}
  if(!("serviceWorker" in navigator)||!("PushManager" in window)||!("Notification" in window)){
    node.append(smallCopy("Здесь доступны уведомления на сайте. На iPhone установите сайт на экран «Домой» и откройте его оттуда для настройки push."));
    return;
  }
  const [{key},reg]=await Promise.all([campusCall("/notifications"),navigator.serviceWorker.getRegistration()]);
  if(!reg?.active||!key)return;
  const subscription=await reg.pushManager.getSubscription();
  const current=subscription&&readLocal("sessia.push-owner",null)===accountSession.profile.id;
  const toggle=job(current?"Отключить на этом устройстве":"Включить push на этом устройстве",async()=>{
    if(current){
      await campusCall("/notifications",{action:"disable",endpoint:subscription.endpoint});
      await subscription.unsubscribe();
      storeLocal("sessia.push-owner",null);
    }else{
      const permission=await Notification.requestPermission();
      if(permission!=="granted")throw Error("Для push разрешите уведомления в настройках браузера.");
      const sub=subscription||await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
      try{await campusCall("/notifications",{action:"enable",endpoint:sub.endpoint});}
      catch(e){if(!subscription)await sub.unsubscribe();throw e;}
      storeLocal("sessia.push-owner",accountSession.profile.id);
    }
    node.replaceChildren();await deviceSetting(node);
  },"secondary");
  node.append(toggle);
}

async function newsPage(root){
  await refreshCatalog().catch(()=>{});
  if(!root.isConnected)return;
  const {news}=publicationData;
  if(accountSession?.profile.role==="owner"&&adminVerified)root.append(broadcastForm());
  const prefs=column();
  root.append(prefs);
  deviceSetting(prefs).catch(()=>prefs.append(smallCopy("Настройки push временно недоступны.")));
  if(!news.length) root.append(sheet(subhead("Пока нет уведомлений"),smallCopy("Здесь появятся сообщения о материалах и экзаменах.")));
  for(const n of news){
    const row=sheet(tagLine((n.id>seenNews()?"Новое · ":"")+prettyDate(n.stamp,true)),element("p","camp-snippet",n.text));
    const action=noticeLink(n.target);
    if(action)row.append(action);
    root.append(row);
  }
  if(news[0]?.id>seenNews()){
    if(accountSession) await saveHub("seen",news[0].id).catch(()=>{});
    else storeLocal("sessia.news-seen",news[0].id);
  }
  document.getElementById("announcements").classList.toggle("unread",news[0]?.id>seenNews());
}

async function checkNotices(){
  if(!accountApi||document.hidden||!refreshCatalog)return;
  try{
    const {notice}=await requestAccount("/latest");
    if(!notice||notice.id<=(publicationData.news[0]?.id||0))return;
    if(!await refreshCatalog()||notice.id<=seenNews())return;
    document.getElementById("announcements").classList.add("unread");
    if(app.dataset.page==="news"&&!app.querySelector(".broadcast[open]"))render(true);
    else {
      document.querySelector(".notice-alert")?.remove();
      const banner=link("Новое уведомление · "+notice.text.slice(0,100),"notice-alert","/news");
      banner.setAttribute("role","status");document.body.append(banner);
      banner.onclick=()=>banner.remove();
      setTimeout(()=>banner.remove(),10000);
    }
  }catch{}
}
setInterval(checkNotices,60000);
if("serviceWorker" in navigator)navigator.serviceWorker.addEventListener("message",e=>{if(e.data==="news")checkNotices();});
