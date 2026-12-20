import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import data from "../data.json" with {type:"json"};

const asset=(id,suffix)=>readFileSync(new URL("../voice/"+id+"."+suffix,import.meta.url));
test("Every bundled ticket has a playable-length AAC recording with matching cues",()=>{
  for(const {id,title} of data.subjects.flatMap(s=>s.topics)){
    const {duration,cues}=JSON.parse(asset(id,"json"));
    assert.ok(cues.length>1 && duration>1,id);
    assert.equal(cues[0][0],0,id);
    assert.ok(title.startsWith(cues[0][1].slice(0,12)),id);
    let last=-1;
    for(const [t,text] of cues){
      assert.ok(t>last && t<duration && text.trim(),id);
      last=t;
    }
    const mp4=asset(id,"m4a");
    assert.equal(mp4.toString("ascii",4,8),"ftyp",id);
    const header=mp4.indexOf("mvhd");
    assert.ok(header>0 && mp4.indexOf("mp4a")>0 && mp4.indexOf("mdat")>0,id);
    assert.equal(mp4[header+4],0,id);
    const length=mp4.readUInt32BE(header+20)/mp4.readUInt32BE(header+16);
    assert.ok(Math.abs(length-duration)<.1,id+" duration");
  }
});
