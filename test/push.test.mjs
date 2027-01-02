import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {generateKeyPairSync,verify} from 'node:crypto';
import {fixture,learnerRecord,enroll,send,denied,ok} from './http-fixture.mjs';

const rsa=generateKeyPairSync('rsa',{modulusLength:2048}),ec=generateKeyPairSync('ec',{namedCurve:'P-256'});
const pem=k=>k.privateKey.export({type:'pkcs8',format:'pem'});
const claims=(jwt,key,options)=>{const [h,c,s]=jwt.split('.');assert.ok(verify('sha256',Buffer.from(h+'.'+c),{key:key.publicKey,...options},Buffer.from(s,'base64url')));return JSON.parse(Buffer.from(c,'base64url'));};
const ANDROID='fcm-token_for:tests-0123456789',IOS='ab'.repeat(32);

/** Google과 Apple을 대신하는 로컬 서버. reply로 응답을 바꾼다. */
async function gateway(t){
  const calls=[],g={calls,reply:()=>[200,{}]};
  const server=createServer(async(req,res)=>{
    let body='';for await(const c of req)body+=c;
    const call={path:req.url,headers:req.headers,body};calls.push(call);
    const [status,data]=req.url==='/token'?[200,{access_token:'access'}]:g.reply(call);
    res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data));
  });
  await new Promise(done=>server.listen(0,'127.0.0.1',done));t.after(()=>server.close());
  g.url='http://127.0.0.1:'+server.address().port;return g;
}
async function room(t,keys=true){
  const g=await gateway(t),{env,teacher}=await fixture(t);
  if(keys)Object.assign(env,{FCM_SERVICE_ACCOUNT:JSON.stringify({project_id:'p1',client_email:'x@p1.test',private_key_id:g.url,private_key:pem(rsa)}),FCM_TOKEN_URL:g.url+'/token',FCM_BASE_URL:g.url,
    // 비밀값 입력칸에 붙여 넣으면 줄바꿈이 사라지기도 한다.
    APNS_KEY:pem(ec).replace(/\n/g,' '),APNS_KEY_ID:'KEY'+g.url.slice(-5),APNS_TEAM_ID:'TEAM123456',APNS_BASE_URL:g.url});
  const kid=await learnerRecord(teacher,'서윤아','01077770001','A반'),client=await enroll(env,teacher,kid);
  const id=ok(await send(teacher,{type:'assignment.save',title:'주간 숙제',kind:'online',targetType:'class',targetId:'A반',due:'2027-12-30T23:59',maxScore:10})).result.id;
  return {g,env,teacher,client,submit:text=>send(client,{type:'record.submit',assignmentId:id,text})};
}
const on=(who,platform,token)=>who('/api/push/on',{platform,token});

test('a submission reaches both phones with only the name and the title',async t=>{
  const {g,teacher,submit}=await room(t);
  ok(await on(teacher,'android',ANDROID));
  assert.deepEqual(ok(await on(teacher,'ios',IOS)),{ready:{android:true,ios:true},devices:{android:1,ios:1}});
  ok(await submit('비밀 답안'));
  const fcm=g.calls.find(c=>c.path.endsWith('messages:send')),apns=g.calls.find(c=>c.path.startsWith('/3/device/'));
  const message=JSON.parse(fcm.body).message;
  assert.equal(fcm.path,'/v1/projects/p1/messages:send');assert.equal(fcm.headers.authorization,'Bearer access');
  assert.equal(message.token,ANDROID);assert.equal(message.notification.body,'서윤아 학생 · 주간 숙제');
  const google=claims(new URLSearchParams(g.calls.find(c=>c.path==='/token').body).get('assertion'),rsa);
  assert.equal(google.scope,'https://www.googleapis.com/auth/firebase.messaging');
  assert.equal(apns.path,'/3/device/'+IOS);assert.equal(apns.headers['apns-topic'],'kr.chaenglish.student');
  assert.equal(claims(apns.headers.authorization.slice(7),ec,{dsaEncoding:'ieee-p1363'}).iss,'TEAM123456');
  assert.equal(JSON.parse(apns.body).aps.alert.body,'서윤아 학생 · 주간 숙제');
  assert.ok(!(fcm.body+apns.body).includes('비밀 답안'));
});
test('a failing push service never blocks the student, and dead phones are forgotten',async t=>{
  const {g,teacher,submit}=await room(t),status=async()=>ok(await teacher('/api/push/status',{})).devices;
  ok(await on(teacher,'android',ANDROID));ok(await on(teacher,'ios',IOS));
  g.reply=()=>[500,{}];ok(await submit('1'));assert.deepEqual(await status(),{android:1,ios:1});
  g.reply=c=>c.path.startsWith('/3/')?[410,{reason:'Unregistered'}]:[404,{error:{status:'NOT_FOUND',details:[{errorCode:'UNREGISTERED'}]}}];
  ok(await submit('2'));assert.deepEqual(await status(),{android:0,ios:0});
});
test('only the teacher manages phones, and signing out stops that phone',async t=>{
  const {g,teacher,client,submit}=await room(t);
  denied(await on(client,'ios',IOS));denied(await client('/api/push/status',{}));
  denied(await on(teacher,'ios','../evil'));denied(await on(teacher,'web',ANDROID));
  denied(await teacher('/api/push/test',{token:IOS}));
  ok(await on(teacher,'ios',IOS));ok(await teacher('/api/push/test',{token:IOS}));
  ok(await teacher('/api/auth/logout',{}));
  const before=g.calls.length;ok(await submit('1'));assert.equal(g.calls.length,before);
});
test('without keys nothing is sent and the test button says so',async t=>{
  const {g,teacher,submit}=await room(t,false);
  assert.deepEqual(ok(await on(teacher,'android',ANDROID)).ready,{android:false,ios:false});
  ok(await submit('1'));assert.equal(g.calls.length,0);
  assert.equal((await teacher('/api/push/test',{token:ANDROID})).status,502);
});
