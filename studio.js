"use strict";

async function newsPage(root){
 await refreshCatalog();
 const {news}=publicationData;
 if(!news.length) root.append(sheet(subhead("Пока нет объявлений"),smallCopy("Здесь будут новости о материалах и экзаменах.")));
 for(const n of news) root.append(sheet(tagLine(prettyDate(n.stamp,true)),element("p","camp-snippet",n.text)));
 if(accountSession && news[0]?.id>hubValue("seen",0)) await saveHub("seen",news[0].id);
}
function encodeAttachment(file){
 if(file.size>6291456) throw Error("Файл больше 6 МБ.");
 return new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>resolve(reader.result.split(",")[1]);
  reader.onerror=()=>reject(Error("Не удалось прочитать файл."));
  reader.readAsDataURL(file);
 });
}
async function studioPage(root,id){
 const [{inbox}]=await Promise.all([campusCall("/studio"),refreshCatalog()]);
 if(!root.isConnected) return;
 const course=courses(false),pick=optionsList([]),editor=column(),suggestions=column();
 const types=optionsList([["ticket","Билет"],["course","Предмет"]]);
 const note=entry("",600,"area");
 const announce=element("details","camp-fold");
 announce.append(element("summary","","Объявление для всех"),column(field("Текст уведомления на сайте",note),job("Опубликовать объявление",async()=>{
   if(!note.value.trim()) throw Error("Введите текст.");
   await campusCall("/studio",{action:"announce",text:note.value});await refreshCatalog();note.value="";flash("Объявление опубликовано");
 })));
 root.append(announce,suggestions,sheet(box("camp-pair",field("Раздел",types),field("Предмет",course)),field("Материал",pick)),editor);
 function current(){return subjects.find(s=>s.id===course.value);}
 function populate(target){
  const options=types.value==="ticket"?current().topics.map(t=>[t.id,t.title]):subjects.map(s=>[s.id,subjectName(s)]);
  pick.replaceChildren(new Option(types.value==="ticket"?"＋ Новый билет":"＋ Новый предмет",""),...options.map(([id,text])=>new Option(text,id)));
  pick.value=target||"";
  course.parentElement.hidden=types.value==="course";
 }
 function openTicket(tid,request){
  types.value="ticket";course.value=topicIndex.get(tid)?.subject.id||subjects[0].id;
  populate(tid);edit(request);
 }
 if(inbox.length){
   const queue=element("details","camp-fold");
   queue.append(element("summary","","Исправления от студентов · "+inbox.length));
   for(const suggestion of inbox) queue.append(sheet(tagLine(prettyDate(suggestion.stamp,true)),topicLink(suggestion.topic),smallCopy(suggestion.text),
    bar(button("Рассмотреть","secondary",()=>{openTicket(suggestion.topic,suggestion);editor.scrollIntoView({block:"start"});}),
     job("Отклонить",async()=>{await campusCall("/studio",{action:"dismiss",id:suggestion.id});render(true);},"text-button"))));
   suggestions.append(queue);
 }
 types.onchange=course.onchange=()=>{populate();edit();};pick.onchange=()=>edit();
 function edit(suggestion){
  const kind=types.value,item=pick.value,isTicket=kind==="ticket",s=isTicket?current():subjects.find(s=>s.id===item);
  const t=isTicket?topicIndex.get(item)?.topic:null;
  const last=publicationData.changes.find(r=>r.item===item);
  const base={kind,item,course:s?.id,parent:last?.id||0};
  const form=sheet(tagLine((item?"Изменение":"Создание")+" · "+(isTicket?"Билет":"Предмет")));
  editor.replaceChildren(form);
  if(suggestion) form.append(smallCopy("Предложено студентом"),element("p","camp-snippet",suggestion.text));
  const title=entry(t?topicTitle(t):isTicket||!s?"":subjectName(s),450);
  form.append(field("Название",title));
  const text=entry(last?.text||"",60000,"area"),replace=entry(!!last?.replace,1,"checkbox");
  const files=(t?.files||[]).slice(),upload=element("input"),assets=column(),preview=column();
  upload.type="file";upload.multiple=true;upload.accept=".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp";
  const original=baseCourses.find(c=>c.id===s?.id);
  const hasBase=isTicket?original?.topics.some(x=>x.id===item):!!original;
  const refreshFiles=()=>assets.replaceChildren(...files.map((f,i)=>bar(element("span","",f.filename),button("Убрать","text-button",()=>{files.splice(i,1);refreshFiles();}))));
  if(isTicket){
    text.rows=10;text.placeholder="Текст ответа. Формулы можно вводить в LaTeX.";
    if(hasBase){
      const option=element("label","camp-row");option.append(replace,"Заменить исходный ответ");
      form.append(option,smallCopy("Без замены текст добавится к исходному конспекту. При замене исходное оформление доступно в истории."),button("Вставить исходный текст для правки","text-button",()=>{
       if(text.value && !confirm("Заменить содержимое поля исходным текстом?")) return;
       const src=original.topics.find(x=>x.id===item);
       text.value=src.blocks.map(b=>b.text||theoryBlock(b).textContent).join("\n\n");
       replace.checked=true;
      }));
    }
    const add=(what)=>{text.setRangeText(what,text.selectionStart,text.selectionEnd,"end");text.focus();};
    refreshFiles();
    form.append(field("Ответ",text),bar(button("＋ Формула","secondary",()=>add(" $a^2+b^2=c^2$ ")),button("Предпросмотр","secondary",()=>preview.replaceChildren(tutorText(text.value),attachments(files)))),preview,
     field("Вложения · PDF, Word, PNG, JPEG, WebP",upload),smallCopy("До 8 файлов по 6 МБ. При публикации файлы становятся доступны по прямой ссылке. Текст документов не импортируется."),assets);
  }
  async function publish(payload){
    const result=await campusCall("/studio",{...base,...payload});
    await refreshCatalog();flash("Материал опубликован");
    if(!editor.isConnected) return;
    if(isTicket) location.hash="/theory/"+result.item;
    else location.hash="/subject/"+result.item;
  }
  form.append(job(suggestion?"Принять и опубликовать":"Опубликовать",async()=>{
    if(!title.value.trim()) throw Error("Введите название.");
    if(files.length+upload.files.length>8) throw Error("Максимум 8 вложений.");
    if(!confirm("Опубликовать изменения для всех пользователей сайта?")) return;
    for(const f of upload.files){
      const result=await campusCall("/upload",{filename:f.name,encoded:await encodeAttachment(f)});
      files.push(result);refreshFiles();
    }
    upload.value="";
    await publish({title:title.value,text:text.value,replace:!hasBase||replace.checked,files:files.map(f=>f.id),suggestion:suggestion?.id});
  }));
  if(last){
   const history=element("details","camp-fold");
   history.append(element("summary","","История версий"));
   const restore=(label,payload)=>job(label,async()=>{
     if(confirm("Вернуть эту версию для всех пользователей?")) await publish(payload);
   },"secondary");
   if(hasBase) history.append(restore("Вернуть исходный материал",{original:true}));
   campusCall("/studio?item="+encodeURIComponent(item)).then(data=>{
     for(const r of data.history){
       history.append(sheet(tagLine("Версия "+r.id+" · "+prettyDate(r.stamp,true)),smallCopy(r.title),
         r.id===last.id?smallCopy("Текущая версия"):restore("Восстановить",{restore:r.id})));
     }
   }).catch(e=>history.append(smallCopy(e.message)));
   editor.append(history);
  }
 }
 openTicket(id);
}
