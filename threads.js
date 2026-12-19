"use strict";

// Only the active selection and unsent drafts live in memory. Reset on account changes.
let tutorWorkspace={chosen:"",drafts:new Map()};

function threadPanel({dialog,token,current,choose,clear,title,refresh}) {
  const panel=element("aside","threads");
  panel.setAttribute("aria-label","Мои чаты");
  const bar=element("div","threads-bar");
  const back=button("Назад","text-button",()=>toggle(false));
  const open=button("Чаты","text-button threads-open",()=>toggle(true));
  open.setAttribute("aria-expanded","false");
  const create=button("+ Новый чат","primary threads-new",()=>mutate("new"));
  const quick=button("+","icon-button threads-quick",()=>mutate("new"));
  quick.setAttribute("aria-label","Создать чат");
  bar.append(element("strong","","Мои чаты"),back);
  const list=element("div","threads-list");
  const feedback=element("small","threads-note","");
  feedback.setAttribute("role","status");
  panel.append(bar,create,feedback,list);
  const date=new Intl.DateTimeFormat("ru",{day:"numeric",month:"short"});
  let entries=[],editing="",working=false,sequence=0;
  let active=tutorWorkspace.chosen;
  let loaded=false;
  const url="/assistant/chats";
  function toggle(value) {
    dialog.classList.toggle("show-threads",value);
    open.setAttribute("aria-expanded",String(value));
    if(value) {create.focus();refresh();}
    else {editing="";render();open.focus();}
  }
  dialog.addEventListener("cancel",e=>{
    if(dialog.classList.contains("show-threads")) {e.preventDefault();toggle(false);}
  });
  function updateTitle() {
    const row=entries.find(r=>r.id===active);
    title.textContent=row?.title || "Новый чат";
    title.title=title.textContent;
  }
  function select(key) {
    if(working || !current()) return;
    if(active===key) {toggle(false);return;}
    choose(key);
  }
  async function load() {
    if(working) return;
    const run=++sequence, rows=[];
    let more=true;
    while(more) {
      const result=await requestAccount(url+"?offset="+rows.length,{token});
      if(!current() || run!==sequence || !dialog.open) return;
      rows.push(...result.chats);
      more=result.more && result.chats.length>0;
    }
    const changed=!loaded || JSON.stringify(rows)!==JSON.stringify(entries);
    entries=[...new Map(rows.map(row=>[row.id,row])).values()];
    if(!loaded && !active) active=entries[0]?.id || "";
    loaded=true;
    if(active && !entries.some(row=>row.id===active)) {
      tutorWorkspace.drafts.delete(active);
      choose(entries[0]?.id || "",true);
      return;
    }
    tutorWorkspace.chosen=active;
    updateTitle();
    if(changed && !editing) render();
  }
  async function mutate(action,row,value) {
    if(working || !current()) return;
    working=create.disabled=quick.disabled=true;
    sequence++;
    feedback.textContent="";
    try {
      const data=action==="new" ? {} : {action,chat:row.id,version:row.version,...(action==="rename"?{title:value}:{lastId:row.lastId})};
      const result=await requestAccount(url,{method:action==="new"?"POST":"PUT",token,data});
      if(!current()) return;
      editing="";
      if(action==="new") {choose(result.id);return;}
      if(action==="delete") {
        entries=entries.filter(c=>c.id!==row.id);
        tutorWorkspace.drafts.delete(row.id);
        if(row.id===active) {choose(entries[0]?.id || "",true);return;}
      } else {
        const updated=entries.find(c=>c.id===row.id);
        if(updated) Object.assign(updated,result);
      }
      updateTitle();
      render();
    } catch(error) {
      if(!current()) return;
      feedback.textContent=error.status===409 ? "Чат изменился. Проверь его и повтори действие." :
        error.status===400 ? "Проверь название чата." : "Действие не выполнено. Проверь подключение.";
      if(error.status===409) {editing="";render();}
    } finally {
      working=create.disabled=quick.disabled=false;
      if(current()) refresh();
    }
  }
  function edit(row,action) {
    if(working) return;
    editing=action ? row.id+":"+action : "";
    feedback.textContent="";
    render();
    const box=list.querySelector(".thread-tools");
    box?.scrollIntoView({block:"nearest"});
    const input=box?.querySelector("input");
    if(input) {input.focus();input.select();}
    else box?.querySelector("button")?.focus();
  }
  function tools(row,action) {
    const box=element("form","thread-tools");
    const cancel=button("Отмена","",()=>edit(row,""));
    box.addEventListener("submit",e=>e.preventDefault());
    box.addEventListener("keydown",e=>{
      if(e.key==="Escape"){e.preventDefault();edit(row,"");}
    });
    if(action==="menu") {
      box.append(button("Переименовать","",()=>edit(row,"rename")));
      if(row.id===active && row.lastId) box.append(button("Очистить сообщения","",()=>{
        toggle(false);clear();
      }));
      box.append(button("Удалить чат","thread-danger",()=>edit(row,"delete")));
    } else if(action==="rename") {
      const input=element("input");
      input.type="text";
      input.required=true;
      input.maxLength=80;
      input.setAttribute("aria-label","Название чата");
      input.value=row.title;
      const save=element("button","","Сохранить");
      save.type="submit";
      box.addEventListener("submit",()=>{
        if(input.value.trim()) mutate("rename",row,input.value.trim());
        else {feedback.textContent="Введи название чата.";input.focus();}
      });
      box.append(input,save,cancel);
    } else {
      box.append(element("p","","Удалить «"+row.title+"» вместе со всеми сообщениями на всех устройствах?"),cancel,
        button("Удалить","thread-danger",()=>mutate("delete",row)));
    }
    return box;
  }
  function render() {
    const scroll=list.scrollTop;
    list.replaceChildren();
    if(!entries.length && loaded) list.append(element("p","muted","Здесь появятся твои чаты."));
    for(const row of entries) {
      const item=element("div","thread-row");
      const pick=button("","thread-pick",()=>select(row.id));
      const selected=row.id===active;
      pick.setAttribute("aria-current",String(selected));
      pick.title=row.title;
      pick.append(element("span","",row.title),element("small","",row.updated ? date.format(row.updated) : "Пока нет сообщений"));
      const menu=button("•••","thread-more",()=>edit(row,editing.startsWith(row.id+":")?"":"menu"));
      menu.setAttribute("aria-label","Действия с чатом «"+row.title+"»");
      menu.setAttribute("aria-expanded",String(editing.startsWith(row.id+":")));
      item.append(pick,menu);
      if(editing.startsWith(row.id+":")) item.append(tools(row,editing.split(":")[1]));
      list.append(item);
    }
    list.scrollTop=scroll;
  }
  async function ensure() {
    if(active || !loaded) return active;
    const row=await requestAccount(url,{method:"POST",data:{},token});
    if(current()) tutorWorkspace.chosen=active=row.id;
    return row.id;
  }
  function forget() {
    entries=[];active=editing="";loaded=false;sequence++;
    tutorWorkspace={chosen:"",drafts:new Map()};
    updateTitle();render();
  }
  return {panel,open,quick,load,ensure,forget,get key(){return active;},get ready(){return loaded;}};
}
