// 학생 직접 가입: 이름, 번호, 소속 반만 고르면 명단 등록과 반 배정, 로그인이 한 번에 끝난다.
// 이미 명단에 있는 번호는 여기서 연결하지 않는다. 그 번호의 기록을 지키려면 가입 코드나 선생님 확인이 필요하다.
import { applyAction, regularClasses } from '../lib/domain.mjs';
import { mutate, snapshot } from './store.mjs';

const DAY=86400000;
const signupClasses=(state,now)=>regularClasses(state,now).filter(c=>c.signup).map(({name,schedule,starts})=>({name,schedule,starts}));
const registered=h=>h.deny('이미 등록된 번호예요. 선생님께 받은 가입 코드를 입력해 주세요.',409,'ALREADY_REGISTERED');

async function signup(req,db,body,h) {
  const now=Date.now(), ip=req.headers.get('CF-Connecting-IP')||'local';
  // 한 교실이 같은 와이파이로 함께 가입할 수 있는 만큼만 허용한다.
  await h.limit(db,'signup-ip/'+ip,80);
  const phone=h.normalizePhone(body.phone), name=String(body.name??'').trim(), className=String(body.className??'');
  if(!name||name.length>40)h.deny('이름을 확인해 주세요.');
  const taken=()=>db.prepare('SELECT 1 AS n FROM student_identity WHERE phone=?').bind(phone).first();
  if(await taken())registered(h);
  let saved;
  try{
    saved=await mutate(db,{role:'teacher'},{type:'student.save',name,phone,className},null,(state,actor,action,at)=>{
      if(!signupClasses(state,at).some(c=>c.name===className))h.deny('소속 반을 목록에서 골라 주세요.');
      return applyAction(state,actor,{...action,grade:className.match(/\d학년/)?.[0]||'',joinedAt:new Date(at).toISOString()},at);
    });
  }catch(error){
    if(error.status===409 && await taken())registered(h);
    throw error;
  }
  const student=await db.prepare('SELECT student_id,epoch FROM student_identity WHERE student_id=? AND phone=?').bind(saved.result.id,phone).first();
  if(!student)registered(h);
  const raw=h.random(32), device=await h.digest(raw);
  const session=await h.startSession(db,'student',student,device,[
    db.prepare('INSERT INTO trusted_devices(token,student_id,epoch,expires) VALUES(?,?,?,?)').bind(device,student.student_id,student.epoch,now+180*DAY),
    // 예전 방식으로 확인을 기다리던 기기라면 그 신청을 닫는다.
    db.prepare("UPDATE device_enrollments SET status='consumed',verification_sid=NULL WHERE proof=? AND phone=?").bind(await h.digest(h.getCookie(req,'__Host-cn_enroll')),phone),
    db.prepare('UPDATE class_signup_clients SET linked_student_id=? WHERE proof=? AND phone=?').bind(student.student_id,await h.digest(h.getCookie(req,'__Host-cn_signup')),phone),
  ]);
  return h.json({status:'ready'},200,[session,h.cookie('__Host-cn_device',raw,180*86400),h.cookie('__Host-cn_enroll','',0)]);
}
export async function handleSignup(req,db,api,body,h) {
  if(api==='auth/signup')return signup(req,db,body,h);
  return h.json({classes:signupClasses((await snapshot(db)).state,Date.now())});
}
