import {questions} from "./questions.mjs";
import {statement,body,limit} from "./http.mjs";
import {catalog,guideFor,rows,fail,text} from "./editorial.mjs";
import {randomHex,digest} from "./password.mjs";
import {oralModel} from "./tutor.mjs";
import {hasSecret} from "../guide.js";

const day=(stamp=Date.now())=>new Date(stamp+10800000).toISOString().slice(0,10);
const prices={pilot:20,star:50,phones:80,winter:110};
export const points=(env,id,key,value)=>statement(env,`INSERT INTO study_points VALUES(?,?,?,?)
 ON CONFLICT(user_id,reason) DO UPDATE SET points=MAX(points,excluded.points)`,id,key,value,Date.now());
const totalSQL="SELECT COALESCE(SUM(MAX(points,0)),0) AS xp,COALESCE(SUM(points),0) AS balance FROM study_points WHERE user_id=?";
export async function dashboard(env,id) {
 const [data,days,score,purchases,exams,rooms,weak,completed,bests]=await Promise.all([
  rows(env,"SELECT name,payload,rev FROM study_data WHERE user_id=?",id),
  rows(env,"SELECT day,seconds FROM study_days WHERE user_id=? ORDER BY day DESC LIMIT 366",id),
  statement(env,totalSQL,id).first(),
  rows(env,"SELECT reason FROM study_points WHERE user_id=? AND points<0",id),
  rows(env,"SELECT id,topic,started,stage,score FROM study_exams WHERE user_id=? ORDER BY started DESC LIMIT 100",id),
  rows(env,`SELECT id,subject,started,created FROM duel_rooms WHERE (host=? OR guest=?) ORDER BY created DESC LIMIT 12`,id,id),
  rows(env,"SELECT reason FROM study_points WHERE user_id=? AND reason LIKE 'duel:%' LIMIT 200",id),
  rows(env,"SELECT substr(reason,7) AS topic FROM study_points WHERE user_id=? AND stamp>=? AND reason LIKE 'learn:%'",id,Date.parse(day())-10800000),
  rows(env,"SELECT topic,score,best FROM (SELECT topic,score,MAX(score) OVER (PARTITION BY topic) AS best,row_number() OVER (PARTITION BY topic ORDER BY started DESC) AS rn FROM study_exams WHERE user_id=? AND stage=2) WHERE rn=1",id)
 ]);
 return {completed:completed.map(t=>t.topic),bests,data:data.map(r=>({name:r.name,value:JSON.parse(r.payload),rev:r.rev})),days,...score,owned:purchases.map(p=>p.reason.slice(4)),exams,rooms,hits:weak.length,today:day(),prices};
}
function validReview(v){
 return !!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).every(key=>["image","url","ref","tags","level","grade","due"].includes(key))&&
 (v.image===undefined||typeof v.image==="string"&&v.image.length<=105000&&/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(v.image))&&
 (v.url===undefined||typeof v.url==="string"&&v.url.length<=1024&&(!v.url||/^https?:\/\/[^\s]+$/i.test(v.url)))&&
 (v.ref===undefined||typeof v.ref==="string"&&v.ref.length<=160)&&
 (v.tags===undefined||Array.isArray(v.tags)&&v.tags.length<=8&&v.tags.every(t=>typeof t==="string"&&/^#[\p{L}\p{N}_-]{1,32}$/u.test(t)))&&
 (v.level===undefined||Number.isInteger(v.level)&&v.level>=0&&v.level<=5)&&
 (v.grade===undefined||["red","yellow","green"].includes(v.grade))&&
 (v.due===undefined||Number.isSafeInteger(v.due)&&v.due>0&&v.due<8640000000000000);
}
async function setValue(env,id,input) {
 const {name,value:v,rev}=input;
 if(!text(name,100) || !Number.isSafeInteger(rev) || rev<0) fail();
 const [type,key]=name.split(":");
 const items=await catalog(env);
 const topic=t=>items.ids.has(t);
 const integer=(n,max)=>Number.isInteger(n) && n>=0 && n<=max;
 const rules={
  hidden:()=>Array.isArray(v)&&v.length<=items.subjects.length&&v.every(id=>items.subjects.some(s=>s.id===id)),
  review:()=>topic(key)&&validReview(v),
  note:()=>topic(key) && text(v.text,12000,true) && Array.isArray(v.marks) && v.marks.length<=60 &&
    v.marks.every(m=>text(m.quote,600) && text(m.comment,800,true) && ["yellow","mint","rose"].includes(m.color) && integer(m.start,10000000)),
  plan:()=>items.subjects.some(s=>s.id===key) && /^\d{4}-\d{2}-\d{2}$/.test(v.date) && Number.isFinite(Date.parse(v.date)) && integer(v.minutes,720) && v.minutes>=5,
  audio:()=>topic(v.topic) && (v.list===undefined || Number.isInteger(v.list) && v.list>=-1 && v.list<30) && integer(v.part,50000) && Number.isFinite(v.speed) && v.speed>=0.5 && v.speed<=2,
  playlists:()=>Array.isArray(v) && v.length<=30 && v.every(p=>text(p.title,60) && Array.isArray(p.ids) && p.ids.length<=500 && p.ids.every(topic)),
  ranking:()=>typeof v.enabled==="boolean" && text(v.group,30,true) && (!v.enabled || /^[a-zа-яё0-9_-]{2,30}$/iu.test(v.group)),
  outfit:()=>["auto","plain","bow","specs","crown","grad",...Object.keys(prices)].includes(v),
  seen:()=>integer(v,Number.MAX_SAFE_INTEGER),
  draft:()=>/^[a-f0-9]{24}$/.test(key) && text(v,3500,true) && !hasSecret(v),
  preferences:()=>["light","dark"].includes(v.theme) && ["normal","large","xl"].includes(v.size) && typeof v.spaced==="boolean" && typeof v.noSnow==="boolean",
  pet:()=>typeof v.visible==="boolean" && typeof v.motion==="boolean" && integer(v.taps,9999)
 };
 if(!Object.hasOwn(rules,type) || (["plan","note","draft","review"].includes(type)?name!==type+":"+key:name!==type)) fail();
 if(v!==null && !rules[type]()) fail("Проверьте содержимое записи.");
 if(type==="draft" && (![0,1].includes(input.stage) || !(await statement(env,"SELECT 1 FROM study_exams WHERE user_id=? AND id=? AND stage=?",id,key,input.stage).first()))) fail("Этап уже завершён.",409);
 if(type==="outfit" && Object.hasOwn(prices,v) && !(await statement(env,"SELECT 1 FROM study_points WHERE user_id=? AND reason=?",id,"buy:"+v).first())) fail("Аксессуар ещё не куплен.");
 const result=await statement(env,`INSERT INTO study_data(user_id,name,payload,rev,updated)
 SELECT ?,?,?,1,? WHERE ?=0 OR EXISTS(SELECT 1 FROM study_data WHERE user_id=? AND name=? AND rev=?)
 ON CONFLICT(user_id,name) DO UPDATE SET payload=excluded.payload,rev=rev+1,updated=excluded.updated WHERE rev=?
 RETURNING rev`,id,name,JSON.stringify(v),Date.now(),rev,id,name,rev,rev).first();
 if(!result) fail("На другом устройстве есть изменения. Обновите данные.",409);
 return result;
}
async function leaderboard(env,id) {
 const group=await statement(env,"SELECT json_extract(payload,'$.group') AS g FROM study_data WHERE user_id=? AND name='ranking' AND json_extract(payload,'$.enabled')=1",id).first();
 if(!group) return {list:[]};
 const list=await rows(env,`SELECT u.display_name AS name,u.id=? AS me,COALESCE(SUM(MAX(0,p.points)),0) AS xp
 FROM study_data d JOIN users u ON d.user_id=u.id LEFT JOIN study_points p ON p.user_id=u.id
 WHERE d.name='ranking' AND json_extract(d.payload,'$.enabled')=1 AND json_extract(d.payload,'$.group')=? AND u.user_level<>'blocked'
 GROUP BY u.id ORDER BY xp DESC,u.id LIMIT 200`,id,group.g);
 return {list};
}
export async function studyRoute(request,env,user,path) {
 const id=user.id;
 if(request.method==="GET" && path==="/hub") return dashboard(env,id);
 if(request.method==="GET" && path==="/ranking") return leaderboard(env,id);
 if(path==="/oral") return oral(request,env,user);
 if(path==="/duel") return duel(request,env,user);
 if(request.method!=="PUT" || path!=="/hub") fail();
 const input=await body(request,120000);
 if(input.action==="time") {
  const stamp=Date.now();
  if(!Number.isInteger(input.seconds) || input.seconds<1 || input.seconds>60) fail();
  await statement(env,`INSERT INTO study_days VALUES(?,?,?,?)
   ON CONFLICT(user_id,day) DO UPDATE SET seconds=MIN(86400,seconds+MIN(excluded.seconds,MAX(0,(excluded.touched-touched)/1000))),touched=MAX(touched,excluded.touched)`,
   id,day(),input.seconds,stamp).run();
  return {ok:true};
 }
 if(input.action==="buy") {
  if(!Object.hasOwn(prices,input.item)) fail();
  const bought=await statement(env,`INSERT OR IGNORE INTO study_points(user_id,reason,points,stamp)
   SELECT ?,?,?,? WHERE (SELECT COALESCE(SUM(points),0) FROM study_points WHERE user_id=?)>=? RETURNING reason`,
   id,"buy:"+input.item,-prices[input.item],Date.now(),id,prices[input.item]).first();
  if(!bought) fail("Недостаточно очков или вещь уже куплена.");
  return bought;
 }
 return setValue(env,id,input);
}

const pick=a=>a[Math.floor(Math.random()*a.length)];
function shuffled(a) {
 const b=[...a];
 for(let i=b.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[b[i],b[j]]=[b[j],b[i]];}
 return b;
}
async function oral(request,env,user) {
 const uid=user.id;
 if(request.method==="GET"){
  const row=await statement(env,"SELECT * FROM study_exams WHERE id=? AND user_id=?",new URL(request.url).searchParams.get("id"),uid).first();
  if(!row) fail("Экзамен не найден.",404);
  return {...row,now:Date.now()};
 }
 if(request.method!=="POST") fail();
 const input=await body(request,18000);
 const library=await catalog(env),guide=guideFor(library);
 if(input.action==="start") {
  await limit(env,"oral-start:"+uid,20,600);
  const candidates=guide.docs.filter(d=>d.parts.length && (!input.course || d.subject===input.course));
  if(!candidates.length || ![0,1,3,5,10,15,20,30].includes(input.minutes)) fail("Нет билетов с текстом или неверное время.");
  const id=randomHex(12),stamp=Date.now();
  await statement(env,"INSERT INTO study_exams(id,user_id,topic,started,deadline,stage) VALUES(?,?,?,?,?,0)",
    id,uid,pick(candidates).id,stamp,stamp+input.minutes*60000).run();
  return {id};
 }
 const row=await statement(env,"SELECT * FROM study_exams WHERE id=? AND user_id=?",input.id,uid).first();
 if(!row || row.stage!==input.stage || row.stage===2) fail("Этап уже завершён. Обновите экзамен.",409);
 if(!text(input.answer,3500) || hasSecret(input.answer)) fail("Проверьте ответ. Не вводите личные данные и ключи.");
 const doc=guide.byId.get(row.topic);
 if(!doc) fail("Такой билет не найден.");
 if(!user.is_admin) {
   const ip=await digest(env.PASSWORD_PEPPER+"|assistant|"+(request.headers.get("CF-Connecting-IP")||"local"));
   await limit(env,"fcadik:ip:"+ip,18,60);
   await limit(env,"fcadik:burst:"+uid,5,60);
   await limit(env,"fcadik:user:"+uid,24,86400);
 }
 const reply=await oralModel(env,user,row,doc,input.answer);
 const op=row.stage===0 ? statement(env,"UPDATE study_exams SET stage=1,answer=?,followup=? WHERE user_id=? AND id=? AND stage=0 RETURNING id",input.answer,reply,uid,row.id)
  :statement(env,"UPDATE study_exams SET stage=2,reply=?,feedback=?,score=? WHERE user_id=? AND id=? AND stage=1 RETURNING id",input.answer,reply.feedback,reply.score,uid,row.id);
 if(!await op.first()) fail("Ответ уже отправлен.",409);
 await statement(env,"DELETE FROM study_data WHERE user_id=? AND name=?",uid,"draft:"+row.id).run();
 if(row.stage===1) await points(env,uid,"exam:"+row.topic,reply.score*2).run();
 return {id:row.id};
}
const duration=20000;
async function duel(request,env,user) {
 const uid=user.id,stamp=Date.now();
 if(!["POST","GET"].includes(request.method)) fail();
 const input=request.method==="GET" ? {id:new URL(request.url).searchParams.get("id")} : await body(request);
 if(input.action==="create") {
  await limit(env,"duel:"+uid,20,3600);
  const catalogData=await catalog(env);
  const allowed=new Set(catalogData.subjects.filter(s=>!input.course||s.id===input.course).flatMap(s=>s.topics.map(t=>t.id)));
  const pool=questions.filter(([id])=>allowed.has(id));
  if(pool.length<5) fail("Для дуэли нужно не менее пяти заданий по предмету.");
  const rounds=shuffled(pool).slice(0,5).map(([topic,snippet,correct,b,c,d,explanation])=>{
    const choices=shuffled([correct,b,c,d]);
    return {topic,snippet,choices,answer:choices.indexOf(correct),explanation};
  });
  const id=randomHex(12);
  await statement(env,"INSERT INTO duel_rooms(id,host,subject,created,rounds) VALUES(?,?,?,?,?)",id,uid,input.course||"",stamp,JSON.stringify(rounds)).run();
  return {id};
 }
 if(typeof input.id!=="string" || !/^[0-9a-f]{24}$/.test(input.id)) fail("Неверная ссылка.");
 if(input.action==="join") {
  await statement(env,`UPDATE duel_rooms SET guest=?,started=? WHERE id=? AND guest IS NULL AND host<>? AND created>?`,uid,stamp+5000,input.id,uid,stamp-86400000).run();
 }
 const r=await statement(env,`SELECT d.*,a.display_name AS hostName,b.display_name AS guestName FROM duel_rooms d JOIN users a ON d.host=a.id
  LEFT JOIN users b ON d.guest=b.id WHERE d.id=?`,input.id).first();
 if(!r) fail("Комната не найдена.",404);
 if(!r.guest && r.created<=stamp-86400000) fail("Приглашение истекло.",410);
 if(uid!==r.host && uid!==r.guest) {
  if(r.guest) fail("В этой дуэли уже два участника.",403);
  return {invite:true,host:r.hostName,subject:r.subject};
 }
 const rounds=JSON.parse(r.rounds);
 const index=r.started ? Math.floor((stamp-r.started)/duration) : -1;
 const round=rounds[index];
 if(input.action==="answer") {
   if(!round || input.round!==index || !Number.isInteger(input.choice) || input.choice<0 || input.choice>3) fail("Раунд закончился.",409);
   const value=input.choice===round.answer?10:0;
   const played=await statement(env,"INSERT OR IGNORE INTO duel_plays VALUES(?,?,?,?,?) RETURNING points",r.id,uid,index,input.choice,value).first();
   if(played?.points) await points(env,uid,"duel:"+round.topic,5).run();
 }
 const plays=await rows(env,"SELECT * FROM duel_plays WHERE room=?",r.id);
 const done=index>=rounds.length;
 const board=[r.host,r.guest].map((p,i)=>({name:i?r.guestName:r.hostName,me:uid===p,
  points:plays.filter(x=>x.player===p).reduce((sum,x)=>sum+x.points,0)}));
 const mine=plays.find(x=>x.player===uid && x.round===index);
 return {board,now:stamp,subject:r.subject,started:r.started,index,done,ends:r.started+(index+1)*duration,
  ...(round?{quiz:!!round.explanation,explanation:mine?round.explanation:undefined,snippet:round.snippet,choices:round.choices,choice:mine?.choice,correct:mine?round.answer:undefined}:{}),
  ...(done?{rounds:rounds.map((q,i)=>({topic:q.topic,question:q.explanation?q.snippet:undefined,solution:q.choices[q.answer],explanation:q.explanation,selected:q.choices[plays.find(p=>p.round===i&&p.player===uid)?.choice],correct:plays.some(p=>p.round===i && p.player===uid && p.points>0)}))}:{})};
}
