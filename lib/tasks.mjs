// 과제 제출(스스로 채점한 결과 + 클리닉 시간)과 단어시험의 규칙. 둘 다 assignment.workbook에 stage로 들어 있어
// 이미 설치된 앱(2.6.0 이상)도 과제를 누르면 웹 화면을 그대로 연다.
import {belongsToAssignment,assignmentRow,changeBooking,fail,instant,kstDateTime,lookup,recordFor,required,uid,upsert} from './domain.mjs';
import {MAX_TEST,gradeWord,sameKey,wordPages} from './words.mjs';

export const isTask=a=>a?.workbook?.stage==='check'||a?.workbook?.stage==='words';
/** groups=[지문마다 문항 수]. 문항이 하나뿐인 번호는 '3', 여럿이면 '3-2'로 부른다. */
export const questionIds=groups=>groups.flatMap((n,i)=>n===1?[String(i+1)]:Array.from({length:n},(_,k)=>(i+1)+'-'+(k+1)));
/**
 * 워크북은 [복습 번호들, 연습 번호들]로 이어져 있다. review는 앞쪽 복습 번호의 수이고, 연습 번호는 다시 1번부터 센다.
 * 연습 번호의 문항은 문제, 질문 1, 질문 2 … 순서다. review가 0이면 나누지 않은 과제다.
 */
export const partOf=(v,no)=>{const review=v.review||0;return !review?{part:'',no}:no<=review?{part:'복습',no}:{part:'연습',no:no-review};};
export const askName=(v,no,q)=>partOf(v,no).part==='연습'?q===1?'문제':'질문 '+(q-1):'Q'+q;
export const markName=(v,id)=>{const [no,q]=id.split('-').map(Number),p=partOf(v,no);return (p.part?p.part+' ':'')+p.no+'번'+(q?' '+askName(v,no,q):'');};
/** 표시한 문항을 번호끼리 묶은 글. '복습 3번 Q2·Q4, 연습 4번 문제' */
export function marksText(v,ids){
  const out=new Map();
  for(const id of ids){const [no,q]=id.split('-').map(Number);out.set(no,[...(out.get(no)||[]),...(q?[askName(v,no,q)]:[])]);}
  return [...out].map(([no,qs])=>markName(v,String(no))+(qs.length?' '+qs.join('·'):'')).join(', ');
}
/** 1주차 워크북 최종본(2027-01-02)의 문항 수. 교재 내용은 넣지 않는다. */
export const BOOKS=[{id:'week1',title:'WEEK 1 대의파악 워크북',review:10,groups:[4,4,6,4,4,4,4,3,4,5,...Array(10).fill(3)]}];
/** 학생별 파일의 제목. 'WEEK 1 …'이나 '1주차 …'는 'WEEK1 추가 문항'이 된다. */
export const sheetTitle=title=>{const m=/week\s*(\d+)/i.exec(title)||/(\d+)\s*주차/.exec(title);return (m?'WEEK'+m[1]:title)+' 추가 문항';};
const groupOf=id=>Number(id.split('-')[0]);

