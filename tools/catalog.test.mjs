import test from "node:test";
import assert from "node:assert/strict";
import {withEditions} from "../catalog.js";

test("Bundled corrections survive cached editions, but a newer edit or restore wins",()=>{
  const ticket={id:"t",title:"Билет № 1. Вопрос",includedEdition:12,blocks:[{kind:"rich",html:"<p>New</p>"}]};
  const base=[{id:"s",topics:[ticket]}];
  const apply=(id,replace=true)=>withEditions(base,[{id,item:"t",kind:"ticket",course:"s",number:1,title:"Вопрос",replace,text:"Draft"}])[0].topics[0];
  assert.deepEqual(apply(9),ticket);
  assert.deepEqual(apply(12),ticket);
  assert.deepEqual(apply(13).blocks,[{kind:"authored",text:"Draft"}]);
  assert.deepEqual(apply(14,false).blocks,[...ticket.blocks,{kind:"authored",text:"Draft"}]);
});