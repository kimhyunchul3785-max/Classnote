// 워크북 채점과 추가문항 배부 규칙. 서버와 웹이 함께 쓰므로 여기에는 정답을 두지 않는다.
// 문항과 정답은 server/workbooks/ 에 있고, 제출 전에는 publicBook()을 거친 내용만 학생에게 내려간다.

// 선생님이 배정할 수 있는 워크북. 새 주차를 추가하면 server/workbooks/index.mjs와 여기에 한 줄씩 더한다.
// groups: 지문마다 문항 수. 과제를 낼 때 번호판을 만드는 데 쓴다(test/tasks.test.mjs가 실제 문항과 비교).
const GROUPS=[5,7,6,5,5,4,4,3,4,7];
export const WORKBOOKS=[{id:'week1',title:'대의파악 1주차 워크북',total:50,groups:GROUPS}];
export const MAX_ANSWER=600;

const letters=text=>String(text??'').normalize('NFKC').toLowerCase().replace(/[^a-z0-9가-힣ㄱ-ㅎ]/g,'');
const words=text=>String(text).split(/\s+/).map(letters).filter(Boolean);
const ARTICLES=['a','an','the'];

const compiled=new Map();
// [x] 선택, [?x] 선택이면서 모범답안에 숨김, [...x y] 앞에서부터 일부만 써도 됨. 맨 앞 관사는 항상 선택이다.
function compile(pattern){
  let entry=compiled.get(pattern);
  if(entry)return entry;
  let body='',leading=true;
  for(const [,group,text] of pattern.matchAll(/\[(\.\.\.|\??)([^\]]*)\]|([^[]+)/g).map(m=>m[3]===undefined?[0,m[1],m[2]]:[0,null,m[3]])){
    const list=words(text);
    if(!list.length)continue;
    if(group==='...')body+=list.reduceRight((rest,word)=>'(?:'+word+rest+')?','');
    else if(group!==null)body+='(?:'+list.map((w,i)=>leading&&i===0&&ARTICLES.includes(w)?'(?:'+w+')?':w).join('')+')?';
    else for(const word of list){
      if(leading&&ARTICLES.includes(word))body+='(?:'+word+')?';
      else{body+=word;leading=false;}
    }
  }
  entry={test:new RegExp('^(?:a|an|the)?'+body+'$'),
    forms:[letters(pattern.replace(/\[[^\]]*\]/g,' ')),letters(pattern.replace(/\[(?:\.\.\.|\?)?/g,' '))],
    model:pattern.replace(/\[\?[^\]]*\]\s*/g,'').replace(/\[(?:\.\.\.)?|\]/g,'').replace(/\s+/g,' ').trim()};
  compiled.set(pattern,entry);
  return entry;
}
export const modelAnswer=pattern=>compile(pattern).model;

function distance(a,b){
  let row=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=1;i<=a.length;i++){
    const next=[i];
    for(let j=1;j<=b.length;j++)next[j]=Math.min(next[j-1]+1,row[j]+1,row[j-1]+(a[i-1]===b[j-1]?0:1));
    row=next;
  }
  return row[b.length];
}
// 철자 한두 글자 차이는 오답으로 두되 선생님이 확인하도록 표시한다.
const nearly=(value,spec)=>(spec.accept||[]).some(p=>compile(p).forms.some(f=>f.length>4&&Math.abs(f.length-value.length)<=3&&distance(value,f)<=Math.max(1,Math.min(3,Math.floor(f.length*.08)))));
function fits(value,spec){
  if(spec.given)return true;
  if(spec.options)return Number(value)===spec.answer;
  const text=letters(value);
  if(!text)return false;
  if(spec.ko)return !spec.deny?.some(d=>text.includes(letters(d)))&&spec.ko.every(group=>group.some(w=>text.includes(letters(w))));
  return spec.accept.some(p=>compile(p).test.test(text));
}
function matchPool(values,pool,used=new Set(),at=0){
  if(at===values.length)return true;
  return pool.some((spec,i)=>{
    if(used.has(i)||!fits(values[at],spec))return false;
    used.add(i);
    const done=matchPool(values,pool,used,at+1);
    used.delete(i);
    return done;
  });
}
function permutations(list){
  return list.length<2?[list]:list.flatMap((x,i)=>permutations([...list.slice(0,i),...list.slice(i+1)]).map(rest=>[x,...rest]));
}
export const isBlank=(q,answer)=>!(answer||[]).some((v,i)=>!q.fields?.[i]?.given&&String(v??'').trim());

