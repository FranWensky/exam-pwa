import {environment} from "./library.test.mjs";
import {strict as assert} from "node:assert";
import {test} from "node:test";
import worker from "./worker.mjs";
import {randomUUID} from "node:crypto";

async function setup(){
 const env=environment();
 env.AI={run:async()=>({choices:[{finish_reason:"stop",message:{content:"8\nХорошо. Уточните определение."}}],usage:{neurons:17}})};
 async function send(path,token,data,expected=200) {
  const headers={Origin:env.SITE_ORIGIN,"Content-Type":"application/json"};
  if(token) headers.Authorization="Bearer "+token;
  const method=!data?"GET":["/hub","/progress"].includes(path)?"PUT":"POST";
  const r=await worker.fetch(new Request("https://example.test"+path,{method,headers,body:data?JSON.stringify(data):undefined}),env);
  assert.equal(r.status,expected,path+" "+(r.status===expected?"":await r.clone().text()));
  return path.startsWith("/media")?r.text():r.json();
 }
 const creds={login:"reader",password:randomUUID()};
 const a=(await send("/register",null,creds)).token;
 const b=(await send("/login",null,creds)).token;
 const c=(await send("/register",null,{login:"player",password:randomUUID()})).token;
 return {env,send,a,b,c};
}
test("Cloud records, revisions, rewards and opt-in groups",async()=>{
 const {send,a,b,c}=await setup();
 const value={text:"my notes",marks:[{quote:"x",color:"mint",start:0,comment:"y"}]},name="note:ma-ticket-1";
 await send("/hub",a,{name,value,rev:0});
 assert.deepEqual((await send("/hub",b)).data[0].value,value);
 assert.equal((await send("/hub",c)).data.length,0);
 await send("/hub",a,{name,value:null,rev:0},409);
 await send("/hub",b,{name,value:null,rev:1});
 await send("/hub",a,{action:"time",seconds:20});
 for(const n of [1,1,2]) await send("/progress",a,{topic:"ma-ticket-"+n,learned:true});
 await send("/hub",a,{action:"buy",item:"pilot"});
 await send("/hub",b,{action:"buy",item:"pilot"},400);
 const h=await send("/hub",b);
 assert.equal(h.xp,20);assert.equal(h.balance,0);assert.equal(h.days[0].seconds,20);
 await send("/hub",a,{name:"ranking",value:{enabled:true,group:"1234"},rev:0});
 assert.equal((await send("/ranking",c)).list.length,0);
 assert.equal((await send("/ranking",b)).list[0].xp,20);
});
test("Exam continues on another device. Duel accepts one choice per round",async()=>{
 const {env,send,a,b,c}=await setup();
 const {id}=await send("/oral",a,{action:"start",minutes:1,course:"1"});
 await send("/oral?id="+id,c,null,404);
 const draft={name:"draft:"+id,rev:0,value:"draft",stage:0};
 await send("/hub",c,draft,409);
 await send("/hub",a,draft);
 assert.equal((await send("/hub",b)).data[0].value,"draft");
 for(const stage of [0,1]) await send("/oral",stage?b:a,{id,stage,answer:"Зависит от определения предела."});
 assert.equal((await send("/oral?id="+id,a)).score,8);
 const h=await send("/hub",b);
 assert.equal(h.data.length,0);assert.equal(h.bests[0].score,8);
 const room=(await send("/duel",a,{action:"create",course:"1"})).id;
 const url="/duel?id="+room;
 assert.equal((await send(url,c)).invite,true);
 await send("/duel",c,{id:room,action:"join"});
 env.DB.prepare("UPDATE duel_rooms SET started=?").bind(Date.now()-1000).run();
 const r=await send(url,b);
 assert.equal(r.choices.length,4);assert.equal(r.correct,undefined);
 for(const choice of [1,2]) await send("/duel",a,{action:"answer",id:room,round:0,choice});
 assert.equal((await send(url,b)).choice,1);
 env.DB.prepare("UPDATE duel_rooms SET started=?").bind(Date.now()-101000).run();
 assert.equal((await send(url,c)).rounds.length,5);
});
test("CMS enforces roles, revisions, suggestions, files and restores",async()=>{
 const {env,send,a,c}=await setup();
 env.DB.prepare("UPDATE users SET is_admin=1 WHERE login=?").bind("reader").run();
 await send("/studio",c,null,403);
 await send("/correction",c,{topic:"ma-ticket-1",text:"typo"});
 const {id}=await send("/upload",a,{filename:"new.pdf",encoded:btoa("%PDF-test")});
 assert.equal(await send("/media?id="+id),"%PDF-test");
 const entry={kind:"ticket",course:"1",item:"ma-ticket-1",title:"Test",text:"$a$",files:[id],parent:0,suggestion:1};
 await send("/studio",a,entry);
 await send("/studio",a,entry,409);
 assert.equal((await send("/studio",a)).inbox.length,0);
 await send("/studio",a,{...entry,parent:1,original:true});
 await send("/studio",a,{...entry,parent:2,restore:1});
 assert.equal((await send("/materials")).changes[0].text,"$a$");
 const {item:course}=await send("/studio",a,{kind:"course",parent:0,title:"Theory"});
 const result=await send("/studio",a,{...entry,course,item:"",suggestion:null});
 await send("/progress",c,{topic:result.item,learned:true});
});

