import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import worker from './worker.mjs';

// Exercise the actual Worker and schema without writing to a live account.
export function environment() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
  return {
    SITE_ORIGIN: "https://franwensky.github.io", PASSWORD_PEPPER: randomUUID(),
    DB: {
      prepare(sql) {
        const stmt = db.prepare(sql);
        return { bind(...args) { return {
          first: () => stmt.get(...args),
          all: () => ({results:stmt.all(...args)}),
          run: () => stmt.run(...args)
        }; }};
      },
      batch(items) {return items.map(item=>item.run());}
    }
  };
}

test('library merges across sessions, limits history and isolates accounts', async () => {
  const env = environment();
  async function send(path, token, body, expected=200) {
    const headers = {Origin:env.SITE_ORIGIN,"Content-Type":"application/json"};
    if(token) headers.Authorization = "Bearer "+token;
    const method = !body ? "GET" : path === "/library" ? "PUT" : "POST";
    const req = new Request("https://example.test"+path,{method,headers,body:JSON.stringify(body)});
    const response = await worker.fetch(req,env);
    assert.equal(response.status,expected,path);
    return response.json();
  }
  const credentials = {login:"reader",password:randomUUID()};
  const a = (await send("/register",null,credentials)).token;
  const b = (await send("/login",null,credentials)).token;
  const other = (await send("/register",null,{...credentials,login:"other"})).token;
  const put = (t,...changes)=>send("/library",t,{changes});
  const get = async t=>(await send("/me",t)).library;
  const id = n=>"ma-ticket-"+n;
  await put(a,["saved",id(1),100,true],["recent",id(1),100,true]);
  assert.deepEqual((await get(b)).saved,[id(1)]);
  await put(b,["saved",id(2),200,true],["recent",id(2),200,true]);
  assert.deepEqual((await get(a)).saved,[id(2),id(1)]);
  await put(a,["saved",id(1),300,false]);
  await put(b,["saved",id(1),150,true]);
  assert.deepEqual((await get(b)).saved,[id(2)]);
  await put(b,...Array.from({length:18},(_,i)=>["recent",id(i+1),301+i,true]));
  await put(a,["recent",id(8),400,true]);
  const recent=(await get(b)).recent;
  assert.equal(recent.length,12);
  assert.equal(new Set(recent).size,12);
  assert.deepEqual(recent.slice(0,3),[id(8),id(18),id(17)]);
  assert.deepEqual((await get(other)).saved,[]);
  assert.deepEqual((await get(other)).recent,[]);
  await send('/library',null,{changes:[]},401);
  await send('/library',a,{changes:[['saved','bad',123,true]]},400);
  await send('/library',b,{changes:[['other',id(2),123,true]]},400);
  await send('/logout',a,{});
  await send('/library',a,{changes:[['saved',id(3),123,true]]},401);
});

test('local lists migrate once, guest stays separate, offline edits retry after a reload', async () => {
  const {runInNewContext} = await import('node:vm');
  const env = environment();
  const reg = await worker.fetch(new Request("https://example.test/register", {
    method:"POST", headers:{"Content-Type":"application/json"},
    body:JSON.stringify({login:"offline",password:randomUUID()})
  }),env);
  const accountSession = await reg.json();
  const old = 'ma-ticket-3', guest = 'la-ticket-1', fresh = 'ma-ticket-2';
  const shelf = new Map([
    ["sessia.saved.user.offline",[old]],
    ["sessia.recent.user.offline",[old]],
    ["sessia.saved.guest",[guest]]
  ]);
  const context = {
    accountSession, accountApi:true, adminVerified:false, navigator:{onLine:false},
    app:{dataset:{page:"train"}}, document:{querySelectorAll:()=>[]},
    topicIndex:new Set([old,guest,fresh]),
    readLocal:(key,def)=>structuredClone(shelf.get(key)??def),
    storeLocal:(key,value)=>Boolean(shelf.set(key,structuredClone(value))),
    requestAccount:async (path,opts)=>{
      const req = new Request("https://example.test"+path, {
        method:opts.method||"GET",
        headers:{"Content-Type":"application/json",Authorization:"Bearer "+opts.token},
        body:JSON.stringify(opts.data)
      });
      const res = await worker.fetch(req,env);
      if(!res.ok) throw Error(path+" "+res.status);
      return res.json();
    }
  };
  function client() {
    return runInNewContext(readFileSync(new URL('../library.js',import.meta.url),'utf8')+
      '\n({prepareLibrary,syncLibrary,changeLists,libraryOutbox})',{...context});
  }
  const first=client();
  first.prepareLibrary();
  assert.equal(first.libraryOutbox().length,2);
  first.changeLists([["saved",fresh,true],["recent",fresh,true]]);
  assert.equal(first.libraryOutbox().length,4);
  const reloaded=client();
  context.navigator.onLine=true;
  await reloaded.syncLibrary(true);
  assert.equal(reloaded.libraryOutbox().length,0);
  const get=async()=>(await context.requestAccount("/me",{token:accountSession.token})).library;
  assert.deepEqual((await get()).saved,[fresh,old]);
  assert.deepEqual((await get()).recent,[fresh,old]);
  context.navigator.onLine=false;
  reloaded.changeLists([["saved",fresh,false]]);
  context.navigator.onLine=true;
  await reloaded.syncLibrary(true);
  assert.deepEqual((await get()).saved,[old]);
  assert.deepEqual(shelf.get("sessia.saved.guest"),[guest]);
  client().prepareLibrary();
  assert.equal(reloaded.libraryOutbox().length,0);
});
