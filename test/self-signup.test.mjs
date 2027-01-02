import test from 'node:test';
import assert from 'node:assert/strict';
import { makeClient, ok, denied, fixture, learnerRecord, requestEnrollment } from './http-fixture.mjs';

const begin = (client,phone,name='가입 학생') => client('/api/auth/enroll',{phone,name});
const status = client => client('/api/auth/enroll-status',{});
const queue = async teacher => ok(await teacher('/api/auth/enroll-list',{})).requests;
const approve = (teacher,r,student) => teacher('/api/auth/enroll-approve',{id:r.id,studentId:student.id});
const check = (client,code) => client('/api/auth/enroll-verify',{code});
const signedIn = client => client('/api/state');

test('student signs up before roster entry; two phones that claim the same number are independently approved or denied',async t=>{
  const {env,teacher}=await fixture(t);
  const phone='01000008101', a=makeClient(env), b=makeClient(env);
  assert.equal((await a('/api/auth/student',{phone})).body.reason,'ENROLL_REQUIRED');
  const first=ok(await begin(a,phone));
  const second=ok(await begin(b,phone));
  assert.equal(first.method,'teacher');
  assert.equal(second.status,'pending');
  assert.equal(ok(await begin(a,phone)).phrase,first.phrase);
  const requests=await queue(teacher);
  assert.equal(requests.length,2);
  assert.ok(requests.every(r=>r.studentId===null));
  assert.equal((await a('/api/auth/enroll-list',{})).status,401);
  denied(await signedIn(a)); denied(await signedIn(b));
  const roster=await learnerRecord(teacher,'등록 학생',phone,'실전반');
  const other=await learnerRecord(teacher,'다른 학생','01000008102','실전반');
  const anchored=await queue(teacher);
  assert.equal(anchored.length,2);
  assert.ok(anchored.every(r=>r.studentId===roster.id));
  const own=anchored.find(r=>r.phrase===first.phrase);
  const unsanctioned=anchored.find(r=>r.id!==own.id);
  denied(await approve(teacher,own,other));
  ok(await approve(teacher,own,roster));
  ok(await teacher('/api/auth/enroll-deny',{id:unsanctioned.id}));
  const completed=await status(a);
  assert.equal(ok(completed).status,'ready');
  assert.ok(completed.setCookies.every(c=>/HttpOnly/i.test(c) && /Secure/i.test(c)));
  assert.ok(completed.setCookies.some(c=>/Max-Age=2592000(;|$)/i.test(c)),'student stays signed in for 30 days');
  assert.equal(ok(await status(b)).status,'denied');
  denied(await signedIn(b));
  assert.deepEqual(ok(await signedIn(a)).state.students.map(s=>s.id),[roster.id]);
  assert.equal((await a('/api/auth/enroll-list',{})).status,403);
  assert.equal(ok(await status(a)).status,'none');
  assert.equal((await queue(teacher)).length,0);
});

test('unlinked account remains on its own signed-up browser after verification expires, with no access to student records',async t=>{
  const {env,teacher}=await fixture(t);
  const phone='01000008111', a=makeClient(env), stranger=makeClient(env);
  const reply=await begin(a,phone);
  assert.equal(ok(reply).status,'pending');
  assert.ok(a.cookies.has('__Host-cn_signup') && a.cookies.has('__Host-cn_enroll'));
  const request=(await queue(teacher))[0];
  await env.DB.prepare('UPDATE device_enrollments SET expires=0 WHERE id=?').bind(request.id).run();
  assert.deepEqual(ok(await status(a)),{status:'unlinked',phone});
  a.cookies.delete('__Host-cn_enroll');
  assert.deepEqual(ok(await status(a)),{status:'unlinked',phone});
  assert.deepEqual(ok(await a('/api/auth/student',{phone})),{status:'unlinked',phone});
  denied(await signedIn(a));
  assert.equal(ok(await status(stranger)).status,'none');
  denied(await stranger('/api/auth/student',{phone}));
  denied(await a('/api/auth/student',{phone:'01000008112'}));
  const sid=a.cookies.get('__Host-cn_signup');
  ok(await a('/api/auth/forget',{}));
  assert.equal(ok(await status(a)).status,'none');
  assert.equal(a.cookies.has('__Host-cn_signup'),false);
  const forgotten=await env.DB.prepare('SELECT revoked FROM class_signup_clients WHERE phone=?').bind(phone).first();
  assert.equal(forgotten.revoked,1);
  stranger.cookies.set('__Host-cn_signup',sid);
  assert.equal(ok(await status(stranger)).status,'none');
});

