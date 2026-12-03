import test from 'node:test';
import assert from 'node:assert/strict';
import { DEMO_STUDENT_ID, createDemoState } from '../lib/demo.mjs';
import { occurrences, projectState, report } from '../lib/domain.mjs';

const dateIn = (days) => new Date(Date.now() + (days * 24 + 9) * 3600_000).toISOString().slice(0, 10);

import { makeClient,ok,denied,send,studentFields,learnerRecord,fixture,requestEnrollment,enroll } from './http-fixture.mjs';

function taskProps(title,targetId,opts={}) {
  return {type:'assignment.save',title,description:'제출 연습',targetType:'class',targetId,kind:'online',
    due:dateIn(2)+'T18:00',maxScore:10,...opts};
}
function lessonProps(title,targetId,opts={}) {
  return {type:'lesson.save',title,targetType:'class',targetId,date:dateIn(8),
    start:'09:00',end:'10:00',place:'제1교실',weekly:false,...opts};
}
function slotProps(days,start,end,capacity=1) {
  return {type:'slot.save',date:dateIn(days),start,end,place:'상담실',capacity,changeUntil:dateIn(days-1)+'T18:00'};
}
function findAssignment(response,title) { return response.state.assignments.find(a=>a.title===title); }

test('students receive pre-enrolled class and personal work, and only their own records', async t => {
  const {env,teacher} = await fixture(t);
  const a = await learnerRecord(teacher,'테스트 가','01000008001','A반');
  const b = await learnerRecord(teacher,'테스트 나','01000008002','B반');
  const common = findAssignment(ok(await send(teacher,taskProps('A반 과제','A반'))),'A반 과제');
  const privateA = findAssignment(ok(await send(teacher,taskProps('가 개인 지문',a.id,{targetType:'student'}))),'가 개인 지문');
  const privateB = findAssignment(ok(await send(teacher,taskProps('나 숨겨진 시험','B반',{kind:'exam'}))),'나 숨겨진 시험');
  ok(await send(teacher,lessonProps('A반 수업','A반')));
  ok(await send(teacher,lessonProps('가 개인 수업',a.id,{targetType:'student',date:dateIn(9)})));
  ok(await send(teacher,lessonProps('나 개인 수업',b.id,{targetType:'student',date:dateIn(10)})));
  const client = await enroll(env,teacher,a);
  const studentState = ok(await client('/api/state')).state;
  assert.deepEqual(studentState.students.map(s=>s.id),[a.id]);
  assert.deepEqual(studentState.assignments.map(x=>x.title).sort(),['A반 과제','가 개인 지문'].sort());
  assert.deepEqual(studentState.lessons.map(x=>x.title).sort(),['A반 수업','가 개인 수업'].sort());
  assert.ok(!JSON.stringify(studentState).includes(b.phone));

  const submitted = ok(await send(client,{type:'record.submit',assignmentId:common.id,text:'1번 답안과 근거 문장'}));
  assert.equal(submitted.state.records.find(r=>r.assignmentId===common.id).completed,true);
  denied(await send(client,{type:'record.submit',assignmentId:privateB.id,text:'다른 학생의 과제'}));
  denied(await send(client,{type:'student.save',id:b.id,role:'teacher',...studentFields('다른 이름',b.phone,'A반')}));
  denied(await send(client,{type:'record.save',assignmentId:privateA.id,studentId:a.id,completed:true,published:true,score:10}));
  ok(await send(teacher,{type:'record.save',assignmentId:common.id,studentId:a.id,completed:true,published:false,score:7}));
  assert.equal(ok(await client('/api/state')).state.records.find(r=>r.assignmentId===common.id).score,null);
  const resubmitted = ok(await send(client,{type:'record.submit',assignmentId:common.id,text:'보완한 문장'}));
  assert.notEqual(resubmitted.result?.score,7);
  ok(await send(teacher,{type:'record.save',assignmentId:common.id,studentId:a.id,completed:true,published:true,score:0}));
  assert.equal(ok(await client('/api/state')).state.records.find(r=>r.assignmentId===common.id).score,0);
  ok(await send(teacher,{type:'record.save',assignmentId:common.id,studentId:a.id,completed:true,published:true,score:8}));
  const refreshed = ok(await client('/api/state')).state;
  const month = common.due.slice(0,7);
  assert.equal(report(refreshed,a.id,month).average,80);
  assert.equal(report(ok(await teacher('/api/state')).state,a.id,month).average,80);
});

