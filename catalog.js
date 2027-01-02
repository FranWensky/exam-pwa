// The editorial API supplies text and file references only. Never treat it as HTML.
export function withEditions(base,rows) {
  const subjects=base.map(s=>({...s,topics:s.topics.slice()}));
  for(const row of rows.filter(r=>r.kind==="course" && !r.original)) {
    let course=subjects.find(s=>s.id===row.item);
    if(!course) {course={id:row.item,sections:[],topics:[]};subjects.push(course);}
    course.title=course.publicTitle=row.title;
  }
  for(const row of rows.filter(r=>r.kind==="ticket")) {
    const s=subjects.find(course=>course.id===row.course);
    if(!s || row.original) continue;
    const pos=s.topics.findIndex(t=>t.id===row.item);
    const old=s.topics[pos];
    // The bundled answer already contains edits through this revision, even offline.
    if(old?.includedEdition && row.id<=old.includedEdition) continue;
    const blocks=row.replace ? [] : [...(old?.blocks||[])];
    if(row.text) blocks.push({kind:"authored",text:row.text});
    const topic={...(old || {id:row.item,cards:[],section:null}),title:"Билет № "+row.number+". "+row.title,
      blocks,files:row.files,edition:row.id};
    if(row.replace) {delete topic.answerStatus;delete topic.answerNote;}
    if(pos<0) s.topics.push(topic);
    else s.topics[pos]=topic;
  }
  return subjects;
}
