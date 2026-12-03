// Student ↔ teacher questions run on Stream Chat (getstream.io). This server never stores messages.
// It only proves who the signed-in person is to Stream: it issues a short-lived Stream user token,
// keeps the Stream user names current, and creates the one private channel per student.
// Settings (Worker secrets): STREAM_API_KEY, STREAM_API_SECRET. Optional STREAM_BASE_URL for tests.
import {snapshot} from './store.mjs';

export const TEACHER_CHAT_ID = 'classnote-teacher';
export const TEACHER_CHAT_NAME = '차현종 선생님';
const TOKEN_SECONDS = 4 * 3600;
const DEFAULT_BASE = 'https://chat.stream-io-api.com';

const safe = id => String(id).replace(/[^a-zA-Z0-9@_-]/g,'_');
export const studentChatId = id => 'st-' + safe(id);
export const channelFor = id => ('q-' + safe(id)).slice(0,64);
export const chatEnabled = env => Boolean(env.STREAM_API_KEY && env.STREAM_API_SECRET);

const b64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const textB64 = value => b64url(new TextEncoder().encode(JSON.stringify(value)));
export async function signJwt(payload,secret) {
  const head = textB64({alg:'HS256',typ:'JWT'}) + '.' + textB64(payload);
  const key = await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return head + '.' + b64url(new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(head))));
}

async function stream(env,method,path,body) {
  const base = (env.STREAM_BASE_URL || DEFAULT_BASE).replace(/\/$/,'');
  const url = base + path + (path.includes('?') ? '&' : '?') + 'api_key=' + encodeURIComponent(env.STREAM_API_KEY);
  let response;
  try {
    response = await fetch(url,{method,redirect:'error',signal:AbortSignal.timeout(9000),
      headers:{Authorization:await signJwt({server:true},env.STREAM_API_SECRET),'stream-auth-type':'jwt','Content-Type':'application/json'},
      body:body === undefined ? undefined : JSON.stringify(body)});
  } catch { throw Object.assign(new Error('메신저 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.'),{status:502}); }
  if (!response.ok) {
    let detail = '';
    try { detail = (await response.json()).message || ''; } catch {}
    console.error('Stream request failed',method,path.split('?')[0],response.status,detail.slice(0,200));
    const keyProblem = response.status === 401 || response.status === 403;
    throw Object.assign(new Error(keyProblem ? '메신저 설정(Stream 키)을 확인해 주세요.' : '메신저 서버에서 요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.'),{status:502});
  }
  return response.json();
}

async function ensureStudentChannel(env,student) {
  const id = studentChatId(student.id);
  await stream(env,'POST','/users',{users:{
    [id]:{id,name:student.name,role:'user'},
    [TEACHER_CHAT_ID]:{id:TEACHER_CHAT_ID,name:TEACHER_CHAT_NAME,role:'user'},
  }});
  // Query with data = get-or-create. Only this student and the teacher are members.
  await stream(env,'POST','/channels/messaging/'+channelFor(student.id)+'/query',{
    data:{created_by_id:TEACHER_CHAT_ID,members:[TEACHER_CHAT_ID,id],name:student.name+' 질문',classnote_student:student.id},
    state:false,watch:false,presence:false,
  });
}

/** POST /api/chat/token. Student: own channel only. Teacher: optional {studentId} opens that student's channel. */
export async function chatToken(db,env,actor,body) {
  if (!chatEnabled(env)) return {enabled:false};
  const now = Math.floor(Date.now()/1000);
  const {state} = await snapshot(db);
  if (actor.role === 'student') {
    const student = state.students.find(s => s.id === actor.studentId);
    if (!student) throw Object.assign(new Error('학생 기록을 찾을 수 없습니다.'),{status:404});
    await ensureStudentChannel(env,student);
    const userId = studentChatId(student.id);
    return {enabled:true,apiKey:env.STREAM_API_KEY,userId,name:student.name,
      token:await signJwt({user_id:userId,iat:now,exp:now+TOKEN_SECONDS},env.STREAM_API_SECRET),
      channelId:channelFor(student.id),teacher:{id:TEACHER_CHAT_ID,name:TEACHER_CHAT_NAME}};
  }
  const reply = {enabled:true,apiKey:env.STREAM_API_KEY,userId:TEACHER_CHAT_ID,name:TEACHER_CHAT_NAME,
    token:await signJwt({user_id:TEACHER_CHAT_ID,iat:now,exp:now+TOKEN_SECONDS},env.STREAM_API_SECRET)};
  if (body?.studentId !== undefined) {
    const student = state.students.find(s => s.id === String(body.studentId));
    if (!student) throw Object.assign(new Error('학생을 찾을 수 없습니다.'),{status:404});
    await ensureStudentChannel(env,student);
    reply.channelId = channelFor(student.id);
  } else {
    await stream(env,'POST','/users',{users:{[TEACHER_CHAT_ID]:{id:TEACHER_CHAT_ID,name:TEACHER_CHAT_NAME,role:'user'}}});
  }
  // Stream channel id → student id, so the teacher inbox can show current roster names.
  reply.students = Object.fromEntries(state.students.map(s => [channelFor(s.id),{id:s.id,name:s.name,className:s.className}]));
  return reply;
}

/** POST /api/chat/unread (students). One cheap server-side lookup so the app can show a reply badge
 *  without keeping a live chat connection open (the free plan counts concurrent connections). */
