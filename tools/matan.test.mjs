import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import katex from "../katex.min.js";
import data from "../data.json" with {type:"json"};

const notes=readFileSync(new URL("./matan-notes.txt",import.meta.url),"utf8")
  .replace(/\r/g,"").trim().split(/^#/m).slice(1);
const topics=data.subjects.find(s=>s.id==="1").topics;
const full=t=>t.blocks.slice(1,t.blocks.findIndex(b=>b.text==="Краткая теория"));
const visible=s=>s.replace(/<[^>]+>|\s|\u2061/g,"").replaceAll("&gt;",">").replaceAll("&lt;","<").replaceAll("&amp;","&");

// Compare glyphs, ignoring the additional MathML wrappers for mobile line breaks.
function printText(cell){
  return cell.replace(/^=/,"").split("$").map((part,i)=>i%2?
    visible(katex.renderToString(part,{output:"mathml"}).split("<annotation")[0]):
    part.replace(/[\s*]/g,"")).join("");
}

test("Every line and table cell of the reviewed cards appears in the full answers",()=>{
  assert.equal(notes.length,30);
  assert.equal(topics.length,notes.length);
  for(const [i,note] of notes.entries()){
    const [header,...lines]=note.trim().split("\n");
    const [id,pages]=header.split(" ");
    const t=topics[i], blocks=full(t);
    assert.equal(t.id,"ma-ticket-"+id);
    assert.deepEqual(t.sourcePages,pages.split(",").map(Number));
    const text=blocks.map(b=>b.html?visible(b.html):b.text?.replace(/\s/g,"")).join(" ");
    for(let [j,line] of lines.entries()){
      if(!line||line==="---"||/^[!~]/.test(line))continue;
      if(line==="@diagram"){
        assert.ok(blocks.some(b=>b.kind==="figure"&&b.src==="./figures/matan-argument.svg"));
        continue;
      }
      if(/^=?\$[+=]/.test(lines[j+1]||""))line=line.replace(/[+=]\$$/,"$");
      for(const cell of line.replace(/^\|/,"").split("::")){
        assert.ok(text.includes(printText(cell)),t.id+" "+cell);
      }
    }
  }
});

test("The five Maclaurin expansions retain both remainders",()=>{
  const remainders=full(topics[26]).filter(b=>b.html?.includes('class="remainder"'));
  assert.equal(remainders.length,5);
  for(const {html} of remainders)assert.match(html,/Пеано.*Лагранж/);
});
