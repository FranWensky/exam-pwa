"use strict";

const dateDigits=n=>String(n).padStart(2,"0");
const displayDate=iso=>iso.split("-").reverse().join(".");
function parseStudyDate(text){
 const raw=text.trim();
 const iso=raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
 const local=raw.match(/^(\d{1,2})[./\- ](\d{1,2})[./\- ](\d{4})$/)||raw.match(/^(\d{2})(\d{2})(\d{4})$/);
 if(!iso&&!local)return null;
 const value=iso?raw:[local[3],dateDigits(local[2]),dateDigits(local[1])].join("-");
 const time=Date.parse(value);
 return Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===value?value:null;
}

function studyDate(label,initial,{min="0001-01-01",max="2100-12-31",optional=false,onCommit}={}){
 const touch=matchMedia("(pointer: coarse)").matches||(navigator.maxTouchPoints>0&&innerWidth<800);
 const input=entry(displayDate(initial),24);
 input.placeholder="ДД.ММ.ГГГГ";
 input.autocomplete="off";
 input.setAttribute("aria-label",label);
 const error=smallCopy("");
 error.setAttribute("role","alert");
 const row=box("date-line");
 const root=box("study-date",row,error);
 let confirmed=initial;
 const trigger=button("","date-trigger",openPicker);
 trigger.setAttribute("aria-label","Выбрать дату · "+label);
 trigger.append(icon("day"));
 const caption=element("span");
 function reflect(){
  caption.textContent=displayDate(confirmed)||"Дата";
  trigger.setAttribute("aria-label",label+" · "+(displayDate(confirmed)||"Выбрать дату"));
 }
 function warn(text){
  error.textContent=text;
  input.setAttribute("aria-invalid",String(!!text));
 }
 function read(){
  const raw=input.value.trim();
  if(!raw&&optional)return "";
  const value=parseStudyDate(raw);
  if(!value)warn("Введи дату в формате ДД.ММ.ГГГГ");
  else if(value<min)warn("Выбери дату с "+displayDate(min));
  else if(value>max)warn("Выбери дату до "+displayDate(max)+" включительно");
  else{warn("");return value;}
  return null;
 }
 function accept(value){
  input.value=displayDate(value);
  warn("");
  if(confirmed===value)return;
  confirmed=value;
  reflect();
  onCommit?.(value);
 }
 function commit(){
  const value=read();
  if(value===null)return false;
  accept(value);
  return true;
 }

 // Keep the text editable until the end of the edit, including paste and selection replacement.
 input.oninput=()=>warn("");
 input.onblur=commit;
 input.onkeydown=e=>{
  if(e.key==="Enter"&&!e.isComposing){e.preventDefault();if(commit())input.blur();}
  if(e.key==="Escape"&&input.value!==displayDate(confirmed)){
   e.preventDefault();e.stopPropagation();accept(confirmed);
  }
 };
 const calendar=element("input","date-calendar");
 calendar.type="date";calendar.tabIndex=-1;
 calendar.setAttribute("aria-hidden","true");
 calendar.min=min;calendar.max=max;
 calendar.onchange=()=>{if(calendar.validity.valid&&(calendar.value||optional))accept(calendar.value);};
 function openPicker(){
  if(!touch&&calendar.showPicker){
   calendar.value=confirmed;
   try{calendar.showPicker();return;}catch{/* Embedded browsers can block native pickers. */}
  }
  openDateWheels(label,confirmed,{min,max,optional},accept);
 }
 if(touch){
  trigger.append(caption);reflect();row.append(trigger);
 }else row.append(input,trigger,calendar);
 return {root,read,commit,focus:()=> (touch?trigger:input).focus()};
}

