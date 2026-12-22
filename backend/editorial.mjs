import materials from "../data.json" with {type:"json"};
import {withEditions} from "../catalog.js";
import {makeGuide} from "../guide.js";
import {statement,body,RequestError,limit} from "./http.mjs";
import {randomHex} from "./password.mjs";

export const fail=(message="Проверьте данные.",status=400)=>{throw new RequestError(status,message);};
export const text=(s,n,empty=false)=>typeof s==="string" && s.length<=n && (empty || s.trim()) && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(s);
export const rows=async(env,sql,...params)=>(await statement(env,sql,...params).all()).results;
const unpack=r=>({...JSON.parse(r.payload),id:r.id,item:r.item,stamp:r.stamp});
const cache=new WeakMap();
export async function catalog(env) {
  const version=(await statement(env,"SELECT COALESCE(MAX(id),0) AS v FROM editions").first()).v;
  const last=cache.get(env.DB);
  if(last?.version===version) return last;
  const changes=(await rows(env,"SELECT * FROM editions WHERE id IN (SELECT MAX(id) FROM editions GROUP BY item) ORDER BY id")).map(unpack);
  const subjects=withEditions(materials.subjects,changes);
  const data={version,subjects,changes,ids:new Set(subjects.flatMap(s=>s.topics.map(t=>t.id)))};
  cache.set(env.DB,data);
  return data;
}
export function guideFor(data) {
  return data.guide ??= makeGuide(data.subjects);
}
export async function publication(env) {
  const {version,changes}=await catalog(env);
  const news=await rows(env,"SELECT id,text,stamp,target FROM bulletins ORDER BY id DESC LIMIT 50");
  return {version,changes,news};
}

const formats={pdf:"application/pdf",docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",doc:"application/msword",jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",webp:"image/webp"};
async function upload(request,env,user) {
  await limit(env,"upload:"+user.id,30,3600);
  const {filename,encoded}=await body(request,8500000);
  if(!text(filename,140) || !text(encoded,8400000)) fail();
  const ext=filename.split(".").at(-1).toLowerCase();
  if(!Object.hasOwn(formats,ext)) fail("Загрузите PDF, Word, PNG, JPEG или WebP.");
  let bin;
  try {bin=atob(encoded);} catch {fail();}
  const header={pdf:"%PDF-",docx:"PK\x03\x04",doc:"\xd0\xcf\x11\xe0",png:"\x89PNG",jpg:"\xff\xd8\xff",jpeg:"\xff\xd8\xff",webp:"RIFF"};
  if(!bin.startsWith(header[ext]) || (ext==="webp" && bin.slice(8,12)!=="WEBP") || bin.length>6291456) fail("Неверный формат или файл больше 6 МБ.");
  const id=randomHex(16),mime=formats[ext],batch=[];
  for(let i=0;i<bin.length;i+=512000) {
    const chunk=bin.slice(i,i+512000);
    const bytes=new Uint8Array(chunk.length);
    for(let n=0;n<chunk.length;n++) bytes[n]=chunk.charCodeAt(n);
    batch.push(statement(env,"INSERT INTO study_assets VALUES (?,?,?,?,?,?,?)",id,batch.length,mime,filename,bytes.buffer,user.id,Date.now()));
  }
  await env.DB.batch(batch);
  return {id,mime,filename};
}
export async function media(request,env) {
  const id=new URL(request.url).searchParams.get("id");
  if(!/^[a-f0-9]{32}$/.test(id)) fail();
  const info=await statement(env,"SELECT mime,filename,COUNT(*) AS chunks FROM study_assets WHERE id=?",id).first();
  if(!info?.chunks) fail("Файл не найден.",404);
  const {mime,filename}=info,parts=[];
  for(let i=0;i<info.chunks;i++) {
    const part=await statement(env,"SELECT data FROM study_assets WHERE id=? AND part=?",id,i).first();
    parts.push(new Uint8Array(part.data));
  }
  const blob=new Blob(parts,{type:mime});
  const mode=mime.startsWith("image/")?"inline":"attachment";
  return new Response(blob,{headers:{"Content-Type":mime,"X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; sandbox",
    "Content-Disposition":mode+"; filename*=UTF-8''"+encodeURIComponent(filename).replaceAll("'","%27"),"Cache-Control":"public,max-age=86400"}});
}

