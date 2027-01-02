import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,applyAction,projectState,report,KEEP_DELETED} from '../lib/domain.mjs';
import {workbookStats,statsSheets,worstFirst} from '../lib/workbook-stats.mjs';
import {makeXlsx,columnName} from '../lib/xlsx.mjs';
import {modelAnswer} from '../lib/workbook.mjs';
import {library} from '../server/workbooks/index.mjs';
import {fixture,learnerRecord,enroll,send,denied,ok} from './http-fixture.mjs';

const book=library.week1,teacher={role:'teacher'},NOW='2027-01-02T21:00:00+09:00',DAY=86400000;
const keyed=q=>q.type==='choice'?[String(q.answer)]:q.type==='multi'?q.answer.map(String):q.pool?q.fields.map((_,i)=>modelAnswer(q.pool[i].accept[0])):q.fields.map(f=>f.given?'':f.options?String(f.answer):f.model||modelAnswer(f.accept[0]));
const except=(wrong,blank=[])=>Object.fromEntries(book.main.questions.filter(q=>!blank.includes(q.id)).map(q=>[q.id,wrong.includes(q.id)?['x','x','x','x']:keyed(q)]));
function room(){
  const state=emptyState(),s=['가','나','다'].map((name,i)=>applyAction(state,teacher,{type:'student.save',name,phone:'0101111000'+i,school:'한빛고',grade:'고2',className:'A반'},NOW).id);
  const assign=(target={targetType:'class',targetId:'A반'})=>applyAction(state,teacher,{type:'workbook.assign',workbookId:'week1',...target,due:'2027-01-30T23:59'},NOW,library).id;
  const submit=(i,id,answers,at=NOW)=>applyAction(state,{role:'student',studentId:s[i]},{type:'workbook.submit',assignmentId:id,answers},at,library);
  return {state,s,assign,submit,stats:(id,scope)=>workbookStats(state,teacher,{assignmentId:id,scope},library)};
}
const extraOf=(state,sid)=>state.assignments.find(a=>a.workbook?.stage==='extra'&&a.targetId===sid);

