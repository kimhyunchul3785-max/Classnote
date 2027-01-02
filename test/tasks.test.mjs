import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {library} from '../server/workbooks/index.mjs';
import {WORKBOOKS,passageOf} from '../lib/workbook.mjs';
import {checkTally,extraPages,marksOf,missedBook,questionIds} from '../lib/tasks.mjs';
import {gradeWord,parseWords,sameKey,wordBoxes,wordPages} from '../lib/words.mjs';
import {fixture,learnerRecord,enroll,send,denied,ok} from './http-fixture.mjs';

const PHOTO='/9j/'+'A'.repeat(400),DUE='2030-01-01T23:59';
async function claude(t,reply){
  const seen=[],server=createServer(async(req,res)=>{
    let raw='';for await(const c of req)raw+=c;
    const body=JSON.parse(raw);seen.push(body);const out=reply(body);
    res.writeHead(out.status||200,{'Content-Type':'application/json'});
    res.end(JSON.stringify(out.status?{type:'error',error:{type:'api_error',message:'x'}}:{id:'m',type:'message',role:'assistant',model:body.model,stop_reason:'end_turn',stop_sequence:null,usage:{input_tokens:1,output_tokens:1},content:[{type:'text',text:JSON.stringify(out)}]}));
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>server.close());
  return {seen,env:{ANTHROPIC_API_KEY:'k',SCAN_BASE_URL:'http://127.0.0.1:'+server.address().port}};
}
async function room(t,reply){
  const {env,teacher}=await fixture(t),api=reply?await claude(t,reply):{seen:[],env:{}};Object.assign(env,api.env);
  const a=await learnerRecord(teacher,'학생 가','01000009001','A반'),b=await learnerRecord(teacher,'학생 나','01000009002','A반');
  return {env,teacher,a,b,seen:api.seen,one:await enroll(env,teacher,a),two:await enroll(env,teacher,b)};
}
const slot=async(teacher,start,end,capacity=1)=>ok(await send(teacher,{type:'slot.save',date:'2029-12-20',start,end,place:'클리닉실',capacity,changeUntil:'2029-12-20T09:00'})).result.id;
const check=async(teacher,more={})=>ok(await send(teacher,{type:'check.save',title:'1주차',targetType:'class',targetId:'A반',due:DUE,groups:[3,1,2],extra:null,...more})).result.id;
const stateOf=async client=>ok(await client('/api/state')).state;

test('the week 1 preset matches the real workbook',()=>{
  const count=new Map();for(const q of library.week1.main.questions)count.set(passageOf(q.id),(count.get(passageOf(q.id))||0)+1);
  assert.deepEqual(WORKBOOKS[0].groups,[...count.values()]);
});
test('wrong items, hard items and the clinic time are saved together, or not at all',async t=>{
  const r=await room(t),id=await check(r.teacher),first=await slot(r.teacher,'15:00','15:30'),second=await slot(r.teacher,'16:00','16:30');
  const done=ok(await send(r.one,{type:'check.submit',assignmentId:id,wrong:['1-2','2'],hard:['2','3-1'],slotId:first}));
  assert.deepEqual([done.state.records[0].check.wrong,done.state.records[0].check.hard],[['1-2','2'],['3-1']]);
  assert.equal(done.state.bookings[0].slotId,first);assert.equal(done.state.records[0].completed,true);
  // 마지막 자리가 찬 시간: 표시도 저장되지 않는다.
  const full=await send(r.two,{type:'check.submit',assignmentId:id,wrong:['1-1'],hard:[],slotId:first});
  assert.equal(full.status,409);const other=await stateOf(r.two);assert.equal(other.records.length,0);assert.equal(other.bookings.length,0);
  // 다시 내면서 시간을 바꾸면 예약은 하나로 유지된다.
  const again=ok(await send(r.one,{type:'check.submit',assignmentId:id,wrong:[],hard:[],allCorrect:true,slotId:second}));
  assert.deepEqual(again.state.bookings.map(b=>b.slotId),[second]);assert.deepEqual(again.state.records[0].check.wrong,[]);
  for(const bad of [{wrong:[],hard:[]},{wrong:['9-9'],hard:[]},{wrong:'1',hard:[]}])denied(await send(r.one,{type:'check.submit',assignmentId:id,...bad}));
  denied(await send(r.teacher,{type:'check.submit',assignmentId:id,wrong:['2'],hard:[]}));
  denied(await send(r.one,{type:'check.save',title:'x',targetType:'class',targetId:'A반',due:DUE,groups:[1],extra:null}));
  // 낸 학생이 있으면 문항 수는 못 바꾸지만 추가문항은 나중에 붙일 수 있다.
  const edit={type:'check.save',id,title:'1주차',due:DUE};
  denied(await send(r.teacher,{...edit,groups:[3,1,3],extra:null}));ok(await send(r.teacher,{...edit,groups:[3,1,2],extra:{file:'a'.repeat(32),name:'추가.pdf',pages:6,map:[[1,2],[3],[3,6]]}}));
  denied(await send(r.teacher,{...edit,groups:[3,1,2],extra:{file:'a'.repeat(32),name:'x',pages:2,map:[[1],[2],[3]]}}));
});
test('extra pages follow the marks and never reach students',async t=>{
  assert.deepEqual(questionIds([3,1,2]),['1-1','1-2','1-3','2','3-1','3-2']);
  const extra={map:[[1,2],[3],[3,6]]},marks={wrong:['3-1','1-2'],hard:['2']};
  assert.deepEqual(extraPages(extra,marksOf(marks)).map(p=>p.page),[1,2,3,6]);assert.deepEqual(extraPages(extra,marksOf(marks,false)).map(p=>p.page),[1,2,3,6]);
  assert.deepEqual(extraPages(extra,['2']),[{page:3,from:[2]}]);
  const r=await room(t),id=await check(r.teacher,{groups:WORKBOOKS[0].groups,extra:{source:'week1'}});
  ok(await send(r.one,{type:'check.submit',assignmentId:id,wrong:['1-1'],hard:['2-1']}));
  assert.equal(JSON.stringify(await stateOf(r.one)).includes('week1'),false);
  denied(await r.one('/api/check/extras',{assignmentId:id,studentIds:[r.a.id]}));denied(await r.two('/api/files/get',{id:'x',part:0}));
  const {sheets}=ok(await r.teacher('/api/check/extras',{assignmentId:id,studentIds:[r.a.id,r.b.id]}));
  assert.equal(sheets.length,1);assert.ok(sheets[0].book.questions.length>=2);assert.deepEqual(sheets[0].hard,['02-1']);
  assert.ok(sheets[0].book.questions.every(q=>q.why.from.every(x=>['01-1','02-1'].includes(x))));
  const only=ok(await r.teacher('/api/check/extras',{assignmentId:id,studentIds:[r.a.id],hard:false})).sheets[0];assert.ok(only.book.questions.every(q=>q.why.from.join()==='01-1'));
  const s=await stateOf(r.teacher);assert.deepEqual(checkTally(s.assignments[0],s.records).map(x=>x.id),['1-1','2-1']);
});
test('extra question PDFs are stored in parts for the teacher only',async t=>{
  const r=await room(t),pdf='JVBERi0xLjcK';
  denied(await r.one('/api/files/put',{part:0,data:pdf}));denied(await r.teacher('/api/files/put',{part:0,data:'AAAA'}));
  const {id}=ok(await r.teacher('/api/files/put',{part:0,data:pdf}));ok(await r.teacher('/api/files/put',{id,part:1,data:'QUJD'}));
  assert.deepEqual(ok(await r.teacher('/api/files/get',{id,part:1})),{data:'QUJD',parts:2});
  denied(await r.teacher('/api/files/put',{id:'0'.repeat(32),part:1,data:'QUJD'}));
  // 하루가 지나면 과제에 연결하지 않은 파일만 지운다.
  await check(r.teacher,{groups:[1],extra:{file:id,name:'a.pdf',pages:1,map:[[1]]}});
  const loose=ok(await r.teacher('/api/files/put',{part:0,data:pdf})).id;
  await r.env.DB.prepare('UPDATE class_files SET created=1').bind().run();ok(await r.teacher('/api/files/put',{part:0,data:pdf}));
  ok(await r.teacher('/api/files/get',{id,part:0}));assert.equal((await r.teacher('/api/files/get',{id:loose,part:0})).status,404);
});
test('word lists are read from pasted text and meanings are graded by rule first',()=>{
  const {words,skipped}=parseWords('1\tabandon\t버리다, 포기하다\nabundant 풍부한\nlook after\n~을 돌보다\nDay 1\n');
  assert.deepEqual(words,[{w:'abandon',m:'버리다, 포기하다'},{w:'abundant',m:'풍부한'},{w:'look after',m:'~을 돌보다'}]);assert.deepEqual(skipped,['Day 1']);
  const w={w:'abandon',m:'버리다, (계획을) 포기하다'};
  for(const good of ['버리다','포기하다','포기하다, 버리다','계획을 포기하다'])assert.equal(gradeWord(w,good),true,good);
  assert.equal(gradeWord(w,''),false);assert.equal(gradeWord(w,'떠나다'),null);assert.equal(gradeWord(w,'버리다, 줍다'),null);
  assert.equal(gradeWord({...w,also:[sameKey('떠나다')]},'떠나다'),true);assert.equal(gradeWord({...w,not:[sameKey('버리다')]},'버리다'),false);
  for(const n of [1,12,50,51,100]){const b=wordBoxes(n);assert.equal(b.length,n);assert.equal(b.at(-1).page,wordPages(n));assert.ok(b.every(x=>x.y+x.h<=281&&x.x+x.w<=199));}
});
test('a word test photo is read without answers, judged, corrected and retested',async t=>{
  const words=[['abandon','버리다'],['abundant','풍부한'],['accurate','정확한'],['adapt','적응하다']].map(([w,m])=>({w,m}));
  const r=await room(t,body=>JSON.stringify(body.output_config).includes('verdict')?{results:[{n:2,verdict:'right'},{n:3,verdict:'wrong'},{n:1,verdict:'wrong'}]}
    :{page:1,cells:[{cell:'1',text:'버리다',sure:true},{cell:'2',text:'많은',sure:true},{cell:'3',text:'적당한',sure:true},{cell:'77',text:'x',sure:true}]});
  const id=ok(await send(r.teacher,{type:'words.assign',title:'단어 1',targetType:'class',targetId:'A반',due:DUE,words})).result.id;
  // 시험 전에는 단어도 뜻도 학생에게 가지 않는다.
  const before=JSON.stringify([await stateOf(r.one),ok(await r.one('/api/task/open',{assignmentId:id}))]);for(const secret of ['abandon','버리다'])assert.equal(before.includes(secret),false);
  const scan=ok(await r.one('/api/words/scan',{assignmentId:id,photo:PHOTO}));
  assert.deepEqual(scan.task.result,{correct:2,total:4,review:1});assert.deepEqual(scan.task.items.map(x=>x.ok),[true,true,false,false]);assert.equal(scan.task.items[1].review,true);
  const reading=JSON.stringify(r.seen[0]);for(const secret of ['버리다','풍부한','abandon','학생 가'])assert.equal(reading.includes(secret),false,secret);
  assert.deepEqual(JSON.parse(r.seen[1].messages[0].content[0].text).map(x=>x.n),[2,3]);   // 규칙으로 정해진 답은 묻지 않는다.
  assert.equal((await r.one('/api/words/scan',{assignmentId:id,photo:PHOTO})).status,409);
  // 선생님이 둘째 학생 것을 대신 올리고, 정정은 같은 답을 쓴 두 학생에게 함께 적용된다.
  ok(await r.teacher('/api/words/scan',{assignmentId:id,studentId:r.b.id,photo:PHOTO}));denied(await r.two('/api/task/open',{assignmentId:'x'}));
  const fixed=ok(await send(r.teacher,{type:'words.mark',assignmentId:id,studentId:r.a.id,n:2,correct:false}));
  assert.deepEqual(fixed.state.records.map(x=>[x.result.correct,x.missed.join(),x.result.review]),[[1,'2,3,4',0],[1,'2,3,4',0]]);
  denied(await send(r.one,{type:'words.mark',assignmentId:id,studentId:r.a.id,n:2,correct:true}));
  // 결과 목록은 번호만 싣고, 학생은 자기 사진만 본다.
  assert.equal(JSON.stringify((await stateOf(r.one)).records).includes('적당한'),false);
  ok(await r.teacher('/api/workbook/photo',{assignmentId:id,studentId:r.a.id,page:1}));
  ok(await send(r.teacher,{type:'words.retest',assignmentId:id,due:DUE}));denied(await send(r.teacher,{type:'words.retest',assignmentId:id,due:DUE}));
  const s=await stateOf(r.teacher),kids=s.assignments.filter(a=>a.workbook.parentId===id);assert.equal(kids.length,2);assert.deepEqual(kids[0].workbook.words.map(x=>x.w),['abundant','accurate','adapt']);
  assert.deepEqual(missedBook(s,r.a.id).map(x=>x.w).sort(),['abundant','accurate','adapt']);
  // 삭제하면 재시험까지 숨기고 되돌리면 함께 돌아온다.
  const gone=ok(await send(r.teacher,{type:'workbook.delete',assignmentId:id}));assert.deepEqual([gone.state.assignments.length,gone.state.records.length,gone.state.trash.length],[0,0,1]);
  assert.equal(ok(await send(r.teacher,{type:'workbook.restore',assignmentId:id})).state.assignments.length,3);
});
test('a two page word test shows nothing until both pages are in, and survives a judge failure',async t=>{
  const words=Array.from({length:60},(_,i)=>({w:'word'+i,m:'뜻'+i}));let page=1;
  const r=await room(t,body=>JSON.stringify(body.output_config).includes('verdict')?{status:500}:{page,cells:page===1?[{cell:'1',text:'뜻0',sure:true},{cell:'2',text:'다른 말',sure:true}]:[{cell:'60',text:'뜻59',sure:true}]});
  const id=ok(await send(r.teacher,{type:'words.assign',title:'두 쪽',targetType:'class',targetId:'A반',due:DUE,words})).result.id;
  const half=ok(await r.one('/api/words/scan',{assignmentId:id,photo:PHOTO}));assert.deepEqual([half.task.read,half.task.items,half.task.result],[[1],null,null]);
  assert.equal(JSON.stringify(half.state).includes('다른 말'),false);assert.equal(half.state.records[0].missed,undefined);
  page=2;const full=ok(await r.one('/api/words/scan',{assignmentId:id,photo:PHOTO}));assert.deepEqual(full.task.result,{correct:2,total:60,review:1});
});
test('word lists, imports, bulk confirm and lesson removal belong to the teacher',async t=>{
  const r=await room(t,()=>({words:[{w:'a',m:'가'},{w:'b',m:''}]}));
  const {id}=ok(await r.teacher('/api/words/save',{title:'장',words:[{w:'a',m:'가'}]}));assert.equal(ok(await r.teacher('/api/words/lists',{})).lists[0].total,1);
  assert.deepEqual(ok(await r.teacher('/api/words/list',{id})).words,[{w:'a',m:'가'}]);denied(await r.one('/api/words/lists',{}));denied(await r.one('/api/words/list',{id}));
  assert.deepEqual(ok(await r.teacher('/api/words/import',{pdf:'JVBERi0xLjcK'})).words,[{w:'a',m:'가'}]);assert.equal(r.seen[0].messages[0].content[0].type,'document');
  ok(await r.teacher('/api/words/remove',{id}));assert.equal((await r.teacher('/api/words/list',{id})).status,404);
  const s1=await slot(r.teacher,'15:00','15:30',2);for(const c of [r.one,r.two])ok(await send(c,{type:'booking.create',slotId:s1}));
  denied(await send(r.one,{type:'booking.confirmAll'}));assert.ok(ok(await send(r.teacher,{type:'booking.confirmAll'})).state.bookings.every(b=>b.status==='confirmed'));
  const lesson=ok(await send(r.teacher,{type:'lesson.save',targetType:'class',targetId:'A반',title:'수업',date:'2029-12-21',start:'10:00',end:'11:00',place:'대치',weekly:false,until:''})).result.id;
  denied(await send(r.one,{type:'lesson.remove',id:lesson}));assert.equal(ok(await send(r.teacher,{type:'lesson.remove',id:lesson})).state.lessons.length,0);
});