const pdfFile=(x,name)=>{
  const pages=Number(x?.pages);
  if(!/^[0-9a-f]{32}$/.test(x?.file||'')||!Number.isInteger(pages)||pages<1||pages>600)fail(name+' PDF를 확인해 주세요.');
  return {file:x.file,name:required(x.name,'파일 이름',150),pages};
};
const pageMap=(map,count,pages,name)=>{
  if(!Array.isArray(map)||map.length!==count||map.some(r=>!Array.isArray(r)||r.length>40||r.some(p=>!Number.isInteger(p)||p<1||p>pages)))fail(name+' PDF의 쪽 번호를 확인해 주세요.');
  return map.map(r=>[...new Set(r)]);
};
/** 추가 문항 PDF와 답지. map[i]는 연습 i+1번(나누지 않은 과제는 i+1번)과 번호가 같은 추가 문항의 쪽이다. 답지는 같은 PDF의 뒤쪽일 수도 있다. */
function checkExtra(extra,count){
  if(!extra)return null;
  const main=pdfFile(extra,'추가 문항'),key=extra.key?pdfFile(extra.key,'답지'):null;
  return {...main,map:pageMap(extra.map,count,main.pages,'추가 문항'),key:key?{...key,map:pageMap(extra.key.map,count,key.pages,'답지')}:null};
}
function saveCheck(state,input){
  const old=input.id?lookup(state.assignments.filter(a=>!a.deletedAt&&a.workbook?.stage==='check'),input.id,'과제'):null;
  const groups=input.groups;
  if(!Array.isArray(groups)||!groups.length||groups.length>60||groups.some(n=>!Number.isInteger(n)||n<1||n>20))fail('문항 수를 확인해 주세요.');
  const review=input.review??old?.workbook.review??0;
  if(!Number.isInteger(review)||review<0||review>=groups.length)fail('연습 문항 수를 확인해 주세요.');
  if(old&&review!==(old.workbook.review||0)&&state.records.some(r=>r.assignmentId===old.id&&r.submittedAt))fail('이미 제출한 학생이 있어 문항 수는 바꿀 수 없습니다.',409);
  if(old&&groups.join()!==old.workbook.groups.join()&&state.records.some(r=>r.assignmentId===old.id&&r.submittedAt))fail('이미 제출한 학생이 있어 문항 수는 바꿀 수 없습니다.',409);
  const row=assignmentRow(state,{...(old||{targetType:input.targetType,targetId:input.targetId}),title:input.title,due:input.due,description:input.description,kind:'online',maxScore:100},old);
  row.workbook={id:'check',stage:'check',groups:[...groups],review,extra:checkExtra(input.extra,groups.length-review)};
  return upsert(state.assignments,row);
}
function cleanWords(list){
  if(!Array.isArray(list)||!list.length||list.length>MAX_TEST)fail('시험 단어는 1개부터 '+MAX_TEST+'개까지 고를 수 있습니다.');
  return list.map(x=>({w:required(x?.w,'단어',80),m:required(x?.m,'뜻',200)}));
}
function assignWords(state,input){
  const words=cleanWords(input.words);
  const row=assignmentRow(state,{targetType:input.targetType,targetId:input.targetId,title:input.title,due:input.due,kind:'online',maxScore:words.length},null);
  row.workbook={id:'words',stage:'words',words};
  return upsert(state.assignments,row);
}
function find(state,actor,input,stage){
  const student=lookup(state.students,actor.role==='student'?actor.studentId:input.studentId,'학생');
  const assignment=state.assignments.find(a=>a.id===input.assignmentId&&(stage?a.workbook?.stage===stage:isTask(a))&&belongsToAssignment(state,a,student));
  if(!assignment)fail('배정된 과제를 찾을 수 없습니다.',404);
  return {student,assignment,record:recordFor(state,assignment.id,student.id)};
}
const blank=(assignment,student)=>({id:uid(),studentId:student.id,assignmentId:assignment.id,completed:false,score:null,published:false,submission:'',submittedAt:null});

