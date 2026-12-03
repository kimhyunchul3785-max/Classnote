import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { makeClient,ok,denied,learnerRecord,fixture,enroll } from './http-fixture.mjs';
import { signJwt, channelFor, studentChatId, TEACHER_CHAT_ID } from '../server/chat.mjs';

const KEY = 'test-stream-key', SECRET = 'test-stream-secret-not-real';
const decode = part => JSON.parse(Buffer.from(part,'base64url').toString('utf8'));
function verify(token) {
  const [h,p,s] = token.split('.');
  assert.equal(createHmac('sha256',SECRET).update(h+'.'+p).digest('base64url'),s,'HS256 signature');
  assert.deepEqual(decode(h),{alg:'HS256',typ:'JWT'});
  return decode(p);
}
// Records the calls the server makes to Stream instead of reaching the network.
function fakeStream(t,{fail=0}={}) {
  const calls = [], original = globalThis.fetch;
  globalThis.fetch = async (url,init) => {
    const u = new URL(url);
    assert.equal(u.origin,'https://chat.stream-io-api.com');
    assert.equal(u.searchParams.get('api_key'),KEY);
    assert.equal(init.headers['stream-auth-type'],'jwt');
    assert.deepEqual(verify(init.headers.Authorization),{server:true});
    calls.push({method:init.method,path:u.pathname,body:JSON.parse(init.body)});
    if (fail) return new Response(JSON.stringify({message:'bad key'}),{status:fail,headers:{'Content-Type':'application/json'}});
    return new Response('{}',{status:201,headers:{'Content-Type':'application/json'}});
  };
  t.after(() => { globalThis.fetch = original; });
  return calls;
}
async function setup(t) {
  const f = await fixture(t);
  Object.assign(f.env,{STREAM_API_KEY:KEY,STREAM_API_SECRET:SECRET});
  return f;
}

test('JWT matches the HS256 format Stream expects', async () => {
  const token = await signJwt({user_id:'st-a'},SECRET);
  assert.deepEqual(verify(token),{user_id:'st-a'});
});

test('without Stream keys the messenger reports itself as off', async t => {
  const {env,teacher} = await fixture(t);
  assert.deepEqual(ok(await teacher('/api/chat/token',{})),{enabled:false});
  const a = await learnerRecord(teacher,'메신저 꺼짐','01000009100','A반');
  const client = await enroll(env,teacher,a);
  assert.deepEqual(ok(await client('/api/chat/token',{})),{enabled:false});
});

test('students get a token for their own question channel only', async t => {
  const {env,teacher} = await setup(t);
  const a = await learnerRecord(teacher,'질문 가','01000009101','A반');
  const b = await learnerRecord(teacher,'질문 나','01000009102','A반');
  const calls = fakeStream(t);
  const client = await enroll(env,teacher,a);
  const reply = ok(await client('/api/chat/token',{studentId:b.id}));
  assert.equal(reply.userId,studentChatId(a.id));
  assert.equal(reply.channelId,channelFor(a.id));
  assert.equal(reply.apiKey,KEY);
  assert.equal(reply.students,undefined,'students never see the roster');
  const claims = verify(reply.token);
  assert.equal(claims.user_id,studentChatId(a.id));
  assert.ok(claims.exp > claims.iat && claims.exp - claims.iat <= 4*3600);
  const channel = calls.find(c => c.path.startsWith('/channels/'));
  assert.equal(channel.path,'/channels/messaging/'+channelFor(a.id)+'/query');
  assert.deepEqual(channel.body.data.members.sort(),[TEACHER_CHAT_ID,studentChatId(a.id)].sort());
  assert.ok(!JSON.stringify(calls).includes(b.id),'the other student is never touched');
  assert.ok(!JSON.stringify(reply).includes(SECRET));
});

test('teacher token lists the roster and can open a student channel', async t => {
  const {teacher} = await setup(t);
  const a = await learnerRecord(teacher,'질문 다','01000009103','B반');
  const calls = fakeStream(t);
  const base = ok(await teacher('/api/chat/token',{}));
  assert.equal(verify(base.token).user_id,TEACHER_CHAT_ID);
  assert.equal(base.students[channelFor(a.id)].name,'질문 다');
  assert.equal(base.channelId,undefined);
  const opened = ok(await teacher('/api/chat/token',{studentId:a.id}));
  assert.equal(opened.channelId,channelFor(a.id));
  assert.ok(calls.some(c => c.path === '/channels/messaging/'+channelFor(a.id)+'/query'));
  denied(await teacher('/api/chat/token',{studentId:'no-such-student'}));
});

