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