/** 학생이 바꿀 수 있는 예약 하나. 이 과제로 잡은 예약이 먼저고, 없으면 가장 가까운 예약이다. */
export function upcomingBooking(state,studentId,bookingId,now=Date.now()){
  const clock=kstDateTime(now);
  const list=state.bookings.filter(b=>b.studentId===studentId&&b.status!=='cancelled').map(b=>({b,s:state.slots.find(s=>s.id===b.slotId)}))
    .filter(x=>x.s&&x.s.date+'T'+x.s.start>clock).sort((x,y)=>(x.s.date+x.s.start).localeCompare(y.s.date+y.s.start));
  return (list.find(x=>x.b.id===bookingId)||list[0])?.b||null;
}
// 틀린 문항, 맞혔지만 어려운 문항, 클리닉 시간을 한 번에 저장한다. 자리가 찼으면 아무것도 저장하지 않는다.
function submitCheck(state,actor,input,now){
  const {student,assignment,record}=find(state,actor,input,'check'),known=new Set(questionIds(assignment.workbook.groups));
  const pick=list=>{
    if(!Array.isArray(list)||list.some(id=>!known.has(id)))fail('표시한 문항을 확인해 주세요.');
    return [...known].filter(id=>list.includes(id));
  };
  const wrong=pick(input.wrong),hard=pick(input.hard).filter(id=>!wrong.includes(id));
  if(!wrong.length&&input.allCorrect!==true)fail('틀린 문항을 누르거나 ‘모두 맞혔어요’를 선택해 주세요.');
  const row=record?{...record}:blank(assignment,student);
  let booking=upcomingBooking(state,student.id,row.check?.bookingId,now);
  if(input.slotId){
    if(!booking)booking=changeBooking(state,actor,{type:'booking.create',slotId:input.slotId},now);
    else if(booking.slotId!==input.slotId)booking=changeBooking(state,actor,{type:'booking.move',bookingId:booking.id,slotId:input.slotId},now);
  }
  Object.assign(row,{check:{wrong,hard,bookingId:booking?.id||''},completed:true,fresh:true,submittedAt:new Date(instant(now)).toISOString(),
    submission:'틀린 문항 '+wrong.length+'개, 어려운 문항 '+hard.length+'개'});
  return upsert(state.records,row);
}

function scoreWords(assignment,row){
  const total=assignment.workbook.words.length,correct=Object.values(row.words.ok).filter(Boolean).length;
  Object.assign(row,{result:{correct,total,review:row.words.review.length},score:correct,published:true,submission:total+'단어 중 '+correct+'단어 정답'});
}
/**
 * 시험지 한 쪽에서 읽은 뜻을 채점해 넣는다. 모든 쪽이 모이면 제출이 끝난다.
 * 읽은 내용은 서버가 만든 값이어야 하므로 applyAction에는 없고 server/words.mjs만 부른다.
 * input={assignmentId,studentId?,page,keys:[그 쪽의 번호],reads:{번호:{text,sure}},verdicts:{번호:'right'|'wrong'|'unsure'}}
 */
