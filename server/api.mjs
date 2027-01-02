import {normalizePhone} from '../lib/domain.mjs';
import {extras,mutate,statistics,task,view,workbook} from './store.mjs';
import {scanSheet,sheetPhoto} from './scan.mjs';
import {handleFile} from './files.mjs';
import {handleWords} from './words.mjs';
import {handleEnrollment,lookupSignup} from './enroll.mjs';
import {handleInvite} from './invite.mjs';
import {handlePush,pushSubmission} from './push.mjs';
import {handleSignup} from './signup.mjs';
import {chatToken,chatUnread,messagesList,messageSend,messageRead,messageInbox} from './chat.mjs';

const DAY=86400000, SESSION='__Host-cn_session', DEVICE='__Host-cn_device';
const hex = bytes => Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
const random = size => hex(crypto.getRandomValues(new Uint8Array(size)));
const digest = async text => hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))));
function deny(message,status=400,reason) { throw Object.assign(new Error(message),{status,reason}); }
function json(value,status=200,extraCookies=[]) {
  const headers = new Headers({'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});
  for(const c of extraCookies) headers.append('Set-Cookie',c);
  return new Response(JSON.stringify(value),{status,headers});
}
function getCookie(req,key) {
  const found=(req.headers.get('Cookie')||'').split(';').map(p=>p.trim()).find(p=>p.startsWith(key+'='));
  return found ? found.slice(key.length+1) : '';
}
const cookie=(key,value,seconds)=>key+'='+value+'; Path=/; Max-Age='+seconds+'; HttpOnly; Secure; SameSite=Lax';
// 사진, PDF 조각, 단어장처럼 큰 요청만 따로 늘려 받는다.
const BODY_LIMIT={'workbook/scan':4000000,'words/scan':4000000,'words/import':9000000,'files/put':1500000,'words/save':600000};
async function parse(req,max=80000) {
  if (!req.headers.get('content-type')?.toLowerCase().startsWith('application/json')) deny('JSON 요청이 필요합니다.',415);
  const reader=req.body?.getReader();
  if(!reader) deny('요청 내용을 확인해 주세요.');
  let chunks=[],total=0;
  for(;;){ const {done,value}=await reader.read(); if(done)break; total+=value.length; if(total>max){await reader.cancel();deny('입력 내용이 너무 깁니다.',413);} chunks.push(value); }
  const all=new Uint8Array(total); let offset=0;
  for(const chunk of chunks){all.set(chunk,offset);offset+=chunk.length;}
  let parsed; try { parsed=JSON.parse(new TextDecoder().decode(all)); }catch{ deny('요청 내용을 확인해 주세요.');}
  if (!parsed || typeof parsed!=='object' || Array.isArray(parsed)) deny('요청 내용을 확인해 주세요.');
  return parsed;
}
async function limit(db,identity,max) {
  const now=Date.now(), id=await digest('limit/'+identity);
  const r=await db.prepare('INSERT INTO login_limits(id,count,until_ms) VALUES(?,1,?) ON CONFLICT(id) DO UPDATE SET count=CASE WHEN until_ms<=? THEN 1 ELSE count+1 END, until_ms=CASE WHEN until_ms<=? THEN excluded.until_ms ELSE until_ms END RETURNING count').bind(id,now+15*60000,now,now).first();
  if(r.count>max) deny('로그인 시도가 많습니다. 15분 후 다시 시도해 주세요.',429);
}
async function clearLimit(db,identity) {
  await db.prepare('DELETE FROM login_limits WHERE id=?').bind(await digest('limit/'+identity)).run();
}
async function getSession(req,db,required=true) {
  const token=await digest(getCookie(req,SESSION));
  const row=await db.prepare("SELECT s.role,s.student_id FROM class_sessions s LEFT JOIN student_identity i ON s.student_id=i.student_id WHERE s.token=? AND s.expires>? AND (s.role='teacher' OR (i.epoch=s.epoch AND EXISTS(SELECT 1 FROM trusted_devices d WHERE d.token=s.device AND d.student_id=s.student_id AND d.epoch=i.epoch AND d.expires>?)))").bind(token,Date.now(),Date.now()).first();
  if(!row && required) deny('로그인이 필요합니다.',401);
  return row ? {token,actor:row.role==='teacher'?{role:'teacher'}:{role:'student',studentId:row.student_id}} : null;
}
async function startSession(db,role,identity,device,extra=[]) {
  // 학생 세션은 기기 확인이 살아 있는 동안만 유효하므로(getSession) 매일 번호를 다시 넣지 않게 30일로 둔다.
  const raw=random(32),ttl=role==='teacher'?86400*7:86400*30;
  const session=db.prepare('INSERT INTO class_sessions(token,role,student_id,epoch,device,expires) VALUES(?,?,?,?,?,?)').bind(await digest(raw),role,identity?.student_id??null,identity?.epoch??null,device??null,Date.now()+ttl*1000);
  await db.batch([...extra,session]);
  return cookie(SESSION,raw,ttl);
}
async function studentLogin(req,db,body) {
  const phone=normalizePhone(body.phone);
  const device=await digest(getCookie(req,DEVICE));
  const id=await db.prepare('SELECT i.student_id,i.epoch FROM student_identity i JOIN trusted_devices d ON d.student_id=i.student_id AND d.epoch=i.epoch WHERE i.phone=? AND d.token=? AND d.expires>?').bind(phone,device,Date.now()).first();
  if(!id){ const own=await lookupSignup(req,db,{getCookie,digest},phone);if(own)return json(own); }
  if(!id) deny('처음 사용하는 기기입니다. 휴대폰 번호로 가입하거나 기기를 확인해 주세요.',401,'ENROLL_REQUIRED');
  const extension=db.prepare('UPDATE trusted_devices SET expires=? WHERE token=? AND epoch=? AND expires>?').bind(Date.now()+180*DAY,device,id.epoch,Date.now());
  const session=await startSession(db,'student',id,device,[extension]);
  return json({ok:true},200,[session,cookie(DEVICE,getCookie(req,DEVICE),180*86400)]);
}
async function route(req,env,ctx) {
  const url=new URL(req.url), path=url.pathname, api=path.replace(/^\/api\//,'');
  const db=env.DB?.withSession ? env.DB.withSession('first-primary') : env.DB;
  if(!db)deny('수업 서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.',503);
  if(req.method==='GET' && api==='state') {
    const auth=await getSession(req,db);
    const since=url.searchParams.get('since');
    if(since!==null && /^\d+$/.test(since)){
      const clock=await db.prepare('SELECT rev FROM class_clock WHERE id=1').first();
      const version=clock?.rev??0;
      if(Number(since)===version)return json({unchanged:true,version,actor:auth.actor});
    }
    const data=await view(db,auth.actor);
    if(auth.actor.role==='student') await getSession(req,db);
    return json(data);
  }
  if(req.method!=='POST')deny('지원하지 않는 요청입니다.',405);
  const origin=req.headers.get('Origin');
  if ((origin && origin!==url.origin)||req.headers.get('Sec-Fetch-Site')==='cross-site') deny('다른 사이트의 요청은 허용되지 않습니다.',403);
  const body=await parse(req,BODY_LIMIT[api]), ip=req.headers.get('CF-Connecting-IP')||'local';
  if(api==='auth/teacher'){
    await limit(db,'teacher/'+ip,10);
    if(!env.TEACHER_KEY_HASH)deny('선생님 로그인 설정이 필요합니다.',503);
    if(await digest(String(body.key??'').trim())!==env.TEACHER_KEY_HASH)deny('선생님 접속키를 확인해 주세요.',401);
    const session=await startSession(db,'teacher',null,null);
    await clearLimit(db,'teacher/'+ip);
    return json({ok:true},200,[session]);
  }
  if(api==='auth/student')return studentLogin(req,db,body);
  if(api==='auth/join'||api==='auth/invites')return handleInvite(req,db,api,body,{getSession,json,deny,random,digest,cookie,getCookie,startSession,limit,normalizePhone});
  if(api==='auth/signup'||api==='auth/classes')return handleSignup(req,db,api,body,{json,deny,random,digest,cookie,getCookie,startSession,limit,normalizePhone});
  if(api.startsWith('auth/enroll')){const res=await handleEnrollment(req,db,env,api,body,{getSession,json,deny,random,digest,cookie,getCookie,startSession,limit,normalizePhone});if(res)return res;deny('페이지를 찾을 수 없습니다.',404);}
  if(api==='auth/logout'||api==='auth/forget'){
    const forget=api==='auth/forget', dev=await digest(getCookie(req,DEVICE)), token=await digest(getCookie(req,SESSION));
    const clear=[db.prepare('DELETE FROM class_sessions WHERE token=?').bind(token),db.prepare('DELETE FROM class_push_devices WHERE session=?').bind(token)];
    if(forget)clear.push(db.prepare('UPDATE class_signup_clients SET revoked=1 WHERE proof=?').bind(await digest(getCookie(req,'__Host-cn_signup'))),db.prepare("UPDATE device_enrollments SET status='denied' WHERE proof=? AND status!='consumed'").bind(await digest(getCookie(req,'__Host-cn_enroll'))),db.prepare('DELETE FROM trusted_devices WHERE token=?').bind(dev),db.prepare('DELETE FROM class_sessions WHERE device=?').bind(dev));
    await db.batch(clear);
    return json({ok:true},200,forget?[cookie(SESSION,'',0),cookie(DEVICE,'',0),cookie('__Host-cn_enroll','',0),cookie('__Host-cn_signup','',0)]:[cookie(SESSION,'',0)]);
  }
  const auth=await getSession(req,db);
  if(api==='action'){
    const saved=await mutate(db,auth.actor,body,auth);
    if(['record.submit','workbook.submit','check.submit'].includes(body.type)){
      const push=pushSubmission(db,env,saved);
      if(ctx?.waitUntil)ctx.waitUntil(push);else await push;
    }
    return json(saved);
  }
  if(api.startsWith('push/'))return json(await handlePush(db,env,auth,api,body));
  if(api==='task/open')return json(await task(db,auth.actor,body,env));
  if(api==='check/extras')return json(await extras(db,auth.actor,body));
  if(api.startsWith('files/'))return json(await handleFile(db,auth.actor,api,body));
  if(api.startsWith('words/'))return json(await handleWords(db,env,auth,api,body,ctx));
  if(api==='workbook/open')return json(await workbook(db,auth.actor,body,env));
  if(api==='workbook/stats')return json(await statistics(db,auth.actor,body));
  if(api==='workbook/scan')return json(await scanSheet(db,env,auth.actor,body,auth));
  if(api==='workbook/photo')return json(await sheetPhoto(db,auth.actor,body));
  if(api==='chat/token')return json(await chatToken(db,env,auth.actor,body));
  if(api==='chat/unread')return json(await chatUnread(db,env,auth.actor));
  if(api==='chat/messages')return json(await messagesList(db,auth.actor,body));
  if(api==='chat/send')return json(await messageSend(db,auth.actor,body));
  if(api==='chat/read')return json(await messageRead(db,auth.actor,body));
  if(api==='chat/inbox')return json(await messageInbox(db,auth.actor));
  deny('페이지를 찾을 수 없습니다.',404);
}
/** ctx = Worker 실행 문맥. 있으면 푸시를 응답 뒤에 보낸다. */
export async function handleApi(req,env,ctx) {
  try{return await route(req,env,ctx);}
  catch(error){
    if(!error.status)console.error('Classnote API request failed',new URL(req.url).pathname,error.name);
    return json({error:error.status?error.message:'저장 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.',reason:error.reason},error.status||500);
  }
}
