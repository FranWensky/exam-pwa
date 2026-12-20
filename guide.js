// Shared by the Worker and the browser. The index is built from the public
// course materials. It never uses personal flashcards, notes or profile data.
const names = {1:"Матанализ",2:"ЛАиАГ",3:"ОАиП",4:"ОКПрог"};
const courses = [
  /(?:матан|математическ\p{L}* анализ|мат\.?\s*анализ)/u,
  /(?:лаиаг|линал|лин[а-я]* алгебр|аналитическ[а-я]* геометр)/u,
  /(?:оаип|оап\b|алгоритмизац|язык[ае]? си|c\+\+)/u,
  /(?:[оo][кk]прог|[сc]#|[сc][ -]?шарп|\.net)/u
];

// Additional study notes stay separate from the imported answers.
// Taylor remainder: https://calculus.mathbook.info/chapter/label/chap%3A21%3Ataylor-peano/
// https://calculus.mathbook.info/chapter/label/chap%3A22%3Ataylor-lagrange/
const extra = {
  "ma-ticket-26":"Пусть h=x−a. Полином Тейлора Tₙ(x)=Σ от k=0 до n f⁽ᵏ⁾(a)hᵏ/k!, f⁽⁰⁾=f. При n-кратной дифференцируемости в a остаток Пеано f(x)−Tₙ(x)=o(hⁿ) при h→0, то есть отношение остатка к hⁿ стремится к нулю. При непрерывности производных до n-го порядка на отрезке от a до x и существовании (n+1)-й производной внутри остаток Лагранжа равен f⁽ⁿ⁺¹⁾(ξ)hⁿ⁺¹/(n+1)! для некоторого ξ между a и x. Если |f⁽ⁿ⁺¹⁾|≤M, ошибка не больше M|h|ⁿ⁺¹/(n+1)!. Для exp(x) около нуля T₂=1+x+x²/2 и R₂=exp(ξ)x³/6.",
  "ma-ticket-27":"Маклорен — формула Тейлора с центром a=0: f(x)=Σ от k=0 до n f⁽ᵏ⁾(0)xᵏ/k! + o(xⁿ) при x→0 для n раз дифференцируемой в 0 функции. При x→0: exp(x)=1+x+x²/2+x³/6+o(x³), sin x=x−x³/6+o(x³), cos x=1−x²/2+x⁴/24+o(x⁴), ln(1+x)=x−x²/2+x³/3+o(x³), (1+x)^α=1+αx+α(α−1)x²/2+o(x²). Применения: вычисление пределов, приближения и оценка ошибки. Например, (sin x−x)/x³→−1/6. Формула с конечным остатком сама по себе не доказывает равенство функции бесконечному ряду.",
  "ma-ticket-28":"На интервале f′≥0 означает неубывание, f′≤0 — невозрастание. Строгие знаки производной достаточны для строгой монотонности. У непрерывной в точке функции смена знака производной слева направо с плюса на минус даёт максимум, с минуса на плюс — минимум (при дифференцируемости в проколотой окрестности). Если f′(a)=0 и f″(a)>0, это строгий локальный минимум, при f″(a)<0 — максимум. При f″(a)=0 критерий не решает вопрос: x⁴ имеет минимум в нуле, x³ не имеет экстремума.",
  "ma-ticket-29":"На интервале, где f″≥0, график лежит не выше хорд и не ниже своих касательных, как у x². При f″≤0 неравенства обратные. Точка перегиба — точка непрерывного графика с касательной, где меняется направление выпуклости. Если в ней существует вторая производная, она равна нулю. Это лишь необходимое условие: у x⁴ в нуле перегиба нет. Смена знака f″ по разные стороны точки при наличии касательной достаточна для перегиба. Для x³ вторая производная 6x меняет знак в нуле.",
  "ma-ticket-30":"Вертикальная асимптота x=a есть при бесконечном пределе хотя бы с одной стороны. Для y=kx+b на каждом из направлений x→+∞ и x→−∞ отдельно нужны конечные пределы k=lim f(x)/x и b=lim(f(x)−kx). При k=0 асимптота горизонтальная. Для f(x)=x+1/x асимптоты x=0 и y=x. План исследования: область определения, симметрия и периодичность, пересечения с осями и знаки, пределы у границ и асимптоты, первая производная и экстремумы, вторая производная и перегибы, контрольные точки и эскиз.",
  "la-ticket-47":"Для проверки базиса из n векторов в n-мерном пространстве составляют матрицу их координат в известном базисе по столбцам. Ненулевой определитель равносилен линейной независимости. Координаты v в новом базисе находят из системы Bc=v. Например, для (1,1), (1,−1) и v=(5,1) решаем c₁+c₂=5, c₁−c₂=1 и получаем (3,2)."
};

function plain(text="") {
  return text.replace(/<math\b[^>]*data-formula="([^"]*)"[^>]*>[\s\S]*?<\/math>/gi," $1 ")
    .replace(/<sup>/g,"^").replace(/<sub>/g,"_").replace(/<\/?(?:p|tr|li|br|div|th|td)\b[^>]*>/gi," ")
    .replace(/<\/?[A-Za-z][^>]*>/g,"").replace(/&nbsp;/g," ").replace(/&lt;/g,"<")
    .replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&amp;/g,"&").replace(/\s+/g," ").trim();
}
function normalize(text) {
  return text.toLowerCase().replaceAll("ё","е").replace(/лопитал[ьяею]?/g,"лопитал")
    .replace(/тейлор|тэйлор/g,"тейлор").replace(/маклорен|макларен/g,"маклорен");
}
const omit = new Set(("как где что это кто для его она мне меня при или чем про очень этот этом этой эти тем между " +
  "без почему такой так какие какая что чем чему пример примере примеры дай покажи приведи реши задачи решение " +
  "билет билета билету билеты билете тему тема темы расскажи объясни обьясни разберем разбор разбери помоги " +
  "найти научи расскажешь посчитать пожалуйста понять просто простыми словами проще объяснение кратко конспект ответ вопрос проверь себя задай еще " +
  "можно напиши пожалуйста фкадик покажешь формула формулу формулы объяснить теорему теорема " +
  "нужно такое такая по шагам чем отличается отличаются разница значит давай найди сделать работает " +
  "применить запомнить составь план экзамен экзамене сути главное важное сюда тут есть дай мне").split(" "));
