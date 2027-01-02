import test from 'node:test';
import assert from 'node:assert/strict';
import {applyAction, emptyState, kstDateTime, nextLesson, occurrences, projectState, report} from '../lib/domain.mjs';

const now = '2026-12-02T10:00';
function classroom() {
  const state = emptyState();
  const teacher = {role:'teacher'};
  function doAs(actor,type,fields,when=now) {
    return applyAction(state,actor,{type,...fields},when);
  }
  const teach = (type,fields,when) => doAs(teacher,type,fields,when);
  const register = (name,phone,group='고2 심화') => teach('student.save',{name,phone,school:'서울고',grade:'고2',className:group});
  const h = register('지후','010-0000-1234'), k = register('지아','010-0000-5678');
  const student = (s,type,fields,when) => doAs({role:'student',studentId:s.id},type,fields,when);
  const own = s => projectState(state,{role:'student',studentId:s.id});
  const lesson = data => teach('lesson.save',{title:'영어',targetType:'class',targetId:'고2 심화',date:'2026-12-08',start:'16:00',end:'18:00',place:'201호',weekly:true,...data});
  const slot = (date,data={}) => teach('slot.save',{date,start:'12:00',end:'13:00',place:'201호',capacity:1,changeUntil:date+'T11:00',...data});
  const assignment = (title,data={}) => teach('assignment.save',{title,targetType:'class',targetId:'고2 심화',kind:'online',due:'2026-12-01T23:59',maxScore:100,...data});
  return {state,teach,student,own,register,h,k,lesson,slot,assignment};
}
test('repeat moves one occurrence in and out of a week, then cancels individually',() => {
  const c = classroom();
  const l = c.lesson({});
  c.teach('lesson.change',{lessonId:l.id,originalDate:'2026-12-15',date:'2026-12-16',start:'17:00',end:'19:00',place:'302호'});
  c.teach('lesson.change',{lessonId:l.id,originalDate:'2026-12-22',cancelled:true});
  const events = occurrences(c.state,'2026-12-01','2026-12-31',c.h.id);
  assert.deepEqual(events.map(e=>[e.date,e.cancelled]),[['2026-12-08',false],['2026-12-16',false],['2026-12-22',true],['2026-12-29',false]]);
  assert.equal(events[1].place,'302호');
  assert.equal(occurrences(c.state,'2026-12-15','2026-12-15').length,0);
  assert.equal(nextLesson(c.state,c.h.id,'2026-12-16T18:00').date,'2026-12-29');
  assert.equal(nextLesson(c.state,c.h.id,'2028-01-01T12:00').date,'2028-01-04');
  assert.throws(()=>c.teach('lesson.change',{lessonId:l.id,originalDate:'2026-12-17',cancelled:true}),/없습니다/);
});
test('a class can meet on several weekdays, saved all together or not at all',() => {
  const c=classroom();
  // 2026-12-09 is a Wednesday: Tuesday starts the following week, Friday the same week.
  const first=c.lesson({date:'2026-12-09',weekdays:[1,4,4]});
  assert.equal(first.date,'2026-12-11');
  assert.deepEqual(occurrences(c.state,'2026-12-01','2026-12-22',c.h.id).map(e=>e.date),['2026-12-11','2026-12-15','2026-12-18','2026-12-22']);
  assert.ok(c.state.lessons.every(l=>l.weekly&&!('weekdays' in l)));
  const friday=c.state.lessons.find(l=>l.date==='2026-12-11');
  c.teach('lesson.change',{lessonId:friday.id,originalDate:'2026-12-18',cancelled:true});
  assert.deepEqual(occurrences(c.state,'2026-12-15','2026-12-18').map(e=>e.cancelled),[false,true]);
  assert.throws(()=>c.lesson({date:'2026-12-09',weekdays:[0,4]}),/금요일 수업이 .*겹칩니다/);
  assert.throws(()=>c.lesson({date:'2026-12-09',start:'09:00',end:'10:00',weekdays:[2,1],until:'2026-12-12'}),/화요일 수업이 없습니다/);
  for (const weekdays of [[],[7],['1'],'1']) assert.throws(()=>c.lesson({weekdays}),/요일을 확인/);
  assert.throws(()=>c.lesson({weekdays:[1],weekly:false}),/매주 반복/);
  assert.equal(c.state.lessons.length,2);
  c.lesson({date:'2026-12-07',start:'09:00',end:'10:00',weekdays:[0]});
  assert.equal(c.state.lessons.length,3);
});
test('all time overlaps include distant future, override replacement, closed weekly ranges and same-series moves',() => {
  const c = classroom();
  const l = c.lesson({});
  assert.throws(()=>c.lesson({date:'2028-01-04',weekly:false,place:'803호'}),/겹칩니다/);
  assert.throws(()=>c.slot('2028-01-04',{start:'16:30',end:'17:00'}),/겹칩니다/);
  assert.throws(()=>c.teach('lesson.change',{lessonId:l.id,originalDate:'2026-12-15',date:'2026-12-22'}),/겹칩니다/);
  c.teach('lesson.change',{lessonId:l.id,originalDate:'2026-12-15',date:'2026-12-16'});
  c.slot('2026-12-15',{start:'16:30',end:'17:30'});
  assert.throws(()=>c.slot('2026-12-16',{start:'16:30',end:'17:30'}),/겹칩니다/);
  c.lesson({date:'2026-12-08',start:'18:00',end:'19:00',until:'2026-12-22'});
  c.lesson({date:'2026-12-29',start:'18:00',end:'19:00'});
  assert.equal(c.state.lessons.length,3);
});
test('move to another month suppresses original even on single-day or one-off views',() => {
  const c=classroom();
  const l=c.lesson({weekly:false,date:'2027-01-01'});
  c.teach('lesson.change',{lessonId:l.id,originalDate:'2027-01-01',date:'2026-12-01'});
  assert.equal(occurrences(c.state,'2026-12-01','2026-12-01')[0].originalDate,'2027-01-01');
  assert.equal(occurrences(c.state,'2027-01-01','2027-01-01').length,0);
  assert.equal(nextLesson(c.state,c.h.id,'2026-12-02'),null);
});
test('class homework assigned before first login survives transfers; no other identities leak',() => {
  const c = classroom();
  c.assignment('old group');
  const s = c.register('새 학생','+82 10-5833-9000');
  assert.equal(s.phone,'01058339000');
  assert.equal(c.own(s).assignments.length,1);
  c.teach('student.save',{id:s.id,className:'새 반'});
  assert.equal(c.own(s).assignments.length,1);
  const secret = c.assignment('individual',{targetType:'student',targetId:c.k.id});
  const model = c.own(s);
  assert.equal(model.students.length,1);
  assert.ok(!JSON.stringify(model).includes(c.k.id));
  assert.throws(()=>c.student(s,'record.submit',{assignmentId:secret.id,text:'a'}),/찾을 수 없/);
  assert.throws(()=>c.student(s,'record.save',{studentId:c.k.id,assignmentId:secret.id,score:0}),/선생님만/);
  assert.throws(()=>c.teach('student.save',{id:c.k.id,phone:s.phone}),/이미 등록/);
});
test('report distinguishes raw zero, missing, unpublished and future work; exams only in score average',() => {
  const c=classroom();
  const zero=c.assignment('0점',{kind:'paper',maxScore:20});
  const exam=c.assignment('시험',{kind:'exam',maxScore:40});
  const none=c.assignment('기록 없음'), draft=c.assignment('채점 중'), future=c.assignment('예정',{due:'2026-12-31T10:00'});
  const grade=(item,score,completed,published)=>c.teach('record.save',{studentId:c.h.id,assignmentId:item.id,score,completed,published});
  grade(zero,0,false,true);
  grade(exam,32,true,true);
  grade(draft,90,true,false);
  const r=report(c.state,c.h.id,'2026-12',now);
  assert.deepEqual([r.average,r.completionRate,r.completedCount,r.dueCount],[40,33.3,1,3]);
  assert.ok(r.items.find(i=>i.assignment.id===none.id).record===null);
  assert.equal(r.items.find(i=>i.assignment.id===future.id).duePassed,false);
  assert.equal(c.own(c.h).records.find(i=>i.assignmentId===draft.id).score,null);
  c.student(c.h,'record.submit',{assignmentId:none.id,text:'나의 답'});
  grade(zero,10,true,true);
  const studentReport=report(c.own(c.h),c.h.id,'2026-12',now);
  assert.deepEqual([studentReport.average,studentReport.completionRate],[65,100]);
  assert.equal(report(c.state,c.k.id,'2026-11',now).average,null);
  assert.equal(kstDateTime('2026-11-30T15:00:00Z'),'2026-12-01T00:00');
});
test('atomic capacity, move failure, booking scope, confirmation and cutoff',() => {
  const c=classroom();
  const a=c.slot('2026-12-05'), b=c.slot('2026-12-06'), d=c.slot('2026-12-07');
  const mine=c.student(c.h,'booking.create',{slotId:a.id,studentId:c.k.id});
  assert.equal(mine.studentId,c.h.id);
  c.student(c.k,'booking.create',{slotId:b.id});
  assert.throws(()=>c.student(c.k,'booking.create',{slotId:a.id}),/마감/);
  assert.throws(()=>c.student(c.h,'booking.move',{bookingId:mine.id,slotId:b.id}),/마감/);
  assert.equal(c.own(c.h).bookings[0].slotId,a.id);
  assert.equal(c.own(c.h).slots.find(s=>s.id===a.id).remaining,0);
  assert.throws(()=>c.student(c.k,'booking.cancel',{bookingId:mine.id}),/찾을 수 없/);
  c.teach('booking.confirm',{bookingId:mine.id});
  c.student(c.h,'booking.move',{bookingId:mine.id,slotId:d.id});
  assert.equal(c.own(c.h).bookings[0].status,'pending');
  assert.equal(c.own(c.h).slots.find(s=>s.id===a.id).remaining,1);
  assert.throws(()=>c.student(c.h,'booking.cancel',{bookingId:mine.id},d.changeUntil),/기한/);
  c.teach('booking.cancel',{bookingId:mine.id},d.changeUntil);
  assert.equal(c.own(c.h).slots.find(s=>s.id===d.id).remaining,1);
});
test('clinic comment and follow-up are saved together, personal to attendee',() => {
  const c=classroom(), a=c.slot('2026-12-05');
  const b=c.student(c.h,'booking.create',{slotId:a.id});
  const feedback={bookingId:b.id,comment:'근거 문장을 잘 찾았어요.',followupTitle:'오답 다시 풀기',followupDue:'2026-12-07T21:00'};
  assert.throws(()=>c.teach('booking.feedback',feedback),/종료 후/);
  c.teach('booking.feedback',feedback,'2026-12-05T14:01');
  assert.equal(c.own(c.h).assignments[0].id,c.own(c.h).bookings[0].followupAssignmentId);
  assert.equal(c.own(c.h).bookings[0].comment,feedback.comment);
  assert.equal(c.own(c.k).assignments.length,0);
});
test('transfers retain existing homework and exclude overdue work in the new class',()=>{
  const c=classroom(), mine=c.assignment('예전 반');
  const expired=c.assignment('새 반 · 마감',{targetId:'전반할 반'});
  const upcoming=c.assignment('새 반 · 예정',{targetId:'전반할 반',due:'2026-12-04T18:00'});
  const privateTask=c.assignment('개인 정보',{targetType:'student',targetId:c.h.id});
  c.teach('record.save',{studentId:c.h.id,assignmentId:privateTask.id,score:0,published:true,completed:true});
  assert.throws(()=>c.teach('assignment.save',{id:privateTask.id,targetId:c.k.id}),/새 과제/);
  c.teach('student.save',{id:c.h.id,className:'전반할 반'});
  c.teach('student.save',{id:c.h.id,name:'변경된 이름'});
  c.teach('assignment.save',{id:expired.id,title:'이름을 고친 마감 과제'});
  assert.deepEqual(new Set(c.own(c.h).assignments.map(a=>a.id)),new Set([mine.id,upcoming.id,privateTask.id]));
});

test('monthly report extras summarise trend, kinds, lessons and clinic without changing report()',async () => {
  const {createDemoState,DEMO_STUDENT_ID} = await import('../lib/demo.mjs');
  const {monthly} = await import('../lib/domain.mjs');
  const now = '2026-12-02T02:00:00Z';
  const state = projectState(createDemoState(new Date(now)),{role:'student',studentId:DEMO_STUDENT_ID});
  const m = monthly(state,DEMO_STUDENT_ID,'2026-12',now);
  assert.equal(m.summary,'마감된 과제 3개 중 2개를 끝냈고, 평균은 지난달보다 6점 올랐어요.');
  assert.deepEqual(m.trend.map(p => p.month),['2026-09','2026-10','2026-11','2026-12']);
  assert.equal(m.previousAverage,84);
  assert.deepEqual([m.kinds.paper.due,m.kinds.paper.completed],[2,1]);
  assert.equal(m.lessons.total,m.lessons.dates.length);
  assert.equal(m.clinic.comment.date < '2026-12-01',true);
  const empty = monthly(emptyState(),'absent','2026-12',now);
  assert.equal(empty.summary,'아직 마감된 과제는 없고, 공개된 점수는 아직 없어요.');
});
