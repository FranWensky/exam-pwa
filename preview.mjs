// Local preview with the real routes, an independent database and no production credentials.
import http from "node:http";
import {DatabaseSync} from "node:sqlite";
import {readFileSync,existsSync,mkdirSync,writeFileSync} from "node:fs";
import {join,dirname,extname} from "node:path";
import {fileURLToPath} from "node:url";
import {homedir} from "node:os";
import {randomUUID} from "node:crypto";
import worker from "./backend/worker.mjs";
const root=dirname(fileURLToPath(import.meta.url));
const dir=process.env.SESSIA_LOCAL_DIR||join(homedir(),".sessia-preview");
mkdirSync(dir,{recursive:true,mode:0o700});
const key=join(dir,"local.key");
if(!existsSync(key))writeFileSync(key,randomUUID(),{mode:0o600,flag:"wx"});
const db=new DatabaseSync(join(dir,"study.db"));
db.exec(readFileSync(join(root,"backend/schema.sql"),"utf8"));
const port=Number(process.env.PORT||4173),origin="http://127.0.0.1:"+port;
const env={SITE_ORIGIN:origin,PASSWORD_PEPPER:readFileSync(key,"utf8"),DB:{
 prepare(sql){
  const stmt=db.prepare(sql);
  return {bind(...args){return {first:()=>stmt.get(...args),all:()=>({results:stmt.all(...args)}),run:()=>stmt.run(...args)};}};
 },
 batch(items){db.exec("BEGIN");try{const results=items.map(x=>x.run());db.exec("COMMIT");return results;}catch(e){db.exec("ROLLBACK");throw e;}}
}};
const mime={html:"text/html",js:"text/javascript",css:"text/css",json:"application/json",woff2:"font/woff2",svg:"image/svg+xml",webp:"image/webp",png:"image/png",pdf:"application/pdf",m4a:"audio/mp4"};
http.createServer(async(req,res)=>{
 try{
  if(req.headers.host!=="127.0.0.1:"+port){res.writeHead(403);res.end();return;}
  const url=new URL(req.url,origin);
  if(url.pathname.startsWith("/local-api/")){
   const init={method:req.method,headers:req.headers};
   if(["POST","PUT","PATCH","DELETE"].includes(req.method)){init.body=req;init.duplex="half";}
   const reply=await worker.fetch(new Request(origin+url.pathname.slice(10)+url.search,init),env,{waitUntil:p=>p.catch(()=>{})});
   res.writeHead(reply.status,Object.fromEntries(reply.headers));res.end(Buffer.from(await reply.arrayBuffer()));return;
  }
  const file=url.pathname==="/"?"index.html":url.pathname.slice(1);
  const type=mime[extname(file).slice(1)];
  if(!type||! /^(?:(?:figures|fonts|voice)\/)?[a-zA-Z0-9._-]+$/.test(file)){res.writeHead(404);res.end();return;}
  const path=join(root,file);
  let bytes=readFileSync(path);
  if(file==="index.html")bytes=Buffer.from(bytes.toString().replace("<head>",'<head><meta name="local-preview" content="1">'));
  const headers={"Content-Type":type,"Last-Modified":(await import("node:fs")).statSync(path).mtime.toUTCString(),"Cache-Control":"no-cache","Accept-Ranges":"bytes"};
  const match=req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
  let status=200;
  if(match){
   const start=+match[1],end=Math.min(match[2]?+match[2]:bytes.length-1,bytes.length-1);
   if(start>end){res.writeHead(416);res.end();return;}
   headers["Content-Range"]="bytes "+start+"-"+end+"/"+bytes.length;status=206;bytes=bytes.subarray(start,end+1);
  }
  res.writeHead(status,{...headers,"Content-Length":bytes.length});res.end(bytes);
 }catch(e){res.writeHead(e.code==="ENOENT"?404:500);res.end();}
}).listen(port,"127.0.0.1",()=>console.log(origin));
