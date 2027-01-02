import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeClient,ok,denied,send,fixture,learnerRecord} from './http-fixture.mjs';
import {occurrences} from '../lib/domain.mjs';

const seed=readFileSync(new URL('../drizzle/0007_timetable.sql',import.meta.url),'utf8');
const signup=(client,name,phone,className)=>client('/api/auth/signup',{name,phone,className});

test('the three classes are in the database before the teacher enters anything',async t=>{
  const {env,teacher}=await fixture(t,{timetable:true});
  const {state}=ok(await teacher('/api/state'));
  assert.deepEqual(occurrences(state,'2027-01-04','2027-01-14').map(o=>[o.date,o.start,o.end,o.targetId].join(' ')),[
    '2027-01-05 09:00 12:00 대치/2학년','2027-01-07 09:00 12:00 대치/2학년','2027-01-07 18:30 22:00 최상위기숙/3학년',
    '2027-01-08 08:30 12:00 재학생전문관/1학년','2027-01-12 09:00 12:00 대치/2학년','2027-01-14 09:00 12:00 대치/2학년','2027-01-14 18:30 22:00 최상위기숙/3학년']);
  assert.deepEqual(ok(await makeClient(env)('/api/auth/classes',{})).classes,[
    {name:'대치/2학년',schedule:'화·목 09:00–12:00',starts:'2027-01-05'},
    {name:'최상위기숙/3학년',schedule:'목 18:30–22:00',starts:'2027-01-07'},
    {name:'재학생전문관/1학년',schedule:'금 08:30–12:00',starts:'2027-01-08'}]);
  // 다시 실행해도 늘지 않고, 선생님이 고친 장소도 그대로다.
  const row=state.lessons.find(l=>l.targetId==='최상위기숙/3학년');
  ok(await send(teacher,{type:'lesson.save',...row,place:'본관 3층'}));
  await env.DB.exec(seed);
  const again=ok(await teacher('/api/state')).state;
  assert.equal(again.lessons.length,4);
  assert.equal(again.lessons.find(l=>l.id===row.id).place,'본관 3층');
});

test('a timetable the teacher already entered is not doubled, and can be opened for signup',async t=>{
  const {env,teacher}=await fixture(t);
  const made=ok(await send(teacher,{type:'lesson.save',title:'대치 2학년',targetType:'class',targetId:'대치2',date:'2026-12-29',start:'09:00',end:'12:00',place:'대치',weekly:true,until:'',weekdays:[1,3]}));
  await env.DB.exec(seed);
  const {state}=ok(await teacher('/api/state'));
  assert.deepEqual(state.lessons.map(l=>l.targetId).sort(),['대치2','대치2','재학생전문관/1학년','최상위기숙/3학년'].sort());
  const names=async()=>ok(await makeClient(env)('/api/auth/classes',{})).classes.map(c=>c.name);
  assert.ok(!(await names()).includes('대치2'));
  ok(await send(teacher,{type:'lesson.save',id:made.result.id,signup:true}));
  assert.ok((await names()).includes('대치2'));
});

test('name, phone and class are enough to join and see that class at once',async t=>{
  const {env,teacher}=await fixture(t,{timetable:true});
  const client=makeClient(env);
  ok(await client('/api/auth/enroll',{phone:'01000009201'}));
  assert.equal(ok(await signup(client,'김가입','010-0000-9201','대치/2학년')).status,'ready');
  const {state,actor}=ok(await client('/api/state'));
  assert.deepEqual(state.students.map(s=>[s.id,s.name,s.phone,s.className,s.grade]),[[actor.studentId,'김가입','01000009201','대치/2학년','2학년']]);
  assert.deepEqual(state.lessons.map(l=>l.targetId),['대치/2학년','대치/2학년']);
  assert.equal(ok(await teacher('/api/auth/enroll-list',{})).requests.length,0,'the waiting request is closed');
  ok(await client('/api/auth/logout',{}));
  assert.equal(ok(await client('/api/auth/student',{phone:'01000009201'})).ok,true);

  denied(await signup(makeClient(env),'김반','01000009202','없는 반'));
  denied(await signup(makeClient(env),'','01000009202','대치/2학년'));
  assert.equal(ok(await teacher('/api/state')).state.students.length,1);
});

test('a number on the roster is never connected by signup, also when two devices race',async t=>{
  const {env,teacher}=await fixture(t,{timetable:true});
  await learnerRecord(teacher,'명단 학생','01000009211','대치/2학년');
  const other=makeClient(env), reply=await signup(other,'명단 학생','01000009211','대치/2학년');
  assert.deepEqual([reply.status,reply.body.reason],[409,'ALREADY_REGISTERED']);
  denied(await other('/api/state'));
  const race=await Promise.all([1,2,3].map(n=>signup(makeClient(env),'동시'+n,'01000009212','재학생전문관/1학년')));
  assert.deepEqual(race.map(r=>r.status).sort(),[200,409,409]);
  const many=await Promise.all([1,2,3,4].map(n=>signup(makeClient(env),'여럿'+n,'0100000922'+n,'재학생전문관/1학년')));
  assert.ok(many.every(r=>r.status===200));
});

test('the teacher can remove a mistaken signup, but not a student with work',async t=>{
  const {env,teacher}=await fixture(t,{timetable:true});
  const client=makeClient(env);
  ok(await signup(client,'잘못','01000009231','대치/2학년'));
  const id=ok(await client('/api/state')).actor.studentId;
  denied(await send(client,{type:'student.remove',id}));
  const task=ok(await send(teacher,{type:'assignment.save',title:'숙제',targetType:'class',targetId:'대치/2학년',kind:'online',due:'2027-02-01T20:00',maxScore:10,description:''}));
  ok(await send(teacher,{type:'student.remove',id}));
  denied(await client('/api/state'));
  ok(await signup(client,'다시','01000009231','대치/2학년'));
  ok(await send(client,{type:'record.submit',assignmentId:task.result.id,text:'답'}));
  denied(await send(teacher,{type:'student.remove',id:ok(await client('/api/state')).actor.studentId}));
  const listed=await learnerRecord(teacher,'등록','01000009232','대치/2학년');
  denied(await send(teacher,{type:'student.remove',id:listed.id}));
});
