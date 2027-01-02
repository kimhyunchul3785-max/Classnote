import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {emptyState,applyAction,projectState,openWorkbook,report} from '../lib/domain.mjs';
import {gradeQuestion,planExtras,extraReasons,modelAnswer,publicBook,passageOf,WORKBOOKS} from '../lib/workbook.mjs';
import {library} from '../server/workbooks/index.mjs';
import {assets} from '../scripts/assets.mjs';
import {createDemoState,DEMO_STUDENT_ID} from '../lib/demo.mjs';
import {fixture,learnerRecord,enroll,send,denied,ok as okReply} from './http-fixture.mjs';
import {addDemoWorkbook,demoLibrary} from '../lib/demo-workbook.mjs';

const book=library.week1,teacher={role:'teacher'},NOW='2026-12-28T21:00:00+09:00';
const all=[...book.main.questions,...book.extra.questions];
const byId=Object.fromEntries(all.map(q=>[q.id,q]));
// The answer a student would copy from the teacher's own answer key.
function keyed(q){
  if(q.type==='choice')return [String(q.answer)];
  if(q.type==='multi')return q.answer.map(String);
  if(q.pool)return q.fields.map((_,i)=>modelAnswer(q.pool[i].accept[0]));
  return q.fields.map(f=>f.given?'':f.options?String(f.answer):f.model||modelAnswer(f.accept[0]));
}
const ok=(id,...answer)=>gradeQuestion(byId[id],answer).ok;
function room(){
  const state=emptyState();
  const s=[['가','01011110001'],['나','01011110002']].map(([name,phone])=>applyAction(state,teacher,{type:'student.save',name,phone,school:'한빛고',grade:'고2',className:'A반'},NOW).id);
  const {id}=applyAction(state,teacher,{type:'workbook.assign',workbookId:'week1',targetType:'class',targetId:'A반',due:'2026-12-30T23:59'},NOW,library);
  return {state,s,id,student:i=>({role:'student',studentId:s[i]})};
}
const answersExcept=wrong=>Object.fromEntries(book.main.questions.map(q=>[q.id,wrong.includes(q.id)?['x','x','x','x']:keyed(q)]));
const extrasOf=(state,sid)=>state.assignments.filter(a=>a.workbook?.stage==='extra'&&a.targetId===sid);

