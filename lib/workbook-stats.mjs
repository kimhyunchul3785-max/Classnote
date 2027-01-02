// 선생님용 워크북 결과 통계와 엑셀 표. 채점 결과(선생님 정정 포함)를 세기만 하고 기록은 바꾸지 않는다.
import {belongsToAssignment,kstDateTime} from './domain.mjs';
import {answerText,isBlank,publicBook} from './workbook.mjs';

function fail(message,status=400){throw Object.assign(new Error(message),{status});}
const percent=(part,whole)=>whole?Math.round(part/whole*1000)/10:null;

/** 문항별·개념별로 센다. rows = [{id, marks:{문항:정오}, answers}]. 받지 않은 문항은 분모에서 빠진다. */
export function tally(questions,rows){
  const perQuestion=questions.map((q,order)=>{
    const got=rows.filter(r=>q.id in r.marks),missed=got.filter(r=>!r.marks[q.id]);
    return {id:q.id,order,tried:got.length,wrong:missed.length,blank:missed.filter(r=>isBlank(q,r.answers[q.id])).length,rate:percent(missed.length,got.length),students:missed.map(r=>r.id)};
  });
  const concepts=[...new Set(questions.flatMap(q=>q.concepts))].map(name=>{
    const ids=questions.filter(q=>q.concepts.includes(name)).map(q=>q.id),list=perQuestion.filter(s=>ids.includes(s.id));
    const tried=list.reduce((n,s)=>n+s.tried,0),wrong=list.reduce((n,s)=>n+s.wrong,0);
    const students=rows.map(r=>{const mine=ids.filter(id=>id in r.marks);return {id:r.id,tried:mine.length,wrong:mine.filter(id=>!r.marks[id]).length};}).filter(s=>s.tried);
    return {name,questions:ids,tried,wrong,rate:percent(wrong,tried),students};
  });
  return {questions:perQuestion,concepts};
}
/** 많이 틀린 순서. 비율이 같으면 틀린 횟수가 많은 쪽이 먼저다. */
export const worstFirst=list=>list.filter(x=>x.wrong).sort((a,b)=>b.rate-a.rate||b.wrong-a.wrong||(a.order??0)-(b.order??0));

/**
 * input = {assignmentId, scope}. scope가 'all'이면 같은 워크북의 다른 배정까지 합치고,
 * 한 학생이 두 번 이상 제출했으면 가장 나중에 제출한 것만 센다.
 */
export function workbookStats(state,actor,input,library){
  if(actor?.role!=='teacher')fail('선생님만 볼 수 있습니다.',403);
  const assignment=state.assignments.find(a=>a.id===input.assignmentId&&a.workbook?.stage==='main'&&!a.deletedAt);
  const book=assignment&&library?.[assignment.workbook.id];
  if(!book)fail('배정한 워크북을 찾을 수 없습니다.',404);
  const same=state.assignments.filter(a=>a.workbook?.stage==='main'&&a.workbook.id===book.id&&!a.deletedAt),all=input.scope==='all';
  const recordOf=(a,s)=>state.records.find(r=>r.assignmentId===a.id&&r.studentId===s.id);
  const graded=r=>Object.fromEntries(Object.keys(r.marks).map(id=>[id,r.fixed?.[id]??r.marks[id]]));
  const students=[];
  for(const s of state.students){
    const mine=(all?same:[assignment]).filter(a=>belongsToAssignment(state,a,s)).map(a=>({a,r:recordOf(a,s)}))
      .sort((x,y)=>(y.r?.submittedAt||'').localeCompare(x.r?.submittedAt||'')||Number(Boolean(y.r))-Number(Boolean(x.r)));
    if(!mine.length)continue;
    const {a,r}=mine[0],done=Boolean(r?.submittedAt);
    const given=state.assignments.filter(x=>x.workbook?.parentId===a.id&&x.targetId===s.id&&!x.deletedAt),answered=given.map(x=>recordOf(x,s)).filter(x=>x?.submittedAt);
    const marks=Object.assign({},...answered.map(graded));
    students.push({id:s.id,name:s.name,school:s.school,grade:s.grade,className:s.className,assignmentId:a.id,status:done?'submitted':r?'started':'none',submittedAt:r?.submittedAt||null,
      ...(done?{correct:r.result.correct,total:r.result.total,review:r.result.review}:{}),marks:done?graded(r):{},answers:done?r.answers:{},
      extra:{given:given.reduce((n,x)=>n+x.workbook.items.length,0),answered:Object.keys(marks).length,correct:Object.values(marks).filter(Boolean).length,marks,answers:Object.assign({},...answered.map(x=>x.answers))}});
  }
  students.sort((a,b)=>a.name.localeCompare(b.name,'ko'));
  const questionsOf=stage=>publicBook(book,{workbook:{stage}},{reveal:true,teacher:true}).questions;
  const part=(stage,rows)=>{const questions=questionsOf(stage);return {questions,...Object.fromEntries(Object.entries(tally(questions,rows)).map(([k,v])=>[k==='questions'?'byQuestion':'byConcept',v]))};};
  const submitted=students.filter(s=>s.status==='submitted');
  return {assignmentId:assignment.id,title:assignment.title,bookTitle:book.title,due:assignment.due,target:assignment.targetType==='class'?assignment.targetId:state.students.find(s=>s.id===assignment.targetId)?.name||'학생',
    scope:all?'all':'this',assignments:same.length,assigned:students.length,submitted:submitted.length,
    average:submitted.length?Math.round(submitted.reduce((n,s)=>n+s.correct,0)/submitted.length*10)/10:null,total:book.main.questions.length,
    students,main:part('main',submitted),extra:part('extra',submitted.filter(s=>s.extra.answered).map(s=>({id:s.id,marks:s.extra.marks,answers:s.extra.answers})))};
}