test('one approved device proof can create only one trusted session under simultaneous status requests',async t=>{
  const {env,teacher}=await fixture(t);
  const p=await learnerRecord(teacher,'승인 학생','01000008121','기본반');
  const device=makeClient(env);
  const request=await requestEnrollment(device,teacher,p);
  const duplicate=makeClient(env);
  for(const [name,value] of device.cookies) duplicate.cookies.set(name,value);
  ok(await approve(teacher,request,p));
  const concurrent=await Promise.all([status(device),status(duplicate)]);
  assert.deepEqual(concurrent.map(r=>ok(r).status).sort(),['none','ready']);
  const devices=await env.DB.prepare('SELECT count(*) AS n FROM trusted_devices WHERE student_id=?').bind(p.id).first();
  assert.equal(devices.n,1);
  assert.equal((await Promise.all([signedIn(device),signedIn(duplicate)])).filter(r=>r.status===200).length,1);
});

function mockSms(t,env,phone,{mismatch=false}={}) {
  const verificationId='VE'+'3'.repeat(32), service='VA'+'2'.repeat(32);
  Object.assign(env,{TWILIO_ACCOUNT_SID:'AC'+'1'.repeat(32),TWILIO_AUTH_TOKEN:'fixture-provider-key',TWILIO_VERIFY_SERVICE_SID:service});
  const calls=[];
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    const data=Object.fromEntries(new URLSearchParams(options.body));
    assert.ok(String(url).startsWith('https://verify.twilio.com/v2/Services/'+service+'/'));
    calls.push({url:String(url),data});
    if(String(url).endsWith('/Verifications')){
      assert.deepEqual(data,{To:'+82'+phone.slice(1),Channel:'sms'});
      return Response.json({sid:verificationId,status:'pending'});
    }
    assert.equal(data.VerificationSid,verificationId);
    return Response.json({sid:verificationId,status:data.Code==='111111'?'approved':'pending',to:mismatch?'+821000001111':'+82'+phone.slice(1),service_sid:service});
  });
  return calls;
}
test('SMS verification automatically links an existing roster entry; repeated wrong codes have a limit',async t=>{
  const {env,teacher}=await fixture(t);
  const phone='01000008131', p=await learnerRecord(teacher,'문자 인증',phone,'기본반');
  const calls=mockSms(t,env,phone), device=makeClient(env);
  const start=ok(await begin(device,phone));
  assert.equal(start.method,'sms');assert.equal(start.status,'sms');
  denied(await signedIn(device));
  assert.equal((await check(device,'222222')).status,401);
  assert.equal(ok(await check(device,'111111')).status,'ready');
  assert.equal(ok(await signedIn(device)).actor.studentId,p.id);
  assert.equal(calls.length,3);
  const another=makeClient(env);
  assert.equal(ok(await begin(another,phone)).status,'sms');
  let last;
  for(let i=0;i<7;i++) last=await check(another,'222222');
  assert.equal(last.status,429);
  denied(await signedIn(another));
});
test('SMS before roster creation remains restricted until matching registration, then links without a teacher approval action',async t=>{
  const {env,teacher}=await fixture(t);
  const phone='01000008141', device=makeClient(env);
  mockSms(t,env,phone);
  assert.equal(ok(await begin(device,phone)).status,'sms');
  assert.equal(ok(await check(device,'111111')).status,'pending');
  denied(await signedIn(device));
  const before=await queue(teacher);
  assert.equal(before[0].verified,true);
  assert.equal(before[0].studentId,null);
  await learnerRecord(teacher,'번호 다른 사람','01000008142','다른 반');
  assert.equal(ok(await status(device)).status,'pending');
  const p=await learnerRecord(teacher,'문자 가입 학생',phone,'기본반');
  assert.equal(ok(await status(device)).status,'ready');
  assert.deepEqual(ok(await signedIn(device)).state.students.map(s=>s.id),[p.id]);
});
test('SMS provider approval for a different phone cannot link a registered student',async t=>{
  const {env,teacher}=await fixture(t);
  const phone='01000008151';
  await learnerRecord(teacher,'검증 학생',phone,'기본반');
  mockSms(t,env,phone,{mismatch:true});
  const user=makeClient(env);
  assert.equal(ok(await begin(user,phone)).status,'sms');
  denied(await check(user,'111111'));
  denied(await signedIn(user));
});