export function applyWordScan(state,actor,input,now=Date.now()){
  const {student,assignment,record}=find(state,actor,input,'words');
  if(record?.submittedAt)fail('이미 제출한 단어시험입니다.',409);
  const row=record?{...record}:blank(assignment,student),old=row.words||{read:{},ok:{},review:[],unsure:[],pages:[]};
  const keys=new Set(input.keys),words={read:{...old.read},ok:{...old.ok},review:old.review.filter(n=>!keys.has(n)),unsure:old.unsure.filter(n=>!keys.has(n)),pages:[...new Set([...old.pages,input.page])].sort((a,b)=>a-b)};
  for(const n of input.keys){
    const read=input.reads[n]||{text:'',sure:true},sure=gradeWord(assignment.workbook.words[n-1],read.text),verdict=input.verdicts[n];
    words.read[n]=read.text;words.ok[n]=sure??verdict==='right';
    if(!read.sure)words.unsure.push(n);
    // 정답 목록에 없는 말을 뜻으로 맞게 본 답과 판단하지 못한 답은 선생님이 확인한다.
    if(!read.sure||sure===null&&verdict!=='wrong')words.review.push(n);
  }
  row.words=words;
  if(words.pages.length>=wordPages(assignment.workbook.words.length)){
    Object.assign(row,{submittedAt:new Date(instant(now)).toISOString(),completed:true,...(actor.role==='student'?{fresh:true}:{})});
    scoreWords(assignment,row);
  }
  return upsert(state.records,row);
}
// 선생님이 한 답을 정정하면 같은 시험에서 같은 답을 쓴 학생도 함께 바뀐다.
function markWord(state,input){
  const {assignment,record}=find(state,{role:'teacher'},input,'words'),n=Number(input.n),word=assignment.workbook.words[n-1];
  if(!record?.submittedAt)fail('아직 제출하지 않은 단어시험입니다.',409);
  if(!word||typeof input.correct!=='boolean')fail('단어를 확인해 주세요.');
  const key=sameKey(record.words.read[n]);
  const words=assignment.workbook.words.map((x,i)=>{
    if(i!==n-1||!key)return x;
    const add=(list,on)=>on?[...new Set([...(list||[]),key])]:(list||[]).filter(k=>k!==key);
    return {...x,also:add(x.also,input.correct),not:add(x.not,!input.correct)};
  });
  upsert(state.assignments,{...assignment,workbook:{...assignment.workbook,words}});
  let mine=record;
  for(const r of state.records.filter(r=>r.assignmentId===assignment.id&&r.words&&(r.id===record.id||key&&sameKey(r.words.read[n])===key))){
    const next={...r,words:{...r.words,ok:{...r.words.ok,[n]:input.correct},review:r.words.review.filter(x=>Number(x)!==n)}};
    if(next.submittedAt)scoreWords(assignment,next);
    upsert(state.records,next);
    if(r.id===record.id)mine=next;
  }
  return mine;
}
function acceptWords(state,input){
  const {assignment,record}=find(state,{role:'teacher'},input,'words');
  if(!record?.submittedAt)fail('아직 제출하지 않은 단어시험입니다.',409);
  const next={...record,words:{...record.words,review:[]}};scoreWords(assignment,next);
  return upsert(state.records,next);
}
function reopenWords(state,input){
  const {record}=find(state,{role:'teacher'},input,'words');
  if(!record)fail('아직 제출하지 않은 단어시험입니다.',409);
  state.records=state.records.filter(r=>r.id!==record.id);
  return record;
}
/** 틀린 단어만 모은 학생별 재시험. 이미 만든 학생은 건너뛴다. */
function retestWords(state,input){
  const parent=lookup(state.assignments.filter(a=>!a.deletedAt&&a.workbook?.stage==='words'),input.assignmentId,'단어시험');
  const made=new Set(state.assignments.filter(a=>!a.deletedAt&&a.workbook?.parentId===parent.id).map(a=>a.targetId));
  let count=0;
  for(const r of state.records.filter(r=>r.assignmentId===parent.id&&r.submittedAt&&!made.has(r.studentId))){
    const words=parent.workbook.words.filter((_,i)=>!r.words.ok[i+1]).map(({w,m})=>({w,m}));
    if(!words.length||!state.students.some(s=>s.id===r.studentId))continue;
    const row=assignmentRow(state,{targetType:'student',targetId:r.studentId,title:(parent.title.slice(0,135)+' · 틀린 단어'),due:input.due,kind:'online',maxScore:words.length},null);
    row.workbook={id:'words',stage:'words',words,parentId:parent.id};
    upsert(state.assignments,row);count++;
  }
  if(!count)fail(made.size?'재시험을 새로 만들 학생이 없습니다.':'제출한 학생 가운데 틀린 단어가 있는 학생이 없습니다.',409);
  return parent;
}
const ACTIONS={'check.save':(s,a,i)=>saveCheck(s,i),'check.submit':(s,a,i,n)=>submitCheck(s,a,i,n),'words.assign':(s,a,i)=>assignWords(s,i),
  'words.mark':(s,a,i)=>markWord(s,i),'words.accept':(s,a,i)=>acceptWords(s,i),'words.reopen':(s,a,i)=>reopenWords(s,i),'words.retest':(s,a,i)=>retestWords(s,i)};
/** 이 파일의 작업이면 실행 함수를 돌려준다. 학생은 과제 제출만 할 수 있다. */
export function taskAction(type,actor){
  const run=Object.hasOwn(ACTIONS,type)?ACTIONS[type]:null;
  if(run&&(type==='check.submit')!==(actor.role==='student'))fail(type==='check.submit'?'학생만 제출할 수 있습니다.':'선생님만 변경할 수 있습니다.',403);
  return run;
}