export async function editorial(request,env,user,path) {
  if(path==="/correction" && request.method==="POST") {
    const input=await body(request,10000);
    if(!text(input.text,1800) || !(await catalog(env)).ids.has(input.topic)) fail();
    await limit(env,"feedback:"+user.id,20,86400);
    await statement(env,"INSERT INTO corrections(user_id,topic,text,stamp) VALUES(?,?,?,?)",user.id,input.topic,input.text.trim(),Date.now()).run();
    return {ok:true};
  }
  if(!user.is_admin) fail("Только для администраторов.",403);
  if(path==="/upload" && request.method==="POST") return upload(request,env,user);
  if(path!=="/studio") fail();
  if(request.method==="GET") {
    const item=new URL(request.url).searchParams.get("item");
    if(item) return {history:(await rows(env,"SELECT id,stamp,payload FROM editions WHERE item=? ORDER BY id DESC LIMIT 80",item)).map(r=>({id:r.id,stamp:r.stamp,title:JSON.parse(r.payload).title}))};
    return {inbox:await rows(env,"SELECT id,topic,text,stamp,status FROM corrections WHERE status='pending' ORDER BY id LIMIT 100")};
  }
  if(request.method!=="POST") fail();
  const input=await body(request,280000);
  if(input.action==="announce") {
    if(!text(input.text,600)) fail();
    await statement(env,"INSERT INTO bulletins(text,stamp,editor) VALUES(?,?,?)",input.text.trim(),Date.now(),user.id).run();
    return {ok:true};
  }
  if(input.action==="dismiss") {
    await statement(env,"UPDATE corrections SET status='dismissed' WHERE id=? AND status='pending'",input.id).run();
    return {ok:true};
  }
  const data=await catalog(env);
  const {kind,parent}=input;
  if(!["course","ticket"].includes(kind) || !Number.isSafeInteger(parent)) fail();
  const item=input.item || (kind==="course"?"course-":"ticket-")+randomHex(8);
  const course=data.subjects.find(s=>s.id===(kind==="course"?item:input.course));
  const topic=course?.topics.find(t=>t.id===item);
  if((input.item && !(kind==="course"?course:topic)) || (kind==="ticket" && !course)) fail();
  const previous=data.changes.find(r=>r.item===item);
  if((previous?.id || 0)!==parent) fail("Материал уже изменился. Обновите страницу.",409);
  let payload={kind,title:input.title?.trim?.()};
  if(input.restore) {
    const row=await statement(env,"SELECT payload FROM editions WHERE item=? AND id=?",item,input.restore).first();
    if(!row) fail();
    payload=JSON.parse(row.payload);
  } else if(input.original) {
    const original=materials.subjects.find(s=>s.id===course?.id);
    if(!original || (kind==="ticket" && !original.topics.some(t=>t.id===item))) fail();
    payload={kind,title:kind==="course"?original.title:"Исходный конспект",original:true,course:course.id};
  } else {
    if(!text(payload.title,450)) fail("Введите название.");
    if(kind==="ticket") {
      const number=topic ? Number(topic.title.match(/№\s*(\d+)/)?.[1]) : Math.max(0,...course.topics.map(t=>Number(t.title.match(/№\s*(\d+)/)?.[1])||0))+1;
      if(!text(input.text,60000,true) || !Array.isArray(input.files) || input.files.length>8) fail();
      const files=[];
      for(const id of input.files) {
        const file=await statement(env,"SELECT id,mime,filename FROM study_assets WHERE id=? AND part=0",id).first();
        if(!file) fail("Вложение не найдено.");
        files.push(file);
      }
      if((!topic || input.replace) && !input.text.trim() && !files.length) fail("Добавьте ответ или файл.");
      payload={...payload,course:course.id,number,text:input.text,files,replace:!topic || input.replace===true};
    }
  }
  const ops=[statement(env,"INSERT OR IGNORE INTO editions(item,payload,parent,stamp,editor) VALUES(?,?,?,?,?)",item,JSON.stringify(payload),parent,Date.now(),user.id)];
  if(input.suggestion) ops.push(statement(env,`UPDATE corrections SET status='accepted' WHERE id=? AND topic=? AND status='pending'
    AND changes()=1`,input.suggestion,item));
  const [op]=await env.DB.batch(ops);
  if(!(op.meta?.changes ?? op.changes)) fail("Версия устарела. Обновите страницу.",409);
  return {ok:true,item};
}