test('signed-out requests and Stream key errors are refused', async t => {
  const {env,teacher} = await setup(t);
  assert.equal((await makeClient(env)('/api/chat/token',{})).status,401);
  fakeStream(t,{fail:401});
  const reply = await teacher('/api/chat/token',{});
  assert.equal(reply.status,502);
  assert.match(reply.body.error,/Stream 키/);
});

test('students can ask for their unread reply count without opening the messenger', async t => {
  const {env,teacher} = await setup(t);
  const a = await learnerRecord(teacher,'안읽음 가','01000009104','A반');
  const client = await enroll(env,teacher,a);
  const original = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (url,init) => {
    const body = JSON.parse(init.body); seen.push(body);
    return new Response(JSON.stringify({channels:[{read:[{user:{id:TEACHER_CHAT_ID},unread_messages:0},{user:{id:studentChatId(a.id)},unread_messages:2}]}]}),{status:201,headers:{'Content-Type':'application/json'}});
  };
  t.after(() => { globalThis.fetch = original; });
  assert.deepEqual(ok(await client('/api/chat/unread',{})),{enabled:true,mode:'stream',unread:2});
  assert.equal(seen[0].filter_conditions.cid,'messaging:'+channelFor(a.id));
  assert.equal(seen[0].user_id,studentChatId(a.id));
  denied(await teacher('/api/chat/unread',{}));
});

test('built-in questions: a student and the teacher exchange messages in a private thread', async t => {
  const {env,teacher} = await fixture(t);
  const a = await learnerRecord(teacher,'내장 가','01000009201','A반');
  const b = await learnerRecord(teacher,'내장 나','01000009202','A반');
  const ca = await enroll(env,teacher,a), cb = await enroll(env,teacher,b);
  assert.equal(ok(await ca('/api/chat/messages',{})).messages.length,0);
  ok(await ca('/api/chat/send',{text:'  what 절 질문이요  ',studentId:b.id}));
  denied(await ca('/api/chat/send',{text:'   '}));
  denied(await ca('/api/chat/send',{text:'가'.repeat(2001)}));
  denied(await cb('/api/chat/inbox',{}));
  assert.equal(ok(await cb('/api/chat/messages',{studentId:a.id})).messages.length,0,'B never sees A');
  let inbox = ok(await teacher('/api/chat/inbox',{}));
  assert.equal(inbox.unread,1);
  assert.deepEqual(inbox.threads.map(x=>[x.studentId,x.last,x.unread]),[[a.id,'what 절 질문이요',1]]);
  const thread = ok(await teacher('/api/chat/messages',{studentId:a.id}));
  assert.deepEqual(thread.messages.map(m=>[m.sender,m.text]),[['student','what 절 질문이요']]);
  ok(await teacher('/api/chat/read',{studentId:a.id}));
  assert.equal(ok(await teacher('/api/chat/inbox',{})).unread,0);
  ok(await teacher('/api/chat/send',{studentId:a.id,text:'명사절이에요.'}));
  assert.deepEqual(ok(await ca('/api/chat/unread',{})),{enabled:true,mode:'builtin',unread:1});
  assert.deepEqual(ok(await cb('/api/chat/unread',{})),{enabled:true,mode:'builtin',unread:0});
  const mine = ok(await ca('/api/chat/messages',{}));
  assert.deepEqual(mine.messages.map(m=>m.sender),['student','teacher']);
  assert.ok(mine.read.teacher>=mine.messages[0].at,'student can see the teacher read it');
  ok(await ca('/api/chat/read',{}));
  assert.equal(ok(await ca('/api/chat/unread',{})).unread,0);
  denied(await teacher('/api/chat/send',{studentId:'nobody',text:'x'}));
  assert.equal((await makeClient(env)('/api/chat/send',{text:'x'})).status,401);
});

test('built-in questions limit a student to 20 messages a minute and page older messages', async t => {
  const {env,teacher} = await fixture(t);
  const a = await learnerRecord(teacher,'내장 다','01000009203','A반');
  const ca = await enroll(env,teacher,a);
  for (let i=0;i<20;i++) ok(await ca('/api/chat/send',{text:'질문 '+i}));
  assert.equal((await ca('/api/chat/send',{text:'21'})).status,429);
  for (let i=0;i<30;i++) ok(await teacher('/api/chat/send',{studentId:a.id,text:'답 '+i}));
  const first = ok(await ca('/api/chat/messages',{}));
  assert.equal(first.messages.length,40); assert.equal(first.hasMore,true);
  const older = ok(await ca('/api/chat/messages',{before:first.messages[0].at}));
  assert.ok(older.messages.length>=1 && older.messages.every(m=>m.at<first.messages[0].at));
});