function openDateWheels(label,value,{min,max,optional},apply){
 const d=element("dialog","date-sheet");
 d.setAttribute("aria-label",label);
 const cancel=button("Отмена","",()=>d.close());
 const done=button("Готово","",()=>{const result=current();d.close();apply(result);});
 const title=element("strong","",label);
 const wheels=box("date-wheels");
 d.append(box("date-actions",cancel,title,done),wheels);
 const today=todayKey();
 const initial=value||today;
 const start=initial<min?min:initial>max?max:initial;
 const [year,month,day]=start.split("-").map(Number);
 const earliest=Math.max(+min.slice(0,4),Math.min(year,+today.slice(0,4)-10));
 const months="января февраля марта апреля мая июня июля августа сентября октября ноября декабря".split(" ");
 const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
 function wheel(name,format=String){
  const el=element("div","date-wheel");
  el.tabIndex=0;
  el.setAttribute("role","spinbutton");
  el.setAttribute("aria-label",name);
  wheels.append(el);
  let low,high,active;
  const step=()=>el.firstElementChild.offsetHeight;
  const selected=()=>clamp(low+Math.round(el.scrollTop/step()),low,high);
  function paint(){
   const n=selected();
   if(active===n)return;
   if(active!=null)el.children[active-low]?.classList.remove("chosen");
   active=n;
   el.children[n-low].classList.add("chosen");
   el.setAttribute("aria-valuenow",n);
   el.setAttribute("aria-valuetext",format(n));
  }
  function select(n){
   el.scrollTop=(clamp(n,low,high)-low)*step();
   paint();
  }
  function range(a,b,n){
   if(a===low&&b===high)return;
   low=a;high=b;active=null;
   const items=[];
   for(let i=a;i<=b;i++){
    const item=element("span","",format(i));
    item.setAttribute("aria-hidden","true");
    items.push(item);
   }
   el.replaceChildren(...items);
   el.setAttribute("aria-valuemin",a);
   el.setAttribute("aria-valuemax",b);
   select(n);
  }
  el.onscroll=()=>{paint();sync();};
  el.onclick=e=>{
   if(e.target.parentNode!==el)return;
   select(low+Array.prototype.indexOf.call(el.children,e.target));sync();
  };
  el.onkeydown=e=>{
   const n=selected();
   const next={ArrowDown:n+1,ArrowUp:n-1,PageDown:n+5,PageUp:n-5,Home:low,End:high}[e.key];
   if(typeof next==="number"){e.preventDefault();select(next);sync();}
  };
  return {range,selected,select};
 }
 const days=wheel("День"),monthsWheel=wheel("Месяц",n=>months[n-1]),years=wheel("Год");
 function sync(m=monthsWheel.selected(),dayOfMonth=days.selected()){
  const y=years.selected();
  monthsWheel.range(y===+min.slice(0,4)?+min.slice(5,7):1,y===+max.slice(0,4)?+max.slice(5,7):12,m);
  const month=monthsWheel.selected(),prefix=y+"-"+dateDigits(month);
  const last=new Date(Date.UTC(y,month,0)).getUTCDate();
  days.range(prefix===min.slice(0,7)?+min.slice(8):1,prefix===max.slice(0,7)?+max.slice(8):last,dayOfMonth);
 }
 function current(){
  sync();
  return [years.selected(),dateDigits(monthsWheel.selected()),dateDigits(days.selected())].join("-");
 }
 const shortcuts=box("date-shortcuts");
 if(today>=min&&today<=max)shortcuts.append(button("Сегодня","",()=>{
  const [y,m,n]=today.split("-").map(Number);
  years.select(y);sync(m,n);monthsWheel.select(m);sync(m,n);days.select(n);
 }));
 if(optional&&value)shortcuts.append(button("Убрать дату","date-clear",()=>{d.close();apply("");}));
 if(shortcuts.childElementCount)d.append(shortcuts);
 d.addEventListener("close",()=>d.remove(),{once:true});
 window.addEventListener("hashchange",()=>d.close(),{signal:dialogSignal(d)});
 d.onclick=e=>{if(e.target===d&&e.clientY<d.getBoundingClientRect().top)d.close();};
 document.body.append(d);
 d.showModal();
 years.range(earliest,+max.slice(0,4),year);
 sync(month,day);
}