/** 한 문항 채점. ok는 정답 여부, review는 선생님이 한 번 더 볼 문항인지 여부다. */
export function gradeQuestion(q,answer){
  const values=answer||[];
  if(isBlank(q,values))return {ok:false,review:false};
  if(q.type==='choice')return {ok:Number(values[0])===q.answer,review:false};
  if(q.type==='multi'){
    const picked=[...new Set(values.map(Number))].sort((a,b)=>a-b);
    return {ok:picked.join()===[...q.answer].sort((a,b)=>a-b).join(),review:false};
  }
  const cells=q.fields.map((_,i)=>values[i]??'');
  let ok;
  if(q.pool)ok=matchPool(cells,q.pool);
  else{
    const swap=q.swap||[],moving=new Set(swap.flat());
    ok=q.fields.every((spec,i)=>moving.has(i)||fits(cells[i],spec))&&
      (!swap.length||permutations(swap).some(order=>swap.every((group,g)=>group.every((cell,k)=>fits(cells[cell],q.fields[order[g][k]])))));
  }
  const written=q.fields.some(f=>f.ko);
  const near=!ok&&cells.some(v=>{const t=letters(v);return t&&(q.pool||q.fields.filter(f=>f.accept)).some(spec=>nearly(t,spec));});
  return {ok,review:written||near||(!ok&&Boolean(q.draft))};
}
export const passageOf=id=>id.split('-')[0];

/**
 * 본 워크북에서 틀린 문항마다 같은 개념을 다루는 추가문항을 perWrong개까지 고른다.
 * 같은 추가문항은 한 번만 배부하고, 어떤 오답 때문에 왔는지 from에 모두 남긴다.
 */
export function planExtras(book,wrongIds,perWrong=2){
  const picked=new Map(),wrong=new Set(wrongIds);
  const list=book.main.questions.filter(q=>wrong.has(q.id));
  const link=(q,from)=>picked.set(q.id,[...(picked.get(q.id)||[]),from]);
  for(const q of list){
    const pool=book.extra.questions.filter(e=>e.concepts.some(c=>q.concepts.includes(c)));
    const fresh=pool.filter(e=>!picked.has(e.id)).slice(0,perWrong);
    const chosen=fresh.length?fresh:[...pool].sort((a,b)=>picked.get(a.id).length-picked.get(b.id).length).slice(0,1);
    for(const e of chosen)link(e,q.id);
  }
  return book.extra.questions.filter(e=>picked.has(e.id)).map(e=>({q:e.id,from:picked.get(e.id)}));
}
/** 추가문항마다 어떤 오답 때문에, 어떤 개념을 연습하려고 배정됐는지 붙인다. 화면이 이 내용으로 배정 이유를 보여 준다. */
export function extraReasons(book,items){
  const main=new Map(book.main.questions.map(q=>[q.id,q])),extra=new Map(book.extra.questions.map(q=>[q.id,q]));
  return items.map(item=>{
    const shared=(extra.get(item.q)?.concepts||[]).filter(c=>item.from.some(id=>main.get(id)?.concepts.includes(c)));
    return {q:item.q,from:item.from,concepts:shared.map(c=>book.concepts[c]),tips:shared.map(c=>book.guides?.[c]).filter(Boolean)};
  });
}
const publicField=f=>({label:f.label,...(f.given?{given:f.given}:{}),...(f.options?{options:f.options}:{}),...(f.ko?{written:true}:{})});
function solution(q){
  if(q.type==='choice')return [q.choices[q.answer-1]];
  if(q.type==='multi')return q.answer.map(n=>q.marks[n-1]+'. '+q.choices[n-1]);
  if(q.pool)return q.pool.map(s=>modelAnswer(s.accept[0]));
  return q.fields.map(f=>f.given||f.model||(f.options?f.options[f.answer-1]:modelAnswer(f.accept[0])));
}
/** 학생이 쓴 답을 한 줄 글자로. 엑셀 저장과 통계에서 쓴다. q는 publicBook이 만든 문항이다. */
export function answerText(q,row){
  if(isBlank(q,row))return '';
  if(q.type==='choice')return q.choices[Number(row[0])-1]||'';
  if(q.type==='multi')return row.map(Number).sort((a,b)=>a-b).map(n=>q.marks[n-1]+'. '+q.choices[n-1]).join(' / ');
  return q.fields.map((f,i)=>f.given?'':(f.label?f.label+': ':'')+(f.options?f.options[Number(row[i])-1]||'-':row[i]||'-')).filter(Boolean).join(' / ');
}
/** 화면에 보낼 지문과 문항. reveal이 참일 때만 정답과 해설을 붙인다. */
export function publicBook(book,assignment,{reveal=false,teacher=false}={}){
  const part=book[assignment.workbook.stage],items=assignment.workbook.items;
  const why=items&&new Map(extraReasons(book,items).map(r=>[r.q,r]));
  const chosen=items?part.questions.filter(q=>items.some(i=>i.q===q.id)):part.questions;
  const questions=chosen.map(q=>({
    id:q.id,type:q.type,prompt:q.prompt,concepts:q.concepts.map(c=>book.concepts[c]),
    ...(q.box?{box:q.box}:{}),...(q.choices?{choices:q.choices}:{}),...(q.marks?{marks:q.marks}:{}),
    ...(q.fields?{fields:q.fields.map(publicField)}:{}),...(q.type==='choice'&&reveal?{answer:q.answer}:{}),
    ...(items?{from:why.get(q.id).from,why:why.get(q.id)}:{}),
    ...(reveal?{solution:solution(q),explain:q.explain}:{}),...(teacher&&q.draft?{draft:true}:{}),
  }));
  const nos=[...new Set(questions.map(q=>passageOf(q.id)))];
  return {id:book.id,title:book.title,stage:assignment.workbook.stage,questions,
    passages:nos.map(no=>({no,...part.passages[no]}))};
}