test('week 1 is passages 01-10 with extras on 11-20, and every model answer is graded correct',()=>{
  assert.equal(book.main.questions.length,50);assert.equal(book.extra.questions.length,31);
  assert.equal(WORKBOOKS.find(w=>w.id==='week1').total,50);
  assert.ok(book.main.questions.every(q=>passageOf(q.id)<='10'));assert.ok(book.extra.questions.every(q=>passageOf(q.id)>'10'));
  assert.equal(new Set(all.map(q=>q.id)).size,all.length);
  for(const q of all)assert.equal(gradeQuestion(q,keyed(q)).ok,true,q.id+' '+keyed(q));
  for(const part of [book.main,book.extra])for(const q of part.questions)assert.ok(part.passages[passageOf(q.id)],q.id);
});
test('English model answers appear word for word in their passage',()=>{
  const flat=s=>s.replace(/\{[btu]:([^}]*)\}/g,'$1').toLowerCase().replace(/[^a-z0-9]/g,'');
  // 08-2 asks for a conjugated sentence, 04-4/12-3 join text across punctuation only.
  for(const part of [book.main,book.extra])for(const q of part.questions){
    if(q.type!=='fields'||q.id==='08-2')continue;
    const text=flat(part.passages[passageOf(q.id)].sentences.join(' '));
    for(const f of q.pool||q.fields)if(f.accept)assert.ok(text.includes(flat(modelAnswer(f.accept[0]))),q.id+': '+modelAnswer(f.accept[0]));
  }
});
test('grading follows the marking criteria in the answer key',()=>{
  assert.ok(ok('01-1','Natural enemies','pests'));assert.ok(!ok('01-1','pests','natural enemies'));
  assert.ok(ok('01-2','pest problems','importation and establishment of natural enemies'));
  assert.ok(!ok('01-2','pest problems','importation of natural enemies'));
  assert.ok(ok('01-4','concerted research'));assert.ok(ok('01-4','concerted research on factors'));assert.ok(!ok('01-4','a lack of concerted research'));
  assert.ok(ok('02-2','more widely used','disproportionate share of research and development efforts','more widespread adoption'));
  assert.ok(!ok('02-2','more widely used','a share of research-and-development efforts','more widespread adoption'));
  assert.ok(ok('02-4','2','1'));assert.ok(!ok('02-4','1'));assert.ok(!ok('02-4','1','2','3'));
  assert.ok(ok('02-6','self reinforcing'));
  assert.ok(ok('03-4','a good deal of trouble','an enormous amount of work'));assert.ok(!ok('03-4','a good deal of trouble','a good deal of trouble'));
  assert.ok(!ok('03-5','unambiguously'));assert.ok(!ok('03-2','disambiguate the information hitting your eyes by taking context into account'));
  assert.ok(!ok('04-1','breaks the news about its own crisis'));
  assert.ok(ok('04-4','','stealing thunder','perceptions of the crisis as less severe','higher credibility ratings'));
  assert.ok(ok('05-2','먹지 않은 음식에 대한 즐거움은','거의 변하지 않는다'));assert.ok(!ok('05-2','먹지 않은 음식의 쾌락','변하지 않는다'));
  assert.ok(ok('06-3','demanding your attention','give it','throws the ball','catch it'));assert.ok(!ok('06-3','give it','demanding your attention','throws the ball','catch it'));
  const [a,b,c,d]=keyed(byId['08-1']);
  assert.ok(ok('08-1',c,d,a,b));assert.ok(!ok('08-1',a,d,c,b));
  assert.ok(!ok('08-2','leaving its customer’s mission incomplete',keyed(byId['08-2'])[1]));
  assert.ok(!ok('10-2','a huge monster'));assert.ok(!ok('10-3','progress','traditions and cultural uniqueness'));
  assert.ok(ok('10-5','ancient cultures','authenticity'));
  assert.deepEqual(gradeQuestion(byId['02-6'],['self-reinforceing']),{ok:false,review:true});
  assert.deepEqual(gradeQuestion(byId['02-6'],['']),{ok:false,review:false});
  assert.equal(gradeQuestion(byId['09-4'],['미리 예상해 대비한다']).review,true);
});
test('each wrong question brings matching extras',()=>{
  assert.deepEqual(planExtras(book,[]),[]);
  assert.deepEqual(planExtras(book,['01-4']).map(i=>i.q),['16-3']);
  const [why]=extraReasons(book,planExtras(book,['01-4']));
  assert.deepEqual([why.q,why.from,why.concepts],['16-3',['01-4'],['반대 방향']]);assert.equal(why.tips.length,1);
  for(const r of extraReasons(book,planExtras(book,book.main.questions.map(q=>q.id),2)))assert.ok(r.concepts.length&&r.tips.length===r.concepts.length,r.q);
  assert.deepEqual(planExtras(book,['01-3','02-1'],2).map(i=>i.q),['11-1','12-1','13-1','13-2']);
  for(const q of book.main.questions){
    const items=planExtras(book,[q.id],2);
    assert.ok(items.length>=1&&items.length<=2,q.id);
    for(const i of items)assert.ok(byId[i.q].concepts.some(c=>q.concepts.includes(c)),q.id+' → '+i.q);
  }
  const every=planExtras(book,book.main.questions.map(q=>q.id),2);
  assert.equal(new Set(every.map(i=>i.q)).size,every.length);assert.equal(new Set(every.flatMap(i=>i.from)).size,50);
});
test('submitting grades at once and gives that student a personal extra assignment',()=>{
  const {state,s,id,student}=room();
  applyAction(state,student(0),{type:'workbook.submit',assignmentId:id,answers:answersExcept(['02-1','01-4'])},NOW,library);
  const view=projectState(state,student(0));
  assert.equal(view.records[0].score,48);assert.equal(view.records[0].completed,true);assert.equal('answers' in view.records[0],false);
  const [extra]=extrasOf(state,s[0]);
  assert.equal(extra.due,'2026-12-31T23:59');
  assert.deepEqual(new Set(extra.workbook.items.flatMap(i=>i.from)),new Set(['02-1','01-4']));
  assert.equal(projectState(state,student(1)).assignments.length,1);
  assert.throws(()=>openWorkbook(state,student(1),{assignmentId:extra.id},library),/찾을 수 없습니다/);
  assert.throws(()=>applyAction(state,student(0),{type:'workbook.submit',assignmentId:id,answers:answersExcept([])},NOW,library),/이미 제출/);
  assert.equal(report(state,s[0],'2026-12',NOW).average,96);
  applyAction(state,student(0),{type:'workbook.submit',assignmentId:extra.id,answers:{[extra.workbook.items[0].q]:keyed(byId[extra.workbook.items[0].q])}},NOW,library);
  assert.equal(report(state,s[0],'2026-12',NOW).average,96);
  assert.equal(projectState(state,student(0)).records.find(r=>r.assignmentId===extra.id).result.correct,1);
});
test('a perfect workbook gives no extras and old apps cannot overwrite it with plain text',()=>{
  const {state,s,id,student}=room();
  assert.throws(()=>applyAction(state,student(0),{type:'record.submit',assignmentId:id,text:'다 풀었어요'},NOW,library),/최신 버전/);
  applyAction(state,student(0),{type:'workbook.submit',assignmentId:id,answers:answersExcept([])},NOW,library);
  assert.equal(extrasOf(state,s[0]).length,0);
});
test('teacher corrections move the score and the extras together',()=>{
  const {state,s,id,student}=room(),mark=(questionId,correct)=>applyAction(state,teacher,{type:'workbook.mark',assignmentId:id,studentId:s[0],questionId,correct},NOW,library);
  applyAction(state,student(0),{type:'workbook.submit',assignmentId:id,answers:answersExcept(['01-4'])},NOW,library);
  mark('01-4',true);
  assert.equal(extrasOf(state,s[0]).length,0);assert.equal(state.records[0].score,50);
  mark('09-4',false);
  assert.equal(extrasOf(state,s[0])[0].workbook.items[0].from[0],'09-4');assert.equal(state.records[0].review.includes('09-4'),false);
  // Extras already handed in stay, and only what is still missing is added.
  const first=extrasOf(state,s[0])[0];
  applyAction(state,student(0),{type:'workbook.submit',assignmentId:first.id,answers:{[first.workbook.items[0].q]:['x']}},NOW,library);
  mark('01-4',false);
  const later=extrasOf(state,s[0]);
  assert.equal(later.length,2);assert.deepEqual(later[1].workbook.items.map(i=>i.q),['16-3']);
  assert.throws(()=>applyAction(state,student(0),{type:'workbook.mark',assignmentId:id,studentId:s[0],questionId:'01-4',correct:true},NOW,library),/선생님만/);
  applyAction(state,teacher,{type:'workbook.reopen',assignmentId:id,studentId:s[0]},NOW,library);
  assert.equal(extrasOf(state,s[0]).length,1);
  assert.ok(Object.keys(openWorkbook(state,student(0),{assignmentId:id},library).answers).length===50);
});
test('answers stay on the server until the student submits',async()=>{
  const {state,id,student}=room();
  applyAction(state,student(0),{type:'workbook.draft',assignmentId:id,answers:{'01-1':['natural enemies','']}},NOW,library);
  const before=openWorkbook(state,student(0),{assignmentId:id},library),text=JSON.stringify(before.book.questions);
  assert.deepEqual(before.answers,{'01-1':['natural enemies','']});assert.equal(before.results,null);
  for(const key of ['"solution"','"explain"','"accept"','"ko"','"pool"','"answer"','"draft"','"model"','"swap"'])assert.equal(text.includes(key),false,key);
  applyAction(state,student(0),{type:'workbook.submit',assignmentId:id,answers:answersExcept([])},NOW,library);
  assert.equal(openWorkbook(state,student(0),{assignmentId:id},library).book.questions[0].solution[0],'natural enemies');
  const files=await assets();
  for(const [path,file] of Object.entries(files))if(file[0]!=='application/vnd.android.package-archive')assert.equal(/biological control|natural enemies/.test(file[1]),false,path);
});
test('assignment edits keep the workbook, and the demo workbook runs end to end',()=>{
  const {state,id}=room();
  applyAction(state,teacher,{type:'assignment.save',id,targetType:'class',targetId:'A반',kind:'paper',title:'1주차',due:'2026-12-31T22:00',maxScore:5},NOW,library);
  assert.deepEqual([state.assignments[0].kind,state.assignments[0].maxScore,state.assignments[0].workbook.id],['online',50,'week1']);
  const demo=addDemoWorkbook(createDemoState(new Date(NOW)),NOW),me={role:'student',studentId:DEMO_STUDENT_ID};
  const task=demo.assignments.find(a=>a.workbook?.stage==='main');
  assert.deepEqual(extrasOf(demo,demo.students[1].id)[0].workbook.items.length,2);
  applyAction(demo,me,{type:'workbook.submit',assignmentId:task.id,answers:{'01-3':['2']}},NOW,demoLibrary);
  assert.equal(openWorkbook(demo,me,{assignmentId:task.id},demoLibrary).extras.length,1);
});