test("Only owner can broadcast. Targets must match the actual catalog",async()=>{
 const {env,send,a,c}=await setup();
 const msg={action:"send",text:"Новое занятие"};
 await send("/notifications",a,msg,403);
 env.DB.prepare("UPDATE users SET is_admin=1 WHERE login=?").bind("reader").run();
 await send("/notifications",a,{...msg,role:"owner"},403);
 env.DB.prepare("UPDATE users SET login='fran' WHERE login=?").bind("reader").run();
 await send("/notifications",a,{...msg,section:"https://example.test"},400);
 await send("/notifications",a,{...msg,course:"2",topic:"ma-ticket-26"},400);
 await send("/notifications",a,{...msg,topic:"ma-ticket-26"},400);
 await send("/notifications",a,{...msg,text:" "},400);
 for(const [args,path] of [[{},"/news"],[{course:"1"},"/subject/1"],[{section:"duel"},"/duel"],[{course:"1",topic:"ma-ticket-26"},"/theory/ma-ticket-26"]]){
   const sent=await send("/notifications",a,{...msg,...args});
   assert.equal(sent.target,path);
   assert.equal((await send("/latest")).notice.target,path);
   assert.equal((await send("/materials")).news[0].target,path);
 }
 await send("/notifications",c,{action:"enable",endpoint:"https://example.test/fcm/send/random"},400);
 const endpoint="https://fcm.googleapis.com/fcm/send/fake:device";
 env.PUSH_VAPID=JSON.stringify({public:"test"});
 await send("/notifications",c,{action:"enable",endpoint});
 await send("/notifications",c,{action:"disable",endpoint});
 assert.equal(env.DB.prepare("SELECT count(*) AS n FROM push_devices").bind().first().n,0);
});

test("Duel checks knowledge, withholds answers and supplies a review for every course",async()=>{
 const {env,send,a,c}=await setup();
 for(const course of ["1","2","3","4"]){
  const {id}=await send("/duel",a,{action:"create",course});
  await send("/duel",c,{id,action:"join"});
  env.DB.prepare("UPDATE duel_rooms SET started=? WHERE id=?").bind(Date.now()-1000,id).run();
  const url="/duel?id="+id;
  const q=await send(url,a);
  assert.ok(q.quiz && q.snippet.length>10 && !q.explanation && q.correct===undefined);
  assert.equal(new Set(q.choices).size,4);
  const mark=await send("/duel",a,{id,action:"answer",round:0,choice:0});
  assert.ok(mark.explanation);
  assert.equal((await send(url,c)).explanation,undefined);
  env.DB.prepare("UPDATE duel_rooms SET started=? WHERE id=?").bind(Date.now()-101000,id).run();
  const results=await send(url,a);
  assert.equal(new Set(results.rounds.map(r=>r.topic)).size,5);
  assert.equal(results.rounds[0].selected,q.choices[0]);
  assert.ok(results.rounds.every(r=>r.solution&&r.explanation&&r.question));
 }
});

test("Push worker signs a wakeup, skips delivered notices and removes expired subscriptions",async t=>{
 const {drainPush,provider}=await import("./push.mjs");
 const {generateKeyPairSync}=await import("node:crypto");
 const {env}=await setup();
 const jwk=generateKeyPairSync("ec",{namedCurve:"prime256v1"}).privateKey.export({format:"jwk"});
 env.PUSH_VAPID=JSON.stringify({private:jwk,public:"example"});
 const uid=env.DB.prepare("SELECT id FROM users WHERE login=?").bind("reader").first().id;
 const base="https://fcm.googleapis.com/fcm/send/";
 assert.equal(provider("https://fcm.googleapis.com.example.test/fcm/send/test"),null);
 assert.equal(provider("https://localhost/fcm/send/test"),null);
 for(const id of ["live","expired"])env.DB.prepare("INSERT INTO push_devices(endpoint,user_id,updated) VALUES(?,?,?)").bind(base+id,uid,Date.now()).run();
 env.DB.prepare("INSERT INTO bulletins(editor,text,stamp,target) VALUES(?,?,?,?)").bind(uid,"Test",Date.now(),"/news").run();
 const calls=[];
 t.mock.method(globalThis,"fetch",async(url,settings)=>{
  calls.push([url,settings]);
  return new Response(null,{status:url.endsWith("expired")?410:201});
 });
 await drainPush(env);await drainPush(env);
 assert.equal(calls.length,2);
 for(const [,settings] of calls){
  assert.match(settings.headers.Authorization,/^vapid t=.+, k=example$/);
  assert.equal(settings.redirect,"error");
  assert.equal(settings.body.length,0);
 }
 assert.equal(env.DB.prepare("SELECT endpoint FROM push_devices").bind().all().results.length,1);
});

test("Saved deadlines, hidden subjects and repeat intervals belong to the account",async()=>{
 const {send,a,b,c}=await setup();
 const values={
  hidden:["3"],"plan:1":{minutes:35,date:"2027-01-17"},
  "review:ma-ticket-27":{tags:["#доска","#повтор"],grade:"red",due:Date.now()+600000,level:0,url:"https://example.org/a.pdf#page=33",ref:"Лекция 5"}
 };
 for(const [name,value] of Object.entries(values))await send("/hub",a,{name,value,rev:0});
 assert.deepEqual(Object.fromEntries((await send("/hub",b)).data.map(r=>[r.name,r.value])),values);
 assert.equal((await send("/hub",c)).data.length,0);
 await send("/hub",b,{name:"hidden",value:["unknown"],rev:1},400);
 await send("/hub",b,{name:"review:ma-ticket-27",value:{tags:["bad tag"]},rev:1},400);
 await send("/hub",b,{name:"review:ma-ticket-27",value:{url:"javascript:void(0)"},rev:1},400);
 await send("/hub",b,{name:"hidden",value:[],rev:1});
 assert.deepEqual((await send("/hub",a)).data.find(x=>x.name==="hidden").value,[]);
});