/** 목록에 실어 보낼 학생용 과제. 단어와 뜻은 채점이 끝난 뒤 openTask로만 보낸다. */
export function studentTask({workbook:v,...a}){
  return {...a,workbook:v.stage==='check'?{id:v.id,stage:v.stage,groups:v.groups,review:v.review||0}:{id:v.id,stage:v.stage,total:v.words.length,...(v.parentId?{parentId:v.parentId}:{})}};
}
/** 단어시험 기록은 틀린 번호만 목록에 싣는다. */
export const missedWords=words=>Object.entries(words.ok).filter(([,ok])=>!ok).map(([n])=>Number(n));
export function openTask(state,actor,input){
  if(!actor||!['teacher','student'].includes(actor.role))fail('로그인이 필요합니다.',401);
  const {student,assignment,record}=find(state,actor,input),v=assignment.workbook,done=Boolean(record?.submittedAt);
  const head={kind:v.stage,assignmentId:assignment.id,studentId:student.id,studentName:student.name,title:assignment.title,due:assignment.due,description:assignment.description,submittedAt:record?.submittedAt||null};
  if(v.stage==='check')return {...head,groups:v.groups,review:v.review||0,check:record?.check||null};
  const w=record?.words;
  return {...head,total:v.words.length,pages:wordPages(v.words.length),read:w?.pages||[],result:done?record.result:null,
    items:done?v.words.map((x,i)=>({n:i+1,w:x.w,m:x.m,answer:w.read[i+1]||'',ok:Boolean(w.ok[i+1]),review:w.review.map(Number).includes(i+1),unsure:w.unsure.map(Number).includes(i+1)})):null};
}

/** 나눠 줄 추가 문항 번호. 연습 문항을 틀리면 번호가 같은 추가 문항을 준다. hard면 맞혔지만 어려운 문항도 넣는다. */
export function extraNumbers(v,check,hard=false){
  const review=v.review||0;
  return [...new Set([...check.wrong,...(hard?check.hard:[])].map(groupOf).filter(no=>no>review).map(no=>no-review))].sort((a,b)=>a-b);
}
/** 번호 순서대로 이어 붙일 쪽. 두 번호가 같은 쪽에 있으면 한 번만 넣는다. */
export const pagesFor=(map,numbers)=>[...new Set(numbers.flatMap(no=>map[no-1]||[]))];
/** 과제 하나에서 문항마다 몇 명이 틀리고 어려워했는지. 많이 틀린 순서. */
export function checkTally(assignment,records){
  const count=new Map(questionIds(assignment.workbook.groups).map(id=>[id,{id,wrong:[],hard:[]}]));
  for(const r of records)if(r.assignmentId===assignment.id&&r.check){
    for(const id of r.check.wrong)count.get(id)?.wrong.push(r.studentId);
    for(const id of r.check.hard)count.get(id)?.hard.push(r.studentId);
  }
  return [...count.values()].filter(x=>x.wrong.length||x.hard.length).sort((a,b)=>b.wrong.length-a.wrong.length||b.hard.length-a.hard.length);
}
/** 학생 한 명이 지금까지 틀린 단어. 재시험에서 맞히면 fixed가 된다. 기록은 projectState가 내보낸 선생님용 목록이다. */
export function missedBook(state,studentId){
  const words=new Map();
  const rows=state.records.filter(r=>r.studentId===studentId&&r.submittedAt&&r.missed).map(r=>({r,a:state.assignments.find(a=>a.id===r.assignmentId)})).filter(x=>x.a).sort((x,y)=>x.r.submittedAt.localeCompare(y.r.submittedAt));
  for(const {r,a} of rows)a.workbook.words.forEach((x,i)=>{
    const key=x.w.toLowerCase(),old=words.get(key),missed=r.missed.includes(i+1);
    if(missed)words.set(key,{w:x.w,m:x.m,times:(old?.times||0)+1,last:r.submittedAt,fixed:false});
    else if(old)words.set(key,{...old,fixed:true});
  });
  return [...words.values()].sort((a,b)=>Number(a.fixed)-Number(b.fixed)||b.times-a.times||b.last.localeCompare(a.last));
}