test('over HTTP: answers are graded, extras arrive, and removed extras leave the database',async t=>{
  const {env,teacher:boss}=await fixture(t);
  const a=await learnerRecord(boss,'워크북 가','01000009001','A반'),b=await learnerRecord(boss,'워크북 나','01000009002','A반');
  const {result}=okReply(await send(boss,{type:'workbook.assign',workbookId:'week1',targetType:'class',targetId:'A반',due:'2030-01-01T23:59'}));
  const pupil=await enroll(env,boss,a),other=await enroll(env,boss,b);
  const blank=okReply(await pupil('/api/workbook/open',{assignmentId:result.id}));
  assert.equal(blank.book.questions.length,50);assert.equal(JSON.stringify(blank).includes('"solution"'),false);
  const sent=okReply(await send(pupil,{type:'workbook.submit',assignmentId:result.id,answers:answersExcept(['01-4'])}));
  const extra=sent.state.assignments.find(x=>x.workbook.stage==='extra');
  assert.deepEqual(extra.workbook.items.map(i=>i.q),['16-3']);
  denied(await other('/api/workbook/open',{assignmentId:extra.id}));
  denied(await send(other,{type:'workbook.mark',assignmentId:result.id,studentId:a.id,questionId:'01-4',correct:true}));
  const fixed=okReply(await send(boss,{type:'workbook.mark',assignmentId:result.id,studentId:a.id,questionId:'01-4',correct:true}));
  assert.equal(fixed.state.assignments.some(x=>x.id===extra.id),false);
  assert.equal(okReply(await boss('/api/state')).state.assignments.some(x=>x.id===extra.id),false);
});
