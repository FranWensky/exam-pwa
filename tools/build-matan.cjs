// Compile the reviewed notes. Formulas use native MathML in the reader.
const fs=require('node:fs'), path=require('node:path');
const root=path.join(__dirname,'..'),katex=require('../katex.min.js');
const read=f=>fs.readFileSync(f,'utf8').replace(/\r/g,'');
const file=path.join(root,'data.json'),data=JSON.parse(read(file));
const topics=data.subjects.find(s=>s.id==='1').topics;
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const symbols={pm:'±',le:'≤',ge:'≥',ne:'≠',infty:'∞',cdot:'·',to:'→',sim:'∼',approx:'≈',alpha:'α',beta:'β',delta:'δ',Delta:'Δ',varepsilon:'ε',pi:'π',theta:'θ',varphi:'φ',ln:'ln ',cos:'cos ',sin:'sin ',arcsin:'arcsin ',arccos:'arccos ',log:'log',lim:'lim',sum:'∑',in:'∈',notin:'∉',colon:':',qquad:' ',quad:' ',ldots:'…',dots:'…',cdots:'…',left:'',right:'',overrightarrow:'вектор ',bar:'сопряжённое ',sqrt:'√',operatorname:'',mathbb:'',mathrm:'',text:'',binom:'C',times:'×',exists:'∃',forall:'∀',partial:'∂',Rightarrow:'⇒',iff:'⇔',equiv:'≡',circ:'∘',min:'min ',max:'max ',leq:'≤',geq:'≥',neq:'≠'};
function linear(s){
  s=s.replace(/\\frac +/g,'\\frac').replace(/\\(qquad|quad)\b/g,' ').replace(/\\operatorname\{(\w+)\}/g,' $1 ').replace(/\{,\}/g,',').replace(/\\(sin|cos|ln|lim|bar|arcsin|arccos|log)/g,' \\$1');
  s=s.replace(/\\frac([a-z0-9])([a-z0-9])/gi,'($1/$2)').replace(/\\frac([a-z0-9])\{/gi,'{$1}/{').replace(/\\frac\{([^{}]+)\}([a-z0-9])/gi,'{$1}/$2');
  for(let i=0;i<4;i++)s=s.replace(/\\frac\{((?:[^{}]|\{[^{}]*\})*)\}\{((?:[^{}]|\{[^{}]*\})*)\}/g,'($1)/($2)');
  return s.replace(/\\lim_\{([^{}]*)\}/g,'lim($1) ').replace(/\\mathbb\s*R/g,'ℝ').replace(/\\mathbb\s*Z/g,'ℤ').replace(/\\mathbb\s*N/g,'ℕ').replace(/\\binom nk/g,'C_n^k').replace(/\\[,;! ]/g,' ').replace(/\\([a-zA-Z]+)/g,(_,k)=>symbols[k]??k).replace(/[\{\}]/g,m=>m==='{'?'(':')').replaceAll("''","″").replaceAll("'","′").replaceAll('^2','²').replaceAll('^3','³').replace(/\s+/g,' ').trim();
}
function render(line) {
  const tokens=line.split('$');
  if(!(tokens.length%2))throw Error(line);
  return tokens.map((s,i)=>{
    if(!(i%2))return escape(s).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>');
    const tree=katex.renderToString(s,{output:'mathml',strict:'error',trust:false});
    const body=tree.split('<semantics>')[1].split('<annotation')[0];
    return '<math class="typeset-math" data-formula="'+escape(linear(s))+'">'+body+'</math>';
  }).join('');
}
const notes=read(path.join(__dirname,'matan-notes.txt')).trim().split(/^#/m).slice(1);
if(notes.length!==topics.length)throw Error('Missing tickets');
const cards=[];
for(const [index,note] of notes.entries()){
  const [header,...lines]=note.trim().split('\n');
  const [num,pages]=header.split(' '),t=topics[index];
  if(+num!==index+1||t.id!=='ma-ticket-'+num)throw Error(header);
  const blocks=[{kind:'heading',text:'Полная теория'}],sides=[[]];
  let brief=false;
  for(let line of lines){
    if(!line)continue;
    if(line==='---'){sides.push([]);continue;}
    if(line[0]==='~'){if(!brief)blocks.push({kind:'heading',text:'Краткая теория'});brief=true;line=line.slice(1)}
    if(line[0]==='@'){
      blocks.push({kind:'subheading',text:line.slice(1)});
      if(!brief)sides.at(-1).push('<h3>'+escape(line.slice(1))+'</h3>');
      continue;
    }
    const eq=line.startsWith('=');
    if(eq && !/^=\$[^$]+\$/.test(line))throw Error(line);
    const html='<p'+(eq?' class="equation"':'')+'>'+render(eq?line.slice(1):line)+'</p>';
    // Allow line breaks between complete formulas, including on narrow screens.
    let reader=html;
    if(eq){
      const expressions=line.slice(2,-1).split(/\\qquad|\\quad(?=\\text\{для)/)
        .flatMap(expr=>expr.split(/(?==\\lim_\{x\\to0\}\\frac\{\\cos|\\cdots\+\(-1\)|\+\\alpha\(\\alpha-1\)x\^2)/));
      reader='<p class="equation formula-row">'+expressions.map(expr=>render('$'+expr+'$')).join(' ')+'</p>';
    }
    if(num==='27' && /^\*\*(Пеано|Лагранж)/.test(line)){
      reader='<div class="remainder">'+html.replace(' <b>Лагранж','</p><p><b>Лагранж')+'</div>';
    }
    blocks.push({kind:eq?'math-block':'rich',html:reader});
    if(!brief)sides.at(-1).push(html);
  }
  if(!brief||sides.length>2)throw Error(header);
  t.blocks=blocks;t.sourcePages=pages.split(',').map(Number);
  delete t.answerStatus;delete t.answerNote;
  cards.push({num,title:t.title.split('. ').slice(1).join('. ').replace(/\.$/,''),sides});
}
fs.writeFileSync(file,JSON.stringify(data)+'\n');
if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(cards));