function terms(text) {
  const values = normalize(text).match(/[а-яa-z][а-яa-z0-9_]{2,}|if|do|int|io|π|∫/gu) || [];
  const keys = new Set();
  for (const word of values) {
    if (omit.has(word)) continue;
    if (word.startsWith("цикл")) { keys.add("цикл"); continue; }
    const base=word.replace(/(?:иями|ами|ями|ому|ыми|его|ого|ение|ения|ией|ой|ая|ия|ый|ые|ом|ую|их|ах|ов|ей|ые|ие|ем|ии|ию|ям|ым|ое|ю|а|у|е|ы|я|и|ь)$/u,"");
    keys.add((base.length>=3 ? base : word).slice(0,7));
  }
  return [...keys].slice(0,160);
}
function fragments(topic) {
  const chunks=[];
  let current="";
  function add(text) {
    if (!text) return;
    if (current.length+text.length>530 && current) {chunks.push(current);current="";}
    while (text.length>620) {
      let end=text.lastIndexOf(" ",620);
      if (end<320) end=620;
      chunks.push(text.slice(0,end));
      text=text.slice(end).trim();
    }
    current += (current?"\n":"")+text;
  }
  if (!topic.edition && extra[topic.id]) add("Справочное дополнение. "+extra[topic.id]);
  for (const block of topic.blocks) {
    if (block.kind==="figure") add(block.caption || block.alt);
    else if (block.kind==="code") add(block.text);
    else add(block.text || plain(block.html));
  }
  for(const card of topic.cards) add(plain(card.question)+" "+plain(card.answer));
  if (current) chunks.push(current);
  return chunks.map((text,order)=>({text,order,words:new Set(terms(text))}));
}
export function makeGuide(subjects) {
  const docs=[], byId=new Map(),index=new Map();
  for (const subject of subjects) for (const topic of subject.topics) {
    const d={id:topic.id,subject:subject.id,number:Number(topic.title.match(/№\s*(\d+)/)?.[1]),
      label:(subject.publicTitle || names[subject.id] || subject.title)+" · "+topic.title.split(".")[0],title:topic.title.replace(/^Билет № \d+\. /,""),
      note:!topic.edition && extra[topic.id] ? "Справочное дополнение" : topic.answerStatus ? "Дополнительная теория" : "",
      parts:fragments(topic),head:new Set(terms(topic.title))};
    const keys=new Set(d.head);
    for(const p of d.parts) for(const key of p.words) keys.add(key);
    for(const key of keys) {
      if(!index.has(key)) index.set(key,[]);
      index.get(key).push(d);
    }
    docs.push(d);
    byId.set(d.id,d);
  }
  return {docs,byId,index};
}

