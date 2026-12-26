// Compile the reviewed notes. Formulas use native MathML in the reader.
const fs=require('node:fs'), path=require('node:path');
const root=path.join(__dirname,'..'),katex=require('../katex.min.js');
const read=f=>fs.readFileSync(f,'utf8').replace(/\r/g,'');
const file=path.join(root,'data.json'),data=JSON.parse(read(file));
const topics=data.subjects.find(s=>s.id==='1').topics;
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const symbols={pm:'±',le:'≤',ge:'≥',ne:'≠',infty:'∞',cdot:'·',to:'→',sim:'∼',approx:'≈',alpha:'α',beta:'β',delta:'δ',Delta:'Δ',varepsilon:'ε',pi:'π',theta:'θ',varphi:'φ',ln:'ln ',cos:'cos ',sin:'sin ',arcsin:'arcsin ',arccos:'arccos ',log:'log',lim:'lim',sum:'∑',in:'∈',notin:'∉',colon:':',qquad:' ',quad:' ',ldots:'…',dots:'…',cdots:'…',left:'',right:'',overrightarrow:'вектор ',bar:'сопряжённое ',sqrt:'√',operatorname:'',mathbb:'',mathrm:'',text:'',binom:'C',times:'×',exists:'∃',forall:'∀',partial:'∂',Rightarrow:'⇒',iff:'⇔',equiv:'≡',circ:'∘',min:'min ',max:'max ',leq:'≤',geq:'≥',neq:'≠'};
function linear(s){
  s=s.replace(/\\dfrac/g,'\\frac').replace(/\\(?:displaystyle|bigl|bigr)\b/g,'').replace(/\\vec\s*/g,'вектор ');
  s=s.replace(/\\frac +/g,'\\frac').replace(/\\(qquad|quad)\b/g,' ').replace(/\\operatorname\{(\w+)\}/g,' $1 ').replace(/\{,\}/g,',').replace(/\\(sin|cos|ln|lim|bar|arcsin|arccos|log)/g,' \\$1');
  s=s.replace(/\\frac([a-z0-9])([a-z0-9])/gi,'($1/$2)').replace(/\\frac([a-z0-9])\{/gi,'{$1}/{').replace(/\\frac\{([^{}]+)\}([a-z0-9])/gi,'{$1}/$2');
  for(let i=0;i<4;i++)s=s.replace(/\\frac\{((?:[^{}]|\{[^{}]*\})*)\}\{((?:[^{}]|\{[^{}]*\})*)\}/g,'($1)/($2)');
  return s.replace(/\\lim_\{([^{}]*)\}/g,'lim($1) ').replace(/\\mathbb\s*R/g,'ℝ').replace(/\\mathbb\s*Z/g,'ℤ').replace(/\\mathbb\s*N/g,'ℕ').replace(/\\binom nk/g,'C_n^k').replace(/\\[,;! ]/g,' ').replace(/\\([a-zA-Z]+)/g,(_,k)=>symbols[k]??k).replace(/[\{\}]/g,m=>m==='{'?'(':')').replaceAll("''","″").replaceAll("'","′").replaceAll('^2','²').replaceAll('^3','³').replace(/\s+/g,' ').trim();
}

function math(s){
  const tree=katex.renderToString(s,{output:'mathml',strict:'error',trust:false});
  const body=tree.split('<semantics>')[1].split('<annotation')[0];
  return '<math class="typeset-math" data-formula="'+escape(linear(s))+'">'+body+'</math>';
}
// A phone may wrap long expressions at operators outside fractions and exponents.
function formula(s){
  if(linear(s).length<27)return math(s);
  let group=0,start=0;
  const terms=[];
  for(let i=0;i<s.length;i++){
    if(s[i]==='{')group++;
    if(s[i]==='}')group--;
    if(group||i<=start||!'+-='.includes(s[i])||s[i-1]==='^')continue;
    const left=s.slice(start,i);
    if(left.includes('\\left') && !left.includes('\\right'))continue;
    if(linear(left).length<9 && s[i]!=='=')continue;
    terms.push(left);
    start=i;
  }
  terms.push(s.slice(start));
  return terms.map(math).join('<wbr>');
}
function render(line){
  const tokens=line.split('$');
  if(!(tokens.length%2))throw Error(line);
  return tokens.map((s,i)=>i%2?formula(s):escape(s).replace(/\*([^*]+)\*/g,'<b>$1</b>')).join('');
}
function table(rows,header,layout=''){
  if(rows.some(row=>row.length!==rows[0].length))throw Error('Unequal row lengths');
  return '<div class="comparison-table'+(layout?' '+layout:'')+'"><table>'+rows.map((row,i)=>{
    const tag=i===0&&header?'th':'td';
    return '<tr>'+row.map(cell=>'<'+tag+'>'+render(cell)+'</'+tag+'>').join('')+'</tr>';
  }).join('')+'</table></div>';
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
  for(let j=0;j<lines.length;j++){
    let line=lines[j];
    if(!line)continue;
    if(line==='---'){sides.push([]);continue;}
    if(line.startsWith('~')&&!brief){
      blocks.push({kind:'heading',text:'Краткая теория'});
      brief=true;
    }
    const print=!brief&&!line.startsWith('!');
    line=line.replace(/^[!~]/,'');
    if(line==='@diagram'){
      const src='./figures/matan-argument.svg',alt='Радиус-вектор точки M и аргумент комплексного числа';
      blocks.push({kind:'figure',src,width:424,height:300,alt,caption:alt});
      sides.at(-1).push('<img src="'+src+'" alt="'+alt+'">');
      continue;
    }
    if(line.startsWith('|')){
      const rows=[line.slice(1).split('::')];
      while(lines[j+1]?.startsWith('|'))rows.push(lines[++j].slice(1).split('::'));
      const hasHeader=!(num==='10' && sides.length===2);
      const layout=num==='10'?(hasHeader?'orders':'equivalents'):num==='13'?'discontinuities':'';
      const html=table(rows,hasHeader,layout);
      sides.at(-1).push(html);
      if(num==='16'){
        for(const k of [0,2])blocks.push({kind:'rich',html:table(rows.map(r=>r.slice(k,k+2)),true)});
      }else blocks.push({kind:'rich',html});
      continue;
    }
    const heading=line.match(/^\*([^*]+)\*$/);
    if(heading||line.startsWith('@')){
      const text=heading?heading[1]:line.slice(1);
      blocks.push({kind:'subheading',text});
      if(print)sides.at(-1).push('<h3>'+escape(text)+'</h3>');
      continue;
    }
    const eq=line.startsWith('=');
    if(print)sides.at(-1).push('<p'+(eq?' class="equation"':'')+'>'+render(eq?line.slice(1):line)+'</p>');
    // Printed continuations repeat the sign at the beginning of the next line.
    if(/^=?\$[+=]/.test(lines[j+1]||''))line=line.replace(/[+=]\$$/,'$');
    let html='<p>'+render(line)+'</p>';
    if(eq){
      const expressions=line.slice(2,-1).split(/\\qquad|\\quad\b/);
      html='<p class="equation formula-row">'+expressions.map(formula).join(' ')+'</p>';
    }
    if(num==='27'&&line.startsWith('*Пеано*')){
      if(lines[j+1].startsWith('$R_n=')){
        sides.at(-1).push('<p>'+render(lines[j+1])+'</p>');
        html+='<p><b>Лагранж</b> '+render(lines[++j])+'</p>';
      }
      html='<div class="remainder">'+html.replace(' <b>Лагранж','</p><p><b>Лагранж')+'</div>';
    }
    blocks.push({kind:eq?'math-block':'rich',html});
  }
  if(!brief||sides.length>2)throw Error(header);
  t.blocks=blocks;t.sourcePages=pages.split(',').map(Number);
  cards.push({num,title:t.title.split('. ').slice(1).join('. ').replace(/\.$/,''),sides});
}
fs.writeFileSync(file,JSON.stringify(data)+'\n');
if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(cards));
