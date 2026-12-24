"use strict";

function attachments(files){
 const container=column();
 for(const f of files||[]){
  const anchor=element("a","camp-link",f.filename);
  anchor.href=new URL("/media?id="+encodeURIComponent(f.id),accountApi);
  anchor.target="_blank";anchor.rel="noopener noreferrer";
  if(f.mime.startsWith("image/")){
    const img=element("img","camp-image");img.loading="lazy";img.alt=f.filename;img.src=anchor.href;
    anchor.prepend(img);
  }
  container.append(anchor);
 }
 return container;
}
function noteIndex(root){
 const notes=campus.data.filter(n=>n.name.startsWith("note:")&&n.value);
 if(!notes.length) root.append(sheet(subhead("Пока нет записей"),smallCopy("Откройте билет и нажмите «Конспект». Выделяйте определения, комментируйте формулы и записывайте свои объяснения."),link("К билетам","secondary","/")));
 for(const n of notes){
  const id=n.name.slice(5);
  root.append(sheet(topicLink(id),smallCopy(n.value.text.slice(0,200)||n.value.marks[0]?.quote||""),tagLine("Выделений · "+n.value.marks.length)));
 }
}
function findQuote(article,mark){
 if(!article) return;
 const all=article.textContent;
 const start=all.startsWith(mark.quote,mark.start)?mark.start:all.indexOf(mark.quote);
 if(start<0) return;
 const iterator=document.createTreeWalker(article,NodeFilter.SHOW_TEXT),range=document.createRange();
 let offset=0,node,found=false;
 while((node=iterator.nextNode())){
  const end=offset+node.length;
  if(!found && end>start){range.setStart(node,start-offset);found=true;}
  if(found && end>=start+mark.quote.length){
   range.setEnd(node,start+mark.quote.length-offset);
   return range;
  }
  offset=end;
 }
}
function clearMarks(){
 for(const color of ["yellow","mint","rose"]) CSS.highlights?.delete("sessia-"+color);
}
function readerDesk(topic,article){
 const key="note:"+topic.id,notes=element("details","camp-fold"),feedback=element("details","camp-fold");
 const tools=box("camp-area camp-stack"),head=element("summary","","Конспект");
 notes.append(head);feedback.append(element("summary","","Предложить исправление"));
 const audio=link("Слушать","secondary","/listen/"+topic.id);
 audio.prepend(launch(["listen"]).querySelector(".glyph"));
 const nav=bar(audio);
 if(adminVerified) nav.append(link("Редактировать","text-button","/studio/"+topic.id));
 tools.append(nav,notes,feedback);
 if(topic.files?.length) tools.append(attachments(topic.files));
 if(!accountSession){
  for(const el of [feedback,notes]) el.append(link("Войти в аккаунт","camp-link","/profile"));
  return tools;
 }
 const correction=entry("",1800,"area");
 feedback.append(column(field("Что стоит исправить в билете?",correction),job("Отправить редактору",async()=>{
   await campusCall("/correction",{text:correction.value,topic:topic.id});
   correction.value="";feedback.open=false;flash("Исправление отправлено");
 },"secondary")));
 const status=smallCopy("Загрузка…");notes.append(status);
 const quick=button("＋ Выделить","camp-mark-button",()=>capture());
 quick.hidden=true;quick.onpointerdown=e=>e.preventDefault();
 tools.append(quick);
 let current,revision,marks=[],text,renderMarks,watch;
 function capture(){
  if(!current || !text){flash("Выделите фрагмент текста в билете.",true);return;}
  if(current.quote.length>600 || marks.length>=60){flash("До 600 символов в выделении и до 60 выделений на билет.",true);return;}
  marks.push({...current,color:"yellow",comment:""});
  current=null;quick.hidden=true;notes.open=true;
  renderMarks();notes.scrollIntoView({block:"start"});
  notes.querySelectorAll(".camp-mark input")[marks.length-1]?.focus({preventScroll:true});
  status.textContent="Выберите цвет и сохраните конспект.";
 }
 function track(){
  const selection=getSelection();
  if(!article||!selection.rangeCount||selection.isCollapsed||!article.contains(selection.anchorNode)||!article.contains(selection.focusNode)){
   quick.hidden=true;return;
  }
  const range=selection.getRangeAt(0),quote=range.toString();
  if(!quote.trim()) return;
  const before=document.createRange();before.selectNodeContents(article);before.setEnd(range.startContainer,range.startOffset);
  current={quote,start:before.toString().length};quick.hidden=false;
 }
 stopSession=()=>{document.removeEventListener("selectionchange",track);clearMarks();watch?.disconnect();};
 loadCampus().then(()=>{
  if(!tools.isConnected) return;
  if(adminVerified && !nav.querySelector('a[href^="#/studio"]')) nav.append(link("Редактировать","text-button","/studio/"+topic.id));
  const data=hubValue(key,{text:"",marks:[]});
  revision=hubRev(key);
  text=entry(data.text,12000,"area");text.rows=4;
  marks=structuredClone(data.marks);
  const list=column();
  function paint(){
   clearMarks();
   if(!CSS.highlights || !window.Highlight) return;
   for(const color of ["yellow","mint","rose"]){
    const ranges=marks.filter(m=>m.color===color).map(m=>findQuote(article,m)).filter(Boolean);
    if(ranges.length) CSS.highlights.set("sessia-"+color,new Highlight(...ranges));
   }
  }
  if(article){
    watch=new MutationObserver(paint);watch.observe(article,{childList:true,subtree:true});
    document.addEventListener("selectionchange",track);
  }
  renderMarks=()=>{
   list.replaceChildren();paint();
   head.textContent="Конспект"+(marks.length?" · "+marks.length:"");
   marks.forEach((m,i)=>{
    const comment=entry(m.comment,800),color=optionsList([["yellow","Лимон"],["mint","Мята"],["rose","Роза"]],m.color);
    color.setAttribute("aria-label","Цвет маркера");
    const quote=button(m.quote,"camp-quote",()=>{
     const r=findQuote(article,m);
     if(!r) return flash("В этой версии билета фрагмент изменён.",true);
     r.startContainer.parentElement.scrollIntoView({block:"center"});
     const sel=getSelection();sel.removeAllRanges();sel.addRange(r);
    });
    quote.dataset.color=m.color;
    comment.placeholder="Комментарий к фрагменту";
    comment.oninput=()=>{m.comment=comment.value;status.textContent="Есть несохранённые изменения";};
    color.onchange=()=>{m.color=quote.dataset.color=color.value;paint();status.textContent="Сохраните изменения";};
    list.append(box("camp-mark",quote,comment,bar(color,button("Убрать","text-button",()=>{marks.splice(i,1);renderMarks();status.textContent="Сохраните изменения";}))));
   });
  };
  renderMarks();
  text.oninput=()=>{status.textContent="Есть несохранённые изменения";};
  const save=job("Сохранить конспект",async()=>{
   const value=text.value.trim()||marks.length?{text:text.value,marks:structuredClone(marks)}:null;
   revision=await saveHub(key,value,revision);
   status.textContent=value?"Сохранено в аккаунте":"Конспект удалён";
   flash(status.textContent);
  });
  status.textContent="";
  notes.append(column(smallCopy("Выделите текст или формулу в билете и нажмите «＋ Выделить». Записи видны только вам."),field("Мои объяснения",text),list,
   bar(save,link("Все конспекты","text-button","/notebook")),status));
 }).catch(e=>status.textContent=e.message);
 return tools;
}
function audioPage(root,id){
 const saved=hubValue("audio",{}),valid=topicIndex.has(id),sets=structuredClone(hubValue("playlists",[]));
 let topic=valid?id:topicIndex.has(saved.topic)?saved.topic:topicIndex.keys().next().value;
 let part=saved.topic===topic?saved.part:0,revision=hubRev("audio"),saveQueue=Promise.resolve();
 let listIndex=valid?-1:(saved.list??-1),playing=false,serial=0,chunks=[],lastSync=0;
 let track=null,position=saved.topic===topic?saved.position:0,loading=false,controller,preference=saved.voice==="device"?"device":"studio";
 const synth=window.speechSynthesis,token=accountSession?.token,media=new Audio();
 media.preload="none";media.preservesPitch=true;media.setAttribute("playsinline","");
 const course=courses(false),pick=optionsList([]),speed=element("input");
 speed.type="range";speed.min="0.5";speed.max="2";speed.step="0.01";
 const localSpeed=accountSession?0.96:readLocal("sessia.voice-speed",0.96);
 speed.value=saved.pace===2?saved.speed:saved.speed&&![0.75,0.9,1].includes(saved.speed)?saved.speed:localSpeed;
 speed.setAttribute("aria-label","Темп речи");
 const rateLabel=element("output","speed-label");
 function paintRate(){
   rateLabel.textContent=(+speed.value).toFixed(2).replace(".",",")+"×";
   speed.setAttribute("aria-valuetext",rateLabel.textContent);
 }
 paintRate();
 const adjust=delta=>button(delta>0?"＋":"−","secondary",()=>{
   speed.value=(+speed.value+delta).toFixed(2);
   speed.oninput();speed.onchange();
 });
 const minus=adjust(-.01),plus=adjust(.01);
 minus.setAttribute("aria-label","Медленнее на одну сотую");plus.setAttribute("aria-label","Быстрее на одну сотую");
 const presets=bar(...[.85,.94,.96,1,1.15,1.5].map(n=>button(String(n).replace(".",",")+"×","rate-preset",()=>{
   speed.value=n;speed.oninput();speed.onchange();
 })));
 const rateControl=column(box("speed-row",minus,speed,plus,rateLabel),presets);
 let translatePosition=saved.topic===topic && saved.pace!==2;
 const voice=optionsList([["studio","Евгений · нейроголос"],["device","Голос устройства"]],preference);
 const caption=tagLine(""),excerpt=smallCopy(""),lists=column(),title=subhead(""),source=link("Открыть текст","text-button","/theory/"+topic);
 const play=button("Слушать","primary",()=>playing?pause():speak());
 const previous=button("Назад","secondary",()=>skip(-1)),next=button("Дальше","secondary",()=>skip(1));
 const seek=element("input"),elapsed=element("span"),duration=element("span"),hint=smallCopy("");
 seek.type="range";seek.min=0;seek.step=0.1;seek.setAttribute("aria-label","Позиция в записи");
 const timeline=box("narration-timeline",elapsed,seek,duration);
 const stamp=n=>Math.floor(n/60)+":"+String(Math.floor(n%60)).padStart(2,"0");
 const recorded=()=>!!track && voice.value==="studio";
 const currentTime=()=>Number.isFinite(position)?position:0;
 const notice=text=>{hint.textContent=text;};
 function persist(){
  if(!token || !campus || loading) return;
  const data={topic,part,pace:2,speed:+speed.value,list:listIndex,voice:preference,
    ...(recorded()?{position:Math.round(currentTime()*10)/10}:{})};
  saveQueue=saveQueue.then(async()=>{
   if(token!==accountSession?.token) return;
   revision=await saveHub("audio",data,revision);
  }).catch(e=>{if(root.isConnected) flash(e.message,true);});
  lastSync=Date.now();
 }
 function display(){
   const size=chunks.length;
   caption.textContent=loading?"Готовим плеер…":(sets[listIndex]?.title||"Фрагмент")+" · "+(size?part+1:0)+" / "+size;
   excerpt.textContent=loading?"":chunks[part]||"В билете пока нет текста для озвучивания.";
   play.dataset.playing=String(playing);
   followingText.textContent=chunks[part+1]||"";
   followingText.hidden=!followingText.textContent;
   followingLabel.hidden=followingText.hidden;
   play.disabled=loading||(!recorded()&&!synth)||!size;
   play.textContent=playing?"Пауза":recorded()&&currentTime()>0?"Продолжить":"Слушать";
   previous.disabled=loading||!size||part===0;
   next.disabled=loading||!size||part===size-1;
   timeline.hidden=!recorded();
   if(recorded()){
    seek.max=track.duration;seek.value=currentTime();
    elapsed.textContent=stamp(currentTime());duration.textContent=stamp(track.duration);
   }
 }
 function updatePosition(seconds){
   if(!recorded()) return;
   position=Math.min(track.duration,Math.max(0,seconds));
   let n=part;
   while(n>0 && track.cues[n][0]>position) n--;
   while(n+1<track.cues.length && track.cues[n+1][0]<=position) n++;
   if(n!==part){part=n;display();}
   elapsed.textContent=stamp(position);seek.value=position;
 }
 function halt(){
   ++serial;playing=false;
   if(!media.paused) media.pause();
   if(!recorded() && synth?.speaking) synth.cancel();
   if(studyClock) countStudy();
 }
 function pause(){
   if(playing && recorded() && media.readyState && !media.ended) updatePosition(media.currentTime);
   halt();display();persist();
 }
 function useVoice(resume){
   const t=topicIndex.get(topic).topic;
   if(recorded()){
     chunks=track.cues.map(c=>c[1]);
     part=Math.min(part,chunks.length-1);
     if(!Number.isFinite(position) || position>=track.duration) position=track.cues[part][0];
     if(translatePosition && track.pace===2 && Number.isFinite(track.cues[part][2])) position=track.cues[part][0]+Math.max(0,position-track.cues[part][2]);
     translatePosition=false;updatePosition(position);
     notice("Озвучено с помощью Silero. Сложные формулы и примеры кода сверяйте с текстом.");
   }else{
     const article=theoryArticle(t);
     chunks=[];
     for(const child of article.children){
      const text=child.textContent.replace(/\s+/g," ").trim();
      chunks.push(...(text.match(/.{1,190}(?:[.!?]\s|$)|.{1,190}(?:\s|$)|.{1,190}/g)||[]));
     }
     if(chunks.length) chunks.unshift(t.title);
     part=Math.min(part,Math.max(0,chunks.length-1));
     if(!synth) notice("Для этого билета нужен синтез речи на устройстве.");
     else if(t.edition) notice("Билет изменён в редакции. Актуальный текст читает устройство.");
     else if(!track) notice("Запись недоступна. Можно слушать голосом устройства или повторить загрузку позже.");
     else notice("Читает русский голос из настроек устройства.");
   }
   display();
   if(resume && !play.disabled) speak();
 }
 async function init(resume=false,changed=false){
   const e=topicIndex.get(topic);
   const version=({"ma-ticket-24":4,"ma-ticket-25":4,"ma-ticket-27":3,
                   "ma-ticket-28":4,"ma-ticket-29":4,"ma-ticket-30":5})[topic] ?? 2;
   sleeve.className="audio-cover subject-"+e.subject.id;
   title.textContent=shortName(e.subject)+" · "+ticketLabel(e.topic);course.value=e.subject.id;
   pick.replaceChildren(...e.subject.topics.map(t=>new Option(t.title,t.id)));pick.value=topic;
   source.href="#/theory/"+topic;
   controller?.abort();
   const request=new AbortController();controller=request;
   track=null;loading=true;chunks=[];voice.disabled=true;notice("");display();
   media.onplaying=media.onpause=media.onended=media.ontimeupdate=media.onerror=media.onplay=null;
   media.removeAttribute("src");media.load();
   if(!e.topic.edition){
    const timeout=setTimeout(()=>request.abort(),7500);
    try{
     const r=await fetch("./voice/"+encodeURIComponent(topic)+".json?pace="+version,{signal:request.signal});
     if(!r.ok) throw Error();
     const data=await r.json();
     if(request!==controller || !root.isConnected) return;
     if(data.cues?.length && data.duration>0) track=data;
    } catch {} finally {clearTimeout(timeout);}
   }
   if(request!==controller || !root.isConnected) return;
   loading=false;
   if(!media.canPlayType("audio/mp4")) track=null;
   voice.options[0].disabled=!track;
   voice.options[1].disabled=!synth;
   voice.value=track && (preference==="studio"||!synth)?"studio":"device";
   voice.disabled=!track||!synth;
   if(track){
    const active=()=>root.isConnected && controller===request && recorded();
    media.src="./voice/"+encodeURIComponent(topic)+".m4a?pace="+version;
    media.defaultPlaybackRate=+speed.value;
    media.ontimeupdate=()=>{
     if(!active() || media.seeking || media.paused) return;
     updatePosition(media.currentTime);
     if(Date.now()-lastSync>12000) persist();
    };
    media.onplaying=()=>{if(active() && !studyClock) resetClock();};
    media.onpause=()=>{
     if(!active() || !playing || media.ended || !media.paused) return;
     updatePosition(media.currentTime);pause();
    };
    media.onplay=()=>{
     if(active() && !media.paused){playing=true;display();if(!studyClock) resetClock();}
    };
    media.onended=()=>{if(active() && media.ended) finish();};
    media.onerror=()=>{if(active() && media.error) playbackError();};
   }
   useVoice(resume);if(changed) persist();
 }
 function change(id,index=-1,start=false){
   halt();translatePosition=false;topic=id;part=0;position=0;listIndex=index;init(start,true);
 }
 function finish(){
   const ids=sets[listIndex]?.ids,following=ids?.[ids.indexOf(topic)+1];
   if(following) change(following,listIndex,true);
   else {halt();part=0;position=0;display();persist();flash("Прослушано");}
 }
 function playbackError(){
   halt();display();
   notice("Не удалось воспроизвести запись. Проверьте соединение или выберите голос устройства.");
 }
 function speak(){
  if(!chunks.length || !root.isConnected || loading) return;
  const num=++serial;
  playing=true;display();
  if(recorded()){
    if(media.error) media.load();
    media.playbackRate=+speed.value;
    media.currentTime=currentTime();
    media.play().catch(e=>{
     if(num!==serial) return;
     if(e.name==="NotAllowedError"){halt();display();notice("Нажмите «Слушать», чтобы продолжить.");}
     else playbackError();
    });
    return;
  }
  if(!synth) return;
  synth.cancel();
  const speech=new SpeechSynthesisUtterance(chunks[part]);speech.lang="ru-RU";speech.rate=+speed.value;
  const voices=synth.getVoices().filter(v=>/^ru[-_]/i.test(v.lang));
  const preferred=voices.find(v=>/neural|premium|enhanced|natural|google/i.test(v.name));
  if(preferred) speech.voice=preferred;
  speech.onend=()=>{
   if(num!==serial || !root.isConnected) return;
   if(part+1<chunks.length){part++;if(Date.now()-lastSync>12000) persist();speak();}
   else finish();
  };
  speech.onerror=()=>{if(serial===num){pause();flash("Проверьте доступность русского голоса на устройстве.",true);}};
  synth.speak(speech);if(!studyClock) resetClock();
 }
 course.onchange=()=>{
   const s=subjects.find(s=>s.id===course.value);
   if(s.topics.length) change(s.topics[0].id);
   else {flash("У этого предмета пока нет билетов");course.value=topicIndex.get(topic).subject.id;}
 };
 pick.onchange=()=>change(pick.value);
 speed.oninput=()=>{
   paintRate();
   if(recorded()) media.defaultPlaybackRate=media.playbackRate=+speed.value;
 };
 speed.onchange=()=>{
   if(!accountSession) storeLocal("sessia.voice-speed",+speed.value);
   persist();
   if(!recorded()&&playing) speak();
 };
 voice.onchange=()=>{
   const resume=playing;
   halt();synth?.cancel();preference=voice.value;
   position=undefined;useVoice(resume);persist();
 };
 seek.oninput=()=>{
   if(!recorded()) return;
   updatePosition(+seek.value);media.currentTime=position;display();
 };
 seek.onchange=persist;
 function skip(by){
   if(!chunks.length) return;
   part=Math.min(chunks.length-1,Math.max(0,part+by));
   if(recorded()){position=track.cues[part][0];media.currentTime=position;}
   display();persist();if(playing && !recorded()) speak();
 }
 const sleeve=box("audio-cover",box("cover"));
 const controls=box("narration-controls",previous,play,next);
 const player=sheet(box("now-playing",sleeve,column(caption,title)),timeline,controls,
   rateControl,field("Голос",voice),hint);
 player.classList.add("audio-player");
 const followingLabel=tagLine("Дальше"),followingText=smallCopy("");
 const transcript=sheet(subhead("Сейчас в билете"),excerpt,followingLabel,followingText,source);
 transcript.classList.add("transcript");
 root.append(box("camp-pair",field("Предмет",course),field("Билет",pick)),box("audio-space",player,transcript));
 init();
 const checkpoint=()=>{if(document.hidden && playing) persist();};
 document.addEventListener("visibilitychange",checkpoint);
 stopSession=()=>{
  document.removeEventListener("visibilitychange",checkpoint);
  controller?.abort();controller=null;
  if(playing) pause();
  media.removeAttribute("src");media.load();
 };
 if(!accountSession){root.append(link("Войти для создания плейлистов","secondary","/profile"));return;}
 const name=entry("",60);
 let listRev=hubRev("playlists");
 async function update(next){
   listRev=await saveHub("playlists",next,listRev);
   sets.splice(0,sets.length,...structuredClone(next));paint();
 }
 function paint(){
   lists.replaceChildren();
   sets.forEach((p,i)=>{
    const panel=sheet(subhead(p.title),bar(job("Добавить текущий билет",async()=>{
     if(p.ids.includes(topic)) throw Error("Билет уже в списке");
     const next=structuredClone(sets);next[i].ids.push(topic);await update(next);
    },"secondary"),job("Удалить список",async()=>{
     if(!confirm("Удалить плейлист «"+p.title+"»?")) return;
     await update(sets.filter((_,idx)=>idx!==i));listIndex=-1;display();persist();
    },"text-button")));
    for(const tid of p.ids) panel.append(box("camp-list-item",button("▶  "+topicIndex.get(tid)?.topic.title,"camp-choice",()=>change(tid,i,true)),
      job("Убрать",async()=>{const next=structuredClone(sets);next[i].ids=next[i].ids.filter(x=>x!==tid);await update(next);},"text-button")));
    lists.append(panel);
   });
 }
 root.append(subhead("Плейлисты"),sheet(field("Новый плейлист",name),job("Создать с текущим билетом",async()=>{
  if(!name.value.trim()) throw Error("Введите название.");
  await update([...sets,{title:name.value.trim(),ids:[topic]}]);name.value="";
 },"secondary")),lists);
 paint();
}
