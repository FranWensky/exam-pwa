import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { environment } from "./library.test.mjs";
import { passwordHash } from "./password.mjs";
import worker from "./worker.mjs";

async function setup() {
  const env=environment();
  const pass=randomUUID(), ownerPass=randomUUID();
  env.ADMIN_SALT=randomUUID();
  env.ADMIN_HASH=await passwordHash(ownerPass,env.ADMIN_SALT,env.PASSWORD_PEPPER);
  async function send(path,token,data,status=200) {
    const headers={Origin:env.SITE_ORIGIN,"Content-Type":"application/json"};
    if(token) headers.Authorization="Bearer "+token;
    const method=data===undefined?"GET":["/presence","/admin/access","/admin/config","/library","/progress"].includes(path)?"PUT":"POST";
    const response=await worker.fetch(new Request("https://example.test"+path,{method,headers,body:JSON.stringify(data)}),env);
    assert.equal(response.status,status,path+" responded "+response.status);
    assert.equal(response.headers.get("cache-control"),"no-store");
    return response.json();
  }
  const login=(login,status=200)=>send("/login",null,{login,password:pass},status);
  const register=login=>send("/register",null,{login,password:pass,is_admin:1,user_level:"editor"});
  const owner=await send("/login",null,{login:"Fran",password:ownerPass});
  const role=(token,id,version,role,password=ownerPass,status=200)=>send("/admin/access",token,{id,version,role,password},status);
  return {env,pass,ownerPass,send,login,register,owner,role};
}

test("Administrator directory requires trusted roles and keeps secrets and private messages out",async()=>{
  const {env,pass,ownerPass,send,register,owner}=await setup();
  const a=await register("newreader"), b=await register("anotherreader");
  assert.equal(owner.profile.role,"owner");
  assert.equal(a.profile.role,"student");
  const id=a.profile.id;
  for(const path of ["/admin/users","/admin/user?id="+id,"/admin/events"]) {
    await send(path,null,undefined,401);
    await send(path,a.token,undefined,403);
  }
  await send("/admin/config",a.token,{snow:true,announcement:""},403);
  await send("/admin/access",a.token,{id:b.profile.id,role:"admin",version:0,password:pass},403);
  await send("/library",a.token,{changes:[["recent","ma-ticket-28",Date.now(),true]]});
  await send("/progress",a.token,{topic:"ma-ticket-28",learned:true});
  await send("/assistant",a.token,{question:"Билет 1",chat:"main",revision:0});
  await send("/presence",a.token,{area:"theory",topic:"not-a-ticket"},400);
  await send("/presence",a.token,{area:"unknown",topic:null},400);
  await send("/presence",a.token,{area:"theory",topic:"ma-ticket-28"});
  const list=await send("/admin/users?role=student&q=new",owner.token);
  assert.equal(list.people[0].area,"theory");
  assert.equal(list.people[0].topic,"ma-ticket-28");
  assert.equal(list.found,1);
  assert.equal(list.stats.total,3);
  assert.equal(list.people[0].questions,1);
  const detail=await send("/admin/user?id="+id,owner.token);
  assert.equal(detail.learned[0].topic,"ma-ticket-28");
  assert.equal(detail.lists[0].topic,"ma-ticket-28");
  assert.deepEqual(detail.feed.items.map(row=>row.action),["assistant","learn","read","register"]);
  const directory=JSON.stringify([list,detail,await send("/admin/events",owner.token)]);
  for(const value of [pass,ownerPass,owner.token,a.token,env.ADMIN_HASH,env.ADMIN_SALT,env.PASSWORD_PEPPER,"Билет 1","password_hash","token_hash","password_salt"]) {
    assert.ok(!directory.includes(value));
  }
});

test("Role grants require reauthentication, revoke all old sessions, protect the owner and record changes",async()=>{
  const {pass,ownerPass,send,register,login,owner,role}=await setup();
  const a=await register("reader"), other=await login("reader"), b=await register("editor1");
  const root=owner.token, id=a.profile.id, target=b.profile.id;
  await role(root,owner.profile.id,0,"student",ownerPass,403);
  await role(root,id,0,"owner",ownerPass,400);
  await role(root,id,0,"admin",pass,403);
  await role(root,id,0,"admin");
  await send("/me",a.token,undefined,401);
  await send("/me",other.token,undefined,401);
  const admin=await login("reader");
  assert.equal(admin.profile.login,"reader");
  assert.equal(admin.profile.role,"admin");
  await send("/admin/users",admin.token);
  await role(admin.token,owner.profile.id,0,"student",pass,409);
  await role(admin.token,target,0,"admin",pass,403);
  await role(admin.token,target,0,"editor",pass);
  const editor=await login("editor1");
  assert.equal(editor.profile.role,"editor");
  await send("/admin/users",editor.token,undefined,403);
  await send("/admin/config",editor.token,{snow:true,announcement:"Test"});
  await role(root,target,0,"blocked",ownerPass,409);
  await send("/me",editor.token);
  await role(root,target,1,"blocked");
  await login("editor1",403);
  await send("/admin/config",editor.token,{snow:true,announcement:"Test"},401);
  await role(root,target,2,"student");
  assert.equal((await login("editor1")).profile.role,"student");
  await role(root,id,1,"student");
  await send("/admin/users",admin.token,undefined,401);
  const changes=await send("/admin/events?kind=access",root);
  assert.equal(changes.items.length,5);
  assert.equal(changes.items[0].oldRole,"admin");
  assert.equal(changes.items[0].newRole,"student");
  assert.equal(changes.items[0].targetLogin,"reader");
});
