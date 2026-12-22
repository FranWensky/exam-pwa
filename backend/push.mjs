import {body,limit,statement} from "./http.mjs";
import {catalog,text,fail} from "./editorial.mjs";
import {roleOf} from "./admin.mjs";

const encode=data=>btoa(String.fromCharCode(...new Uint8Array(data))).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
const tokenPart=data=>encode(new TextEncoder().encode(JSON.stringify(data)));
const appKey=env=>env.PUSH_VAPID?JSON.parse(env.PUSH_VAPID):null;
export function provider(endpoint){
 if(typeof endpoint!=="string"||endpoint.length>2048) return null;
 try{
  const u=new URL(endpoint);
  if(u.protocol!=="https:"||u.port||u.username||u.password||u.hash||u.href!==endpoint) return null;
  const h=u.hostname;
  if(h==="fcm.googleapis.com" && /^\/(fcm|wp)\/send\/[\w:-]+$/.test(u.pathname)) return u.origin;
  if(h==="updates.push.services.mozilla.com" && /^\/wpush\/v[12]\/[\w-]+$/.test(u.pathname)) return u.origin;
  if(h==="web.push.apple.com" && /^\/[\w-]+$/.test(u.pathname)) return u.origin;
  if(/^[a-z0-9-]+\.notify\.windows\.com$/.test(h) && u.pathname==="/w" && u.searchParams.has("token")) return u.origin;
 }catch{}
 return null;
}
export async function latest(env){
 const notice=await statement(env,"SELECT id,text,stamp,target FROM bulletins WHERE target IS NOT NULL ORDER BY id DESC LIMIT 1").first();
 return {notice:notice||null};
}
async function auth(env,key,aud){
 const jwt=tokenPart({typ:"JWT",alg:"ES256"})+"."+tokenPart({aud,exp:Math.floor(Date.now()/1000)+3600,sub:env.SITE_ORIGIN+"/exam-pwa/"});
 const privateKey=await crypto.subtle.importKey("jwk",key.private,{name:"ECDSA",namedCurve:"P-256"},false,["sign"]);
 const sig=await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},privateKey,new TextEncoder().encode(jwt));
 return "vapid t="+jwt+"."+encode(sig)+", k="+key.public;
}

// Only wake the service worker. It reads the public notice from /latest.
export async function drainPush(env){
 const key=appKey(env);
 if(!key) return;
 const {notice}=await latest(env);
 if(!notice || notice.stamp<Date.now()-86400000) return;
 const devices=(await statement(env,"SELECT endpoint,notified,retries FROM push_devices WHERE notified<? AND retries<3 ORDER BY retries,updated LIMIT 30",notice.id).all()).results;
 const tokens=new Map(),updates=[];
 for(let i=0;i<devices.length;i+=5){
  await Promise.all(devices.slice(i,i+5).map(async({endpoint,notified,retries})=>{
   const aud=provider(endpoint);
   if(!aud)return;
   if(!tokens.has(aud))tokens.set(aud,auth(env,key,aud));
   let result;
   try{
    result=await fetch(endpoint,{method:"POST",redirect:"error",headers:{Authorization:await tokens.get(aud),TTL:"86400",Urgency:"normal",Topic:"sessia-news"},body:new Uint8Array(),signal:AbortSignal.timeout(4200)});
    await result.body?.cancel();
   }catch{}
   if([404,410].includes(result?.status)) updates.push(statement(env,"DELETE FROM push_devices WHERE endpoint=? AND notified=?",endpoint,notified));
   else if(result?.ok||retries>=2) updates.push(statement(env,"UPDATE push_devices SET notified=?,retries=0 WHERE endpoint=? AND notified=?",notice.id,endpoint,notified));
   else updates.push(statement(env,"UPDATE push_devices SET retries=retries+1 WHERE endpoint=? AND notified=?",endpoint,notified));
  }));
 }
 if(updates.length) await env.DB.batch(updates);
}

async function destination(env,input){
 const {course="",topic="",section=""}=input;
 if(![course,topic,section].every(x=>typeof x==="string")) fail();
 if(section){
   if(course||topic||!["campus","practice","duel","plan","listen","oral","notebook","awards"].includes(section)) fail();
   return "/"+section;
 }
 if(!course&&!topic)return "/news";
 const s=(await catalog(env)).subjects.find(s=>s.id===course);
 if(!s || (topic && !s.topics.some(t=>t.id===topic))) fail("Проверьте предмет и билет.");
 return topic?"/theory/"+topic:"/subject/"+course;
}
export async function notifications(request,env,user,ctx){
 if(request.method==="GET") return {key:appKey(env)?.public||null};
 if(request.method!=="POST")fail();
 const input=await body(request,6200);
 if(input.action==="send"){
   if(roleOf(user)!=="owner")fail("Рассылка доступна только владельцу.",403);
   if(!text(input.text,600))fail("Введите сообщение до 600 символов.");
   const target=await destination(env,input);
   await limit(env,"broadcast:"+user.id,15,3600);
   const id=(await statement(env,"INSERT INTO bulletins(text,stamp,editor,target) VALUES(?,?,?,?) RETURNING id",input.text.trim(),Date.now(),user.id,target).first()).id;
   if(ctx)ctx.waitUntil(drainPush(env));
   return {id,target};
 }
 if(!provider(input.endpoint))fail("Браузер не поддерживается для push-уведомлений.");
 if(input.action==="disable"){
   await statement(env,"DELETE FROM push_devices WHERE user_id=? AND endpoint=?",user.id,input.endpoint).run();
   return {ok:true};
 }
 if(input.action!=="enable"||!env.PUSH_VAPID)fail();
 await limit(env,"subscribe:"+user.id,15,3600);
 await statement(env,"INSERT INTO push_devices(endpoint,user_id,notified,updated) VALUES(?,?,COALESCE((SELECT MAX(id) FROM bulletins),0),?) ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id,updated=excluded.updated,retries=0",input.endpoint,user.id,Date.now()).run();
 return {ok:true};
}