test('statistics count wrong answers by question and concept among students who submitted',()=>{
  const {state,s,assign,submit,stats}=room(),id=assign();
  submit(0,id,except(['01-1','02-1']));submit(1,id,except(['01-1'],['03-1']));
  const r=stats(id),q=x=>r.main.byQuestion.find(v=>v.id===x);
  assert.deepEqual([r.assigned,r.submitted,r.average,r.total],[3,2,48,50]);
  assert.deepEqual([q('01-1').tried,q('01-1').wrong,q('01-1').rate,q('01-1').blank],[2,2,100,0]);
  assert.deepEqual([q('03-1').wrong,q('03-1').blank,q('03-1').students],[1,1,[s[1]]]);
  assert.equal(worstFirst(r.main.byQuestion)[0].id,'01-1');
  const concept=r.main.byConcept.find(c=>c.questions.includes('01-1')),ids=new Set(concept.questions);
  assert.equal(concept.tried,ids.size*2);
  assert.equal(concept.wrong,['01-1','02-1'].filter(x=>ids.has(x)).length+['01-1','03-1'].filter(x=>ids.has(x)).length);
  // A teacher correction changes the statistics, the record is the only source.
  applyAction(state,teacher,{type:'workbook.mark',assignmentId:id,studentId:s[0],questionId:'01-1',correct:true},NOW,library);
  assert.equal(stats(id).main.byQuestion.find(v=>v.id==='01-1').wrong,1);
  assert.throws(()=>workbookStats(state,{role:'student',studentId:s[0]},{assignmentId:id},library),{status:403});
});
test('extras are counted only for the students who received and submitted them',()=>{
  const {state,s,assign,submit,stats}=room(),id=assign();
  submit(0,id,except(['01-1']));submit(1,id,except([]));
  const extra=extraOf(state,s[0]),ids=extra.workbook.items.map(i=>i.q),answer=Object.fromEntries(book.extra.questions.filter(q=>ids.includes(q.id)).map((q,i)=>[q.id,i?keyed(q):['x','x','x']]));
  assert.equal(stats(id).students.find(x=>x.id===s[0]).extra.given,ids.length);
  submit(0,extra.id,answer);
  const r=stats(id);
  assert.equal(r.extra.byQuestion.filter(v=>v.tried).length,ids.length);
  assert.equal(r.extra.byQuestion.find(v=>v.id===ids[0]).wrong,1);
  assert.deepEqual([r.students.find(x=>x.id===s[0]).extra.correct,r.students.find(x=>x.id===s[1]).extra.given],[ids.length-1,0]);
});
test('scope all joins other assignments of the same workbook and keeps each student’s latest submission',()=>{
  const {s,assign,submit,stats}=room(),id=assign(),again=assign({targetType:'student',targetId:s[0]});
  submit(0,id,except(['01-1']));submit(0,again,except([]),'2027-01-03T21:00:00+09:00');submit(1,id,except(['01-1']));
  assert.equal(stats(id).main.byQuestion.find(v=>v.id==='01-1').wrong,2);
  const all=stats(id,'all');
  assert.deepEqual([all.assignments,all.submitted,all.main.byQuestion.find(v=>v.id==='01-1').wrong],[2,2,1]);
});
test('the workbook export has every sheet and never turns an answer into a formula',()=>{
  const {s,assign,submit,stats}=room(),id=assign();
  submit(0,id,{...except([]),'01-1':['=HYPERLINK("http://x")','<b>&']});
  const sheets=statsSheets(stats(id),q=>q),of=name=>sheets.find(x=>x.name===name).rows;
  assert.equal(of('학생별 결과').length,4);assert.deepEqual(of('워크북 정오표')[1].slice(0,3),['가','A반','X']);
  assert.equal(of('워크북 정오표')[0].length,52);assert.equal(of('학생 답안').length,51);
  for(const sheet of sheets)for(const row of sheet.rows)assert.ok(row.length<=sheet.rows[0].length,sheet.name);
  const file=Buffer.from(makeXlsx(sheets)),text=file.toString('utf8');
  assert.equal(file.subarray(0,4).toString('latin1'),'PK\x03\x04');
  assert.ok(text.includes('=HYPERLINK(&quot;http://x&quot;)'));assert.ok(!text.includes('<f>'));
  assert.deepEqual([0,25,26,51,52,701,702].map(columnName),['A','Z','AA','AZ','BA','ZZ','AAA']);
});
test('a deleted workbook disappears everywhere, comes back whole, and is purged after 30 days',()=>{
  const {state,s,assign,submit,stats}=room(),id=assign(),student={role:'student',studentId:s[0]};
  submit(0,id,except(['01-1']));
  const before=JSON.stringify(projectState(state,student)),average=report(state,s[0],'2027-01',NOW).average;
  const remove=at=>applyAction(state,teacher,{type:'workbook.delete',assignmentId:id},at,library);
  assert.throws(()=>applyAction(state,student,{type:'workbook.delete',assignmentId:id},NOW,library),{status:403});
  assert.throws(()=>applyAction(state,teacher,{type:'workbook.delete',assignmentId:extraOf(state,s[0]).id},NOW,library),{status:404});
  remove(NOW);
  const mine=projectState(state,student),all=projectState(state,teacher);
  assert.deepEqual([mine.assignments,mine.records,mine.trash],[[],[],undefined]);
  assert.deepEqual([all.assignments,all.records],[[],[]]);
  assert.deepEqual([all.trash.length,all.trash[0].submitted],[1,1]);
  assert.equal(report(state,s[0],'2027-01',NOW).average,null);
  assert.throws(()=>stats(id),{status:404});
  assert.throws(()=>submit(1,id,except([])),{status:404});
  assert.throws(()=>applyAction(state,teacher,{type:'assignment.save',id,title:'x',due:'2027-01-30T23:59'},NOW,library),{status:404});
  applyAction(state,teacher,{type:'workbook.restore',assignmentId:id},NOW,library);
  assert.equal(JSON.stringify(projectState(state,student)),before);assert.equal(report(state,s[0],'2027-01',NOW).average,average);
  remove(NOW);
  const later=days=>new Date(Date.parse(NOW)+days*DAY).toISOString(),touch=at=>applyAction(state,teacher,{type:'record.seen',recordIds:[]},at,library);
  touch(later(KEEP_DELETED-1));assert.equal(state.assignments.length,2);
  touch(later(KEEP_DELETED));assert.deepEqual([state.assignments,state.records],[[],[]]);
});
test('a submission stays new until the teacher opens it, and students never see the flag',()=>{
  const {state,s,assign,submit}=room(),id=assign();
  const homework=applyAction(state,teacher,{type:'assignment.save',title:'숙제',kind:'online',targetType:'class',targetId:'A반',due:'2027-01-30T23:59',maxScore:10},NOW).id;
  const hand=text=>applyAction(state,{role:'student',studentId:s[1]},{type:'record.submit',assignmentId:homework,text},NOW);
  submit(0,id,except(['01-1']));hand('답');
  const fresh=()=>projectState(state,teacher).records.filter(r=>r.fresh).map(r=>r.id);
  assert.equal(fresh().length,2);
  for(const i of [0,1])assert.ok(projectState(state,{role:'student',studentId:s[i]}).records.every(r=>!('fresh' in r)));
  applyAction(state,teacher,{type:'record.seen',recordIds:fresh()},NOW);assert.equal(fresh().length,0);
  hand('고친 답');assert.equal(fresh().length,1);
  applyAction(state,teacher,{type:'workbook.reopen',assignmentId:id,studentId:s[0]},NOW,library);
  assert.equal(fresh().length,1);
});
test('over HTTP: statistics are for the teacher only and deletion survives a reload',async t=>{
  const {env,teacher:desk}=await fixture(t),kid=await learnerRecord(desk,'가','01077770001','A반'),client=await enroll(env,desk,kid);
  const id=ok(await send(desk,{type:'workbook.assign',workbookId:'week1',targetType:'class',targetId:'A반',due:'2027-12-30T23:59'})).result.id;
  ok(await send(client,{type:'workbook.submit',assignmentId:id,answers:except(['01-1'])}));
  denied(await client('/api/workbook/stats',{assignmentId:id}));
  assert.equal(ok(await desk('/api/workbook/stats',{assignmentId:id})).main.byQuestion[0].wrong,1);
  denied(await send(client,{type:'record.seen',recordIds:[]}));
  ok(await send(desk,{type:'workbook.delete',assignmentId:id}));
  assert.equal(ok(await client('/api/state')).state.assignments.length,0);
  assert.equal(ok(await desk('/api/state')).state.trash.length,1);
  ok(await send(desk,{type:'workbook.restore',assignmentId:id}));
  assert.equal(ok(await client('/api/state')).state.assignments.length,2);
});