const STATUS={submitted:'제출',started:'푸는 중',none:'제출 전'};
const when=iso=>iso?kstDateTime(iso).replace('T',' '):'';
/** 통계를 엑셀 시트로. 정오표의 O·X는 선생님 정정을 반영한 결과이고, 빈칸은 배정되지 않았거나 제출하지 않은 것이다. */
export function statsSheets(data,nameOf){
  const list=data.students,names=new Map(list.map(s=>[s.id,s.name]));
  const mark=(marks,id)=>id in marks?(marks[id]?'O':'X'):'';
  const grid=(part,pick)=>[['이름','반',...part.questions.map(q=>nameOf(q.id))],...list.filter(s=>Object.keys(pick(s)).length).map(s=>[s.name,s.className,...part.questions.map(q=>mark(pick(s),q.id))])];
  const byQuestion=(part,label)=>part.questions.map((q,i)=>{const s=part.byQuestion[i];return [label,nameOf(q.id),q.concepts.join(', '),q.prompt,q.solution.join(' / ')+(q.draft?' (정답 초안)':''),s.tried,s.wrong,s.blank,s.rate,s.students.map(id=>names.get(id)).join(', ')];});
  const byConcept=(part,label)=>part.byConcept.filter(c=>c.tried).map(c=>[label,c.name,c.questions.length,c.tried,c.wrong,c.rate]);
  const concepts=data.main.byConcept,right=(c,id)=>{const s=c.students.find(x=>x.id===id);return s?percent(s.tried-s.wrong,s.tried):'';};
  const answers=(part,label,s,x)=>part.questions.filter(q=>q.id in x.marks).map(q=>[s.name,s.className,label,nameOf(q.id),answerText(q,x.answers[q.id])||'(빈칸)',q.solution.join(' / '),mark(x.marks,q.id)]);
  return [
    {name:'학생별 결과',widths:[10,16,12,8,10,17,9,9,10,10,12,12,12],rows:[['이름','반','학교','학년','상태','제출 시각','맞은 문항','전체 문항','100점 환산','확인할 답','추가문항 배정','추가문항 제출','추가문항 정답'],
      ...list.map(s=>[s.name,s.className,s.school,s.grade,STATUS[s.status],when(s.submittedAt),s.correct??'',s.total??'',s.total?percent(s.correct,s.total):'',s.review??'',s.extra.given,s.extra.answered,s.extra.answered?s.extra.correct:''])]},
    {name:'문항 통계',widths:[10,11,18,50,44,8,8,8,10,40],rows:[['구분','문항','개념','문제','정답','푼 학생','틀린 학생','빈칸','오답률(%)','틀린 학생 이름'],...byQuestion(data.main,'워크북'),...byQuestion(data.extra,'추가문항').filter(r=>r[5])]},
    {name:'개념 통계',widths:[10,20,9,11,11,10],rows:[['구분','개념','문항 수','채점한 답','틀린 답','오답률(%)'],...byConcept(data.main,'워크북'),...byConcept(data.extra,'추가문항')]},
    {name:'학생별 개념 정답률',widths:[10,16,...concepts.map(()=>14)],rows:[['이름','반',...concepts.map(c=>c.name+'(%)')],...list.filter(s=>s.status==='submitted').map(s=>[s.name,s.className,...concepts.map(c=>right(c,s.id))])]},
    {name:'워크북 정오표',widths:[10,16,...data.main.questions.map(()=>8)],rows:grid(data.main,s=>s.marks)},
    {name:'추가문항 정오표',widths:[10,16,...data.extra.questions.map(()=>9)],rows:grid(data.extra,s=>s.extra.marks)},
    {name:'학생 답안',widths:[10,16,10,11,50,50,7],rows:[['이름','반','구분','문항','학생 답','정답','정오'],...list.flatMap(s=>[...answers(data.main,'워크북',s,s),...answers(data.extra,'추가문항',s,s.extra)])]},
  ];
}
