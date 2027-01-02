import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { handleApi } from '../server/api.mjs';
import { createTestDatabase } from './d1-fixture.mjs';
const base = 'https://english.test';
const teacherKey = 'fixture-teacher-key-for-tests-only';
const teacherHash = createHash('sha256').update(teacherKey).digest('hex');
function makeClient(env) {
  const cookies = new Map();
  const client = async (path, data, options = {}) => {
    const headers = {Origin:base, ...options.headers};
    if (cookies.size) headers.Cookie = [...cookies].map(([name,value]) => name+'='+value).join('; ');
    if (data !== undefined) headers['Content-Type'] = options.headers?.['Content-Type'] ?? 'application/json';
    const request = new Request(base+path,{
      method:data === undefined ? 'GET' : 'POST', headers,
      ...(data === undefined ? {} : {body:JSON.stringify(data)}),
    });
    const response = await handleApi(request,env);
    const setCookies = response.headers.getSetCookie();
    for (const set of setCookies) {
      const [pair] = set.split(';');
      const equal = pair.indexOf('=');
      const name = pair.slice(0,equal), value = pair.slice(equal+1);
      if (!value || /Max-Age=0(?:;|$)/i.test(set)) cookies.delete(name);
      else cookies.set(name,value);
    }
    const body = await response.json();
    return {status:response.status,body,setCookies};
  };
  client.cookies=cookies;
  return client;
}
function ok(reply) {
  assert.ok(reply.status >= 200 && reply.status < 300, JSON.stringify(reply));
  return reply.body;
}
function denied(reply) {
  assert.ok(reply.status >= 400 && reply.status < 500, JSON.stringify(reply));
}
function send(client,action) { return client('/api/action',action); }
const studentFields = (name,phone,className) => ({name,phone,className,grade:'고3',school:'모의고',parentPhone:''});
const learnerRecord = async (teacher,name,phone,className) => {
  const created = ok(await send(teacher,{type:'student.save',...studentFields(name,phone,className)}));
  const row = created.state.students.find(s => s.name === name);
  assert.ok(row);
  return row;
};
async function fixture(t,{timetable=false}={}) {
  const DB = createTestDatabase();
  t.after(() => DB.close());
  const migrations = new URL('../drizzle/',import.meta.url);
  for (const f of readdirSync(migrations).filter(f=>/^\d+_.*\.sql$/.test(f)).sort()) {
    await DB.exec(readFileSync(new URL(f,migrations),'utf8'));
  }
  // 다른 검사는 빈 시간표에서 시작한다. 미리 등록한 반은 signup.test.mjs가 확인한다.
  if (!timetable) await DB.exec('DELETE FROM class_entries; DELETE FROM class_clock;');
  const env = {DB,TEACHER_KEY_HASH:teacherHash};
  const teacher = makeClient(env);
  ok(await teacher('/api/auth/teacher',{key:teacherKey}));
  return {env,teacher};
}
async function requestEnrollment(client, teacher, student) {
  const pending = ok(await client('/api/auth/enroll',{phone:student.phone,name:student.name}));
  assert.equal(pending.status,'pending');
  const list = ok(await teacher('/api/auth/enroll-list',{})).requests;
  const request = list.find(item => item.phone===student.phone && item.phrase===pending.phrase);
  assert.ok(request);
  return request;
}
async function enroll(env,teacher,student) {
  const client=makeClient(env);
  const request=await requestEnrollment(client,teacher,student);
  ok(await teacher('/api/auth/enroll-approve',{id:request.id,studentId:student.id}));
  assert.equal(ok(await client('/api/auth/enroll-status',{})).status,'ready');
  return client;
}

export {makeClient,ok,denied,send,studentFields,learnerRecord,fixture,requestEnrollment,enroll};