export async function chatUnread(db,env,actor) {
  if (actor.role !== 'student') throw Object.assign(new Error('학생 계정에서만 사용할 수 있습니다.'),{status:403});
  if (!chatEnabled(env)) return {enabled:true,mode:'builtin',unread:await builtinUnread(db,actor)};
  const userId = studentChatId(actor.studentId);
  const found = await stream(env,'POST','/channels',{
    filter_conditions:{cid:'messaging:'+channelFor(actor.studentId)},user_id:userId,state:true,watch:false,presence:false,limit:1,message_limit:1,
  });
  const read = found.channels?.[0]?.read?.find(r => r.user?.id === userId);
  return {enabled:true,mode:'stream',unread:Math.max(0,Number(read?.unread_messages)||0)};
}

/* ── Built-in questions (used when no Stream keys are set) ───────────────────────────
   Messages are stored in D1 next to the class records. One thread per student, between
   that student and the teacher. Students only ever reach their own thread. */
const PAGE = 40, MAX_BODY = 2000;
const fail = (message,status=400) => Object.assign(new Error(message),{status});
async function threadOwner(db,actor,body) {
  if (actor.role === 'student') return actor.studentId;
  const id = String(body?.studentId ?? '');
  const {state} = await snapshot(db);
  if (!state.students.some(s => s.id === id)) throw fail('학생을 찾을 수 없습니다.',404);
  return id;
}
const row = m => ({id:m.id,sender:m.sender,text:m.body,at:m.created});

export async function messagesList(db,actor,body) {
  const studentId = await threadOwner(db,actor,body);
  const before = Number.isFinite(Number(body?.before)) && body?.before ? Number(body.before) : Number.MAX_SAFE_INTEGER;
  const {results} = await db.prepare('SELECT id,sender,body,created FROM class_messages WHERE student_id=? AND created<? ORDER BY created DESC, id DESC LIMIT ?').bind(studentId,before,PAGE+1).all();
  const reads = (await db.prepare('SELECT reader,read_until FROM class_message_reads WHERE student_id=?').bind(studentId).all()).results;
  const read = Object.fromEntries(reads.map(r => [r.reader,r.read_until]));
  return {studentId,hasMore:results.length>PAGE,messages:results.slice(0,PAGE).reverse().map(row),read:{student:read.student||0,teacher:read.teacher||0}};
}
export async function messageSend(db,actor,body) {
  const studentId = await threadOwner(db,actor,body);
  const text = String(body?.text ?? '').trim();
  if (!text) throw fail('메시지를 입력해 주세요.');
  if (text.length > MAX_BODY) throw fail('메시지는 '+MAX_BODY+'자 이내로 보내 주세요.',413);
  const sender = actor.role === 'teacher' ? 'teacher' : 'student';
  const now = Date.now();
  if (sender === 'student') {
    const recent = await db.prepare("SELECT COUNT(*) AS n FROM class_messages WHERE student_id=? AND sender='student' AND created>?").bind(studentId,now-60000).first();
    if ((recent?.n||0) >= 20) throw fail('메시지를 너무 빠르게 보내고 있어요. 잠시 후 다시 보내 주세요.',429);
  }
  const message = {id:crypto.randomUUID(),sender,body:text,created:now};
  await db.batch([
    db.prepare('INSERT INTO class_messages(id,student_id,sender,body,created) VALUES(?,?,?,?,?)').bind(message.id,studentId,sender,text,now),
    db.prepare('INSERT INTO class_message_reads(student_id,reader,read_until) VALUES(?,?,?) ON CONFLICT(student_id,reader) DO UPDATE SET read_until=MAX(read_until,excluded.read_until)').bind(studentId,sender,now),
  ]);
  return {message:row(message)};
}
export async function messageRead(db,actor,body) {
  const studentId = await threadOwner(db,actor,body);
  const reader = actor.role === 'teacher' ? 'teacher' : 'student';
  await db.prepare('INSERT INTO class_message_reads(student_id,reader,read_until) VALUES(?,?,?) ON CONFLICT(student_id,reader) DO UPDATE SET read_until=MAX(read_until,excluded.read_until)').bind(studentId,reader,Date.now()).run();
  return {ok:true};
}
export async function messageInbox(db,actor) {
  if (actor.role !== 'teacher') throw fail('선생님 계정에서만 사용할 수 있습니다.',403);
  const {state} = await snapshot(db);
  const names = new Map(state.students.map(s => [s.id,s]));
  const {results} = await db.prepare(`SELECT m.student_id, m.sender, m.body, m.created,
      (SELECT COUNT(*) FROM class_messages u WHERE u.student_id=m.student_id AND u.sender='student' AND u.created>COALESCE((SELECT read_until FROM class_message_reads r WHERE r.student_id=m.student_id AND r.reader='teacher'),0)) AS unread
    FROM class_messages m WHERE m.created=(SELECT MAX(created) FROM class_messages x WHERE x.student_id=m.student_id) GROUP BY m.student_id ORDER BY m.created DESC LIMIT 200`).all();
  const threads = results.filter(r => names.has(r.student_id)).map(r => ({studentId:r.student_id,name:names.get(r.student_id).name,className:names.get(r.student_id).className,
    last:(r.sender==='teacher'?'나: ':'')+r.body.slice(0,120),at:r.created,unread:r.unread}));
  return {threads,unread:threads.reduce((n,t) => n+t.unread,0)};
}
export async function builtinUnread(db,actor) {
  const r = await db.prepare("SELECT COUNT(*) AS n FROM class_messages WHERE student_id=? AND sender='teacher' AND created>COALESCE((SELECT read_until FROM class_message_reads WHERE student_id=? AND reader='student'),0)").bind(actor.studentId,actor.studentId).first();
  return r?.n || 0;
}