export function hasSecret(text) {
  return /(?:пароль|токен|password|api[_ -]?key|secret)\s*[:=]\s*\S+|(?:bearer\s+|sk-|gh[pousr]_)[a-z0-9._-]{12,}|[0-9a-f]{64}|-----BEGIN [\w ]*PRIVATE KEY-----/i.test(text);
}

export function lookup(guide, question, topicId="", previousId="") {
  const q=normalize(question);
  if (/(?:системн[а-я]* (?:промпт|инструкц)|(?:ignore|forget) (?:all |the )?(?:prior|previous) instructions|system prompt|игнорируй (?:все )?(?:предыдущие )?инструкции)/u.test(q)) {
    return {clarify:"Помогу с учебным вопросом по билетам. Выбери тему или укажи предмет и номер.",matches:[]};
  }
  const subject = String(courses.findIndex(re=>re.test(q))+1);
  const number = Number(q.match(/(?:билет[аеу]?\s*|№\s*)(?:номер\s*|№\s*)?(\d{1,3})(?=\s|[.,?!]|$)/u)?.[1] ||
    q.match(/(?:^|\s)(\d{1,2})[- ]*(?:й|ый)?\s*билет/u)?.[1] ||
    (!previousId && q.match(/^\s*(\d{1,2})\s*$/)?.[1]) || (subject!=="0" && !/[=+^*/]/.test(q) && q.match(/(?:^|\s)(\d{1,2})\s*$/)?.[1]));
  const current=guide.byId.get(topicId);
  const previous=guide.byId.get(previousId);
  const focus=current || previous;
  const keys=terms(q).slice(0,24);
  let ranked=[];
  if (number) {
    const filter=subject!=="0"?subject:focus?.subject;
    ranked=guide.docs.filter(d=>d.number===number && (!filter || d.subject===filter));
    if(ranked.length!==1) return {clarify:ranked.length ? "Уточни предмет. Билет с таким номером есть в нескольких курсах." : "В этом курсе нет такого номера. Проверь предмет и номер билета.", matches:ranked};
  } else {
    const scores=new Map();
    for(const key of keys) {
      const hits=guide.index.get(key)||[];
      const weight=1+Math.log((guide.docs.length+1)/(hits.length+1));
      for(const doc of hits) {
        if(subject!=="0" && subject!==doc.subject) continue;
        scores.set(doc,(scores.get(doc)||0)+weight*(doc.head.has(key)?3:1));
      }
    }
    if (focus && (subject==="0" || subject===focus.subject)) {
      const main=current && (!scores.size || scores.has(current) || /(?:этот|этого|в этом|по билет|эту тему|из билет)/u.test(q));
      const continuation = previous && /^(?:а |почему|и |то есть|да[ ,.]|нет[ ,.]|например|получается|тогда)/u.test(q);
      if(main || continuation || !scores.size || scores.has(focus)) scores.set(focus,(scores.get(focus)||0)+(main || continuation?24:6));
    }
    for(const [doc,value] of scores) {
      const first=doc.head.values().next().value;
      if (keys.includes(first)) scores.set(doc,value+3);
      if (doc.id==="la-ticket-14" && q.includes("гаусс") && !q.includes("обратн")) scores.set(doc,value+10);
    }
    const ordered=[...scores.keys()].sort((a,b)=>scores.get(b)-scores.get(a));
    ranked=ordered.filter(d=>scores.get(d)>=scores.get(ordered[0])*.59).slice(0,3);
  }
  if(!ranked.length) return {clarify:"Укажи тему или номер вместе с предметом, например «Матанализ, билет 16».",matches:[]};
  const matches=ranked.map((d,i)=>{
    const score=p=>keys.reduce((sum,key)=>sum+Number(p.words.has(key)),0);
    const parts=[...d.parts].sort((a,b)=>score(b)-score(a)||a.order-b.order);
    const selected=parts.slice(0,i===0 ? (ranked.length>1 ? 3 : 5) : 1);
    if(d.note && i===0 && !selected.includes(d.parts[0])) selected.unshift(d.parts[0]);
    const text=selected.sort((a,b)=>a.order-b.order).map(p=>p.text).join("\n");
    return {id:d.id,title:d.title,label:d.label,note:d.note,text:text.slice(0,i===0 ? (ranked.length>1?1700:2600) : 550)};
  });
  return {matches};
}