test('approved device logs in by number, logout preserves trust, forget and phone correction revoke access', async t=>{
  const {env,teacher}=await fixture(t);
  const a=await learnerRecord(teacher,'인증 가','01000008011','정규반');
  const device=await enroll(env,teacher,a);
  ok(await device('/api/auth/logout',{}));
  denied(await device('/api/state'));
  ok(await device('/api/auth/student',{phone:a.phone}));
  ok(await device('/api/auth/forget',{}));
  denied(await device('/api/auth/student',{phone:a.phone}));
  const student=await enroll(env,teacher,a);
  const other=makeClient(env);
  const req=await requestEnrollment(other,teacher,a);
  ok(await teacher('/api/auth/enroll-approve',{id:req.id,studentId:a.id}));
  const changed='01000008019';
  ok(await send(teacher,{type:'student.save',...a,phone:changed}));
  denied(await student('/api/state'));
  denied(await student('/api/auth/student',{phone:changed}));
  assert.notEqual(ok(await other('/api/auth/enroll-status',{})).status,'ready');
  denied(await other('/api/state'));
  const current=await enroll(env,teacher,{...a,phone:changed});
  assert.equal(ok(await current('/api/state')).state.students[0].phone,changed);
});

test('concurrent reservations use a single last seat and failed transfer retains original booking', async t => {
  const {env,teacher} = await fixture(t);
  const a = await learnerRecord(teacher,'예약 가','01000008021','C반');
  const b = await learnerRecord(teacher,'예약 나','01000008022','C반');
  const [alice,bob] = await Promise.all([enroll(env,teacher,a),enroll(env,teacher,b)]);
  const create1 = ok(await send(teacher,slotProps(6,'15:00','15:30')));
  const dest = create1.state.slots[0];
  const create2 = ok(await send(teacher,slotProps(6,'15:40','16:10')));
  const orig = create2.state.slots.find(s=>s.id!==dest.id);
  const two = await Promise.all([alice,bob].map(user=>send(user,{type:'booking.create',slotId:dest.id})));
  assert.equal(two.filter(r=>r.status>=200 && r.status<300).length,1);
  assert.equal(two.filter(r=>r.status===409).length,1);
  const winner = two[0].status<300 ? alice:bob, loser = winner===alice?bob:alice;
  const loserId = loser===alice?a.id:b.id;
  const old = ok(await send(loser,{type:'booking.create',slotId:orig.id})).state.bookings.find(b=>b.slotId===orig.id);
  denied(await send(loser,{type:'booking.move',bookingId:old.id,slotId:dest.id}));
  let state = ok(await teacher('/api/state')).state;
  assert.equal(state.bookings.find(b=>b.id===old.id).slotId,orig.id);
  assert.equal(state.slots.find(s=>s.id===dest.id).remaining,0);
  const won = state.bookings.find(b=>b.slotId===dest.id);
  denied(await send(loser,{type:'booking.cancel',bookingId:won.id}));
  ok(await send(teacher,{type:'booking.confirm',bookingId:won.id}));
  assert.equal(ok(await winner('/api/state')).state.bookings.find(b=>b.id===won.id).status,'confirmed');
  ok(await send(winner,{type:'booking.cancel',bookingId:won.id}));
  ok(await send(loser,{type:'booking.move',bookingId:old.id,slotId:dest.id}));
  state = ok(await teacher('/api/state')).state;
  assert.equal(state.bookings.find(b=>b.studentId===loserId && b.id===old.id).slotId,dest.id);
  assert.equal(state.slots.find(s=>s.id===orig.id).remaining,1);
  assert.equal(ok(await loser('/api/state')).state.bookings.find(b=>b.id===old.id).slotId,dest.id);
});

test('changing and cancelling single weekly occurrences stays consistent across teacher/student projections',async t=>{
  const {env,teacher} = await fixture(t);
  const a = await learnerRecord(teacher,'반복 가','01000008031','D반');
  const client = await enroll(env,teacher,a);
  const lesson = ok(await send(teacher,lessonProps('매주 독해','D반',{date:dateIn(1),weekly:true}))).state.lessons[0];
  ok(await send(teacher,{type:'lesson.change',lessonId:lesson.id,originalDate:dateIn(8),cancelled:false,
    date:dateIn(9),start:'11:30',end:'12:00',place:'개별실'}));
  ok(await send(teacher,{type:'lesson.change',lessonId:lesson.id,originalDate:dateIn(15),cancelled:true}));
  denied(await send(teacher,slotProps(9,'11:45','12:15')));
  ok(await send(teacher,slotProps(8,'09:15','09:45')));
  for (const who of [teacher,client]) {
    const state = ok(await who('/api/state')).state;
    const items = occurrences(state,dateIn(1),dateIn(22),a.id);
    const visible = items.filter(i=>!i.cancelled);
    assert.deepEqual(visible.map(i=>i.date),[dateIn(1),dateIn(9),dateIn(22)]);
    assert.equal(visible[1].place,'개별실');
  }
});

