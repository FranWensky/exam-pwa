import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { environment } from "./library.test.mjs";
import worker from "./worker.mjs";
import { assist, validateInput } from "./tutor.mjs";
import { lookup, makeGuide } from "../guide.js";
import materials from "../data.json" with {type:"json"};

const guide=makeGuide(materials.subjects);
test("Every ticket has text, a unique course/number and working reader prompts",()=>{
  assert.equal(guide.docs.length,142);
  for(const doc of guide.docs){
    const found=lookup(guide,doc.label);
    assert.deepEqual(found.matches.map(m=>m.id),[doc.id],doc.label);
    assert.ok(found.matches[0].text.trim(),doc.label);
    for(const prompt of ["Объясни проще","Приведи пример","Проверь меня","Покажи конспект"]) {
      assert.equal(lookup(guide,prompt,doc.id).matches[0]?.id,doc.id,doc.label);
    }
  }
  assert.ok(lookup(guide,"Матанализ, билет 28").matches[0].note);
  assert.ok(lookup(guide,"билет 22").clarify);
  assert.equal(lookup(guide,"билет 22").matches.length,4);
  assert.equal(lookup(guide,"Как работает метод Гаусса?").matches[0].id,"la-ticket-14");
  assert.equal(lookup(guide,"А как понять, что решений нет?","","la-ticket-14").matches[0].id,"la-ticket-14");
  assert.equal(lookup(guide,"Циклы в C#").matches[0].id,"okprog-ticket-12");
});

function result(content="Проверь знак производной.") {
  return {choices:[{finish_reason:"stop", message:{content, reasoning_content:"private"}}],usage:{neurons:19}};
}
test("Assistant requires login, validates inputs, isolates credentials and enforces a shared burst limit",async()=>{
  const env=environment();
  const calls=[];
  env.AI={async run(model,input){ calls.push(input);return result(); }};
  async function post(data,token,status=200,path="/assistant",Origin=env.SITE_ORIGIN) {
    const headers={Origin,"Content-Type":"application/json"};
    if(token) headers.Authorization="Bearer "+token;
    const r=await worker.fetch(new Request("https://example.test"+path,{method:"POST",headers,body:JSON.stringify(data)}),env);
    assert.equal(r.status,status);
    if(status===200) {assert.equal(r.headers.get("cache-control"),"no-store");return r.json();}
  }
  const credentials={login:"tutorstudent",password:randomUUID()};
  const a=(await post(credentials,null,200,"/register")).token;
  const b=(await post(credentials,null,200,"/login")).token;
  const data={question:"Объясни проще",topic:"ma-ticket-28"};
  await post(data,null,401);
  await post(data,a,403,"/assistant","https://other.invalid");
  for(const invalid of [{role:"admin"},{question:" "},{question:"x".repeat(601)},{question:5},{previous:[]},{topic:"unknown"},{previousId:12},{question:"пароль: вымышленный"}]) {
    await post({...data,...invalid},a,400);
  }
  assert.equal(calls.length,0);
  const response=await post(data,a);
  assert.deepEqual(response,{kind:"answer",answer:"Проверь знак производной.",sources:["ma-ticket-28"]});
  const payload=JSON.stringify(calls[0]);
  for(const forbidden of [a,credentials.login,credentials.password,env.PASSWORD_PEPPER]) assert.ok(!payload.includes(forbidden));
  assert.deepEqual(calls[0].messages.map(m=>m.role),["system","user"]);
  assert.ok(JSON.parse(calls[0].messages[1].content).notes[0].note);
  assert.ok(!calls[0].tools);
  for(let i=0;i<4;i++) await post(data,b);
  await post(data,a,429);
  assert.equal(calls.length,5);
});

test("Failed, invalid and truncated completions stay out of chat. The global budget blocks further calls.",async()=>{
  const {DB}=environment();
  const query=validateInput({question:"Метод Гаусса"});
  const truncated=result();
  truncated.choices[0].finish_reason="length";
  for(const response of [null,{},result("https://example.invalid"),truncated,result("<script>"),result(" ")]) {
    const output=await assist(query,{run:async()=>response},DB);
    assert.equal(output.kind,"fallback");
    assert.equal(output.answer,undefined);
  }
  let count=0;
  const failed={run:async()=>{count++;throw Error("unavailable");}};
  assert.equal((await assist(query,failed,DB)).kind,"fallback");
  await DB.prepare("UPDATE auth_limits SET attempts=? WHERE key='fcadik:day'").bind(8200).run();
  assert.equal((await assist(query,failed,DB)).kind,"limit");
  assert.equal((await assist(validateInput({question:"Билет 1"}),failed,DB)).kind,"clarify");
  assert.equal(count,1);
});
