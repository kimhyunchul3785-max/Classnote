import test from 'node:test';
import assert from 'node:assert/strict';
import {makeClient,ok,denied,send,fixture,learnerRecord} from './http-fixture.mjs';

const invites=async(teacher,body={})=>ok(await teacher('/api/auth/invites',body)).invites;
const join=(client,body)=>client('/api/auth/join',body);

test('an invite link or phone+code connects a new device at once, without teacher approval',async t=>{
  const {env,teacher}=await fixture(t);
  const p=await learnerRecord(teacher,'초대 학생','01000009101','기본반'), other=await learnerRecord(teacher,'다른 학생','01000009102','기본반');
  const list=await invites(teacher), own=list.find(v=>v.studentId===p.id);
  assert.match(own.code,/^\d{6}$/);assert.match(own.token,/^[0-9a-f]{32}$/);
  assert.deepEqual(await invites(teacher),list,'opening the list again keeps codes already handed out');

  const web=makeClient(env);
  assert.deepEqual(ok(await join(web,{token:own.token,check:true})),{status:'invited',name:'초대 학생',code:own.code});
  denied(await web('/api/state'));
  const reply=await join(web,{token:own.token});
  assert.equal(ok(reply).status,'ready');
  assert.ok(reply.setCookies.every(c=>/HttpOnly/i.test(c)&&/Secure/i.test(c)));
  assert.deepEqual(ok(await web('/api/state')).state.students.map(s=>s.id),[p.id]);
  ok(await join(web,{token:own.token}));
  ok(await web('/api/auth/logout',{}));
  assert.equal(ok(await web('/api/auth/student',{phone:p.phone})).ok,true);

  const app=makeClient(env);
  assert.equal(ok(await app('/api/auth/enroll',{phone:p.phone})).phone,p.phone);
  denied(await join(app,{phone:other.phone,code:own.code}));
  assert.equal(ok(await join(app,{phone:'010-0000-9101',code:own.code})).status,'ready');
  assert.equal(ok(await app('/api/state')).actor.studentId,p.id);
  assert.equal(ok(await teacher('/api/auth/enroll-list',{})).requests.length,0,'the waiting request is closed');
  assert.equal((await env.DB.prepare('SELECT uses FROM class_invites WHERE student_id=?').bind(p.id).first()).uses,2,'a device that is already connected is not counted twice');
  assert.equal((await invites(teacher)).find(v=>v.studentId===p.id).devices,2);

  assert.equal((await makeClient(env)('/api/auth/invites',{})).status,401);
  assert.equal((await app('/api/auth/invites',{studentId:p.id})).status,403);
});

test('guessing stops after ten wrong codes, even in parallel; a new code works again',async t=>{
  const {env,teacher}=await fixture(t);
  const p=await learnerRecord(teacher,'코드 학생','01000009111','기본반');
  const [v]=await invites(teacher,{studentId:p.id}), wrong=v.code==='123456'?'654321':'123456';
  const unknown=await join(makeClient(env),{phone:'01000009119',code:wrong});
  const replies=await Promise.all(Array.from({length:10},()=>join(makeClient(env),{phone:p.phone,code:wrong})));
  assert.ok(replies.every(r=>r.status===401&&r.body.error===unknown.body.error),'an unknown number looks the same as a wrong code');
  assert.equal((await join(makeClient(env),{phone:p.phone,code:v.code})).status,401);
  const [next]=await invites(teacher,{studentId:p.id});
  assert.notEqual(next.token,v.token);
  denied(await join(makeClient(env),{token:v.token}));
  ok(await join(makeClient(env),{phone:p.phone,code:next.code}));
});

test('invites end with their expiry, three devices, renewal or a changed phone number',async t=>{
  const {env,teacher}=await fixture(t);
  const p=await learnerRecord(teacher,'만료 학생','01000009121','기본반');
  const [v]=await invites(teacher,{studentId:p.id});
  const results=await Promise.all(Array.from({length:5},()=>join(makeClient(env),{token:v.token})));
  assert.equal(results.filter(r=>r.status===200).length,3);
  assert.ok(results.every(r=>[200,410].includes(r.status)));
  const [second]=await invites(teacher,{studentId:p.id});
  const [third]=await invites(teacher,{studentId:p.id,renew:true});
  assert.equal((await join(makeClient(env),{token:second.token})).status,410);
  await env.DB.prepare('UPDATE class_invites SET expires=0').run();
  assert.equal((await join(makeClient(env),{token:third.token})).status,410);
  const [fourth]=await invites(teacher,{studentId:p.id}), old=makeClient(env);
  ok(await join(old,{token:fourth.token}));
  ok(await send(teacher,{type:'student.save',...p,phone:'01000009122'}));
  denied(await old('/api/state'));
  assert.equal((await join(makeClient(env),{token:fourth.token})).status,410);
  denied(await join(makeClient(env),{phone:'01000009122',code:fourth.code}));
});