test('cross-origin writes are refused and an anonymous visitor cannot manufacture a teacher session',async t=>{
  const {env,teacher} = await fixture(t);
  const anonymous = makeClient(env);
  denied(await anonymous('/api/auth/teacher',{key:'not-the-key'}));
  denied(await anonymous('/api/auth/student',{phone:'01000009999',role:'teacher'}));
  denied(await anonymous('/api/state'));
  const spoof = {type:'student.save',role:'teacher',...studentFields('스푸핑','01000008111','D반')};
  denied(await send(anonymous,spoof));
  denied(await teacher('/api/action',spoof,{headers:{Origin:'https://outside.test'}}));
  assert.equal(ok(await teacher('/api/state')).state.students.length,0);
});

test('demo is fresh per session and students see only their own grades, notes and classes',()=>{
  const when='2026-12-02T08:00:00Z';
  const demo=createDemoState(when), next=createDemoState(when);
  assert.equal(demo.students.length,12);
  demo.students[0].name='수정된 예시';
  assert.equal(next.students[0].name,'서윤아');
  const view=projectState(demo,{role:'student',studentId:DEMO_STUDENT_ID},when);
  assert.deepEqual(view.students.map(s=>s.id),[DEMO_STUDENT_ID]);
  assert.ok(view.records.every(r=>r.studentId===DEMO_STUDENT_ID));
  assert.ok(view.bookings.every(b=>b.studentId===DEMO_STUDENT_ID));
  const dec = report(view,DEMO_STUDENT_ID,'2026-12',when);
  assert.equal(dec.average,90);
  assert.equal(dec.dueCount,3);
  assert.equal(dec.completedCount,2);
  const today=occurrences(view,'2026-12-02','2026-12-02',DEMO_STUDENT_ID).filter(i=>!i.cancelled);
  assert.equal(today[0].title,'수능 독해 실전 연습');
});

test('student cannot move past deadline, teacher can adjust, and completed clinics can generate a private follow-up',async t=>{
  const {env,teacher}=await fixture(t);
  const a=await learnerRecord(teacher,'클리닉 가','01000008061','클리닉반');
  const b=await learnerRecord(teacher,'클리닉 나','01000008062','클리닉반');
  const ca=await enroll(env,teacher,a), cb=await enroll(env,teacher,b);
  const initially = ok(await send(teacher,slotProps(5,'16:00','16:30'))).state.slots[0];
  const lastSlot = ok(await send(teacher,slotProps(7,'16:00','16:30'))).state.slots.find(s=>s.id!==initially.id);
  const booking=ok(await send(ca,{type:'booking.create',slotId:initially.id})).state.bookings[0];
  ok(await send(teacher,{type:'booking.confirm',bookingId:booking.id}));
  ok(await send(teacher,{type:'slot.save',id:initially.id, changeUntil:dateIn(-2)+'T18:00'}));
  denied(await send(ca,{type:'booking.cancel',bookingId:booking.id}));
  denied(await send(ca,{type:'booking.move',bookingId:booking.id,slotId:lastSlot.id}));
  assert.equal(ok(await ca('/api/state')).state.bookings[0].slotId,initially.id);
  ok(await send(teacher,{type:'booking.move',bookingId:booking.id,slotId:lastSlot.id}));
  assert.equal(ok(await ca('/api/state')).state.bookings[0].slotId,lastSlot.id);
  ok(await send(teacher,{type:'slot.save',id:lastSlot.id,date:dateIn(-1),changeUntil:dateIn(-2)+'T18:00'}));
  denied(await send(ca,{type:'booking.feedback',bookingId:booking.id,comment:'학생 입력'}));
  ok(await send(teacher,{type:'booking.feedback',bookingId:booking.id,comment:'근거를 잘 찾았어요.',followupTitle:'후속 어법',followupDue:dateIn(8)+'T18:00'}));
  const av=ok(await ca('/api/state')).state, bv=ok(await cb('/api/state')).state;
  assert.equal(av.bookings[0].comment,'근거를 잘 찾았어요.');
  assert.equal(av.assignments.find(i=>i.id===av.bookings[0].followupAssignmentId).title,'후속 어법');
  assert.equal(bv.bookings.length,0);
  assert.equal(bv.assignments.length,0);
});
