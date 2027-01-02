const DAY = 86400000;
const PENDING = '__Host-cn_enroll';
const DEVICE = '__Host-cn_device';
const SIGNUP = '__Host-cn_signup';
const words = ['달빛','초록','바다','노을','나무','구름','햇살','여름','바람','산책','새벽','하늘','단풍','봄비','별빛','이슬'];

function phrase() {
  const n = crypto.getRandomValues(new Uint8Array(5));
  return words[n[0] % words.length] + ' ' + words[n[1] % words.length] + ' ' + String((n[2] * 65536 + n[3] * 256 + n[4]) % 10000).padStart(4,'0');
}
const enrollmentRoutes = new Set(['auth/enroll','auth/enroll-status','auth/enroll-verify','auth/enroll-list','auth/enroll-approve','auth/enroll-deny']);
const e164 = phone => '+82' + phone.slice(1);
const smsEnabled = env => Boolean(env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_VERIFY_SERVICE_SID);
const requestProjection = (r,status) => ({status,phone:r.phone,method:r.method,phrase:r.method==='teacher' ? r.phrase : '',expires:new Date(r.expires).toISOString()});

async function verifyProvider(env,path,data) {
  const orig = 'https://verify.twilio.com/v2/Services/' + encodeURIComponent(env.TWILIO_VERIFY_SERVICE_SID) + '/';
  const response = await fetch(orig + path,{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(9000),
    headers:{Authorization:'Basic '+btoa(env.TWILIO_ACCOUNT_SID+':'+env.TWILIO_AUTH_TOKEN),'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams(data),
  });
  let body = {};
  try { body = await response.json(); } catch {}
  return {ok:response.ok,body,status:response.status};
}
async function findPending(req,db,h) {
  const raw=h.getCookie(req,PENDING);
  if (!/^[a-f0-9]{64}$/.test(raw)) return null;
  return db.prepare('SELECT * FROM device_enrollments WHERE proof=?').bind(await h.digest(raw)).first();
}
// A signup cookie permits access to its own unlinked account only. The submitted phone has not been verified.
export async function lookupSignup(req,db,h,phone) {
  const secret=h.getCookie(req,SIGNUP);
  if (!/^[0-9a-f]{64}$/.test(secret)) return null;
  const row=await db.prepare('SELECT phone FROM class_signup_clients WHERE proof=? AND revoked=0 AND linked_student_id IS NULL AND device_expires>?')
    .bind(await h.digest(secret),Date.now()).first();
  return row && (!phone || phone===row.phone) ? {status:'unlinked',phone:row.phone} : null;
}
function identityFor(db,row) {
  return db.prepare('SELECT student_id,phone,epoch FROM student_identity WHERE student_id=? AND epoch=? AND phone=?').bind(row.student_id,row.epoch,row.phone).first();
}

async function restricted(req,db,h,status,extraCookies=[]) {
  const signup=await lookupSignup(req,db,h);
  return h.json(signup || {status},200,extraCookies);
}
async function result(req,db,row,h,extraCookies=[]) {
  if (!row || row.status==='consumed') return restricted(req,db,h,'none',extraCookies);
  if (row.expires<=Date.now()) return restricted(req,db,h,'expired',extraCookies);
  if (row.status==='denied') return h.json({status:'denied'},200,extraCookies);
  const identity=row.student_id ? await identityFor(db,row) : null;
  if (row.student_id && !identity) return restricted(req,db,h,'expired',extraCookies);
  if (['verified','approved'].includes(row.status) && identity) {
    // The one-time proof must still be valid on the same identity when the trusted device and session are minted.
    const raw=h.random(32),token=await h.digest(raw),now=Date.now();
    const claim=db.prepare(`INSERT INTO trusted_devices(token,student_id,epoch,expires) VALUES(?,
      (SELECT e.student_id FROM device_enrollments e JOIN student_identity i ON i.student_id=e.student_id AND i.epoch=e.epoch AND i.phone=e.phone
       WHERE e.id=? AND e.proof=? AND e.status IN ('verified','approved') AND e.expires>?),?,?)`).bind(token,row.id,row.proof,now,identity.epoch,now+180*DAY);
    const consume=db.prepare("UPDATE device_enrollments SET status='consumed', verification_sid=NULL WHERE id=?").bind(row.id);
    const link=db.prepare('UPDATE class_signup_clients SET linked_student_id=? WHERE proof=? AND phone=?').bind(identity.student_id,row.signup_proof,row.phone);
    let session;
    try { session=await h.startSession(db,'student',identity,token,[claim,consume,link]); }
    catch (error) {
      const fresh=await db.prepare('SELECT status,expires FROM device_enrollments WHERE id=?').bind(row.id).first();
      if (!fresh || fresh.status==='consumed') return h.json({status:'none'});
      if (fresh.expires<=Date.now() || !await identityFor(db,row)) return h.json({status:'expired'});
      throw error;
    }
    return h.json({status:'ready'},200,[session,h.cookie(DEVICE,raw,180*86400),h.cookie(PENDING,'',0)]);
  }
  const status=row.status==='sms' ? 'sms' : 'pending';
  return h.json(requestProjection(row,status),200,extraCookies);
}
async function begin(req,db,env,body,h) {
  const phone=h.normalizePhone(body.phone), name=String(body.name??'').trim();
  if (name.length>80) h.deny('이름은 80자 이내로 입력해 주세요.');
  const now=Date.now();
  const trusted=h.getCookie(req,DEVICE);
  if (trusted) {
    const hash=await h.digest(trusted);
    const existing=await db.prepare(`SELECT i.* FROM trusted_devices d JOIN student_identity i ON i.student_id=d.student_id AND i.epoch=d.epoch
      WHERE d.token=? AND i.phone=? AND d.expires>?`).bind(hash,phone,now).first();
    if (existing) return h.json({status:'ready'},200,[await h.startSession(db,'student',existing,hash)]);
  }
  const old=await findPending(req,db,h);
  const sameSignup=await lookupSignup(req,db,h,phone);
  if (sameSignup && old?.phone===phone && old.expires>now && !['denied','consumed'].includes(old.status)
    && (!old.student_id || await identityFor(db,old))) return result(req,db,old,h);
  await h.limit(db,'enroll-ip/'+(req.headers.get('CF-Connecting-IP')||'local'),120);
  await h.limit(db,'enroll-phone/'+phone,6);
  const sms=smsEnabled(env);
  const raw=h.random(32),proof=await h.digest(raw), id=h.random(16);
  const tempUntil=now+(sms?10*60000:2*DAY);
  const statements=[];
  const previousSecret=h.getCookie(req,SIGNUP);
  const signupSecret=sameSignup ? previousSecret : h.random(32);
  const signupProof=await h.digest(signupSecret);
  if (!sameSignup) {
    if (/^[0-9a-f]{64}$/.test(previousSecret)) {
      statements.push(db.prepare('UPDATE class_signup_clients SET revoked=1 WHERE proof=?').bind(await h.digest(previousSecret)));
    }
    statements.push(db.prepare('INSERT INTO class_signup_clients(proof,phone,created,device_expires) VALUES(?,?,?,?)').bind(signupProof,phone,now,now+365*DAY));
  }
  if (old) statements.push(db.prepare("UPDATE device_enrollments SET status='denied' WHERE id=? AND status!='consumed'").bind(old.id));
  // Read both identity anchors inside the transaction. Previously unlisted numbers are anchored on first registration.
  statements.push(db.prepare(`INSERT INTO device_enrollments(id,proof,phone,name,phrase,student_id,epoch,method,status,created,expires,signup_proof)
    SELECT ?,?,?,?,?,i.student_id,i.epoch,?,?,?,?,? FROM (SELECT 1) LEFT JOIN student_identity i ON i.phone=?`).bind(id,proof,phone,name,phrase(),sms?'sms':'teacher',sms?'sending':'pending',now,tempUntil,signupProof,phone));
  statements.push(db.prepare('DELETE FROM device_enrollments WHERE expires<?').bind(now-7*DAY));
  await db.batch(statements);
  if (sms) {
    let verification;
    try { verification=await verifyProvider(env,'Verifications',{To:e164(phone),Channel:'sms'}); } catch {}
    if (verification?.ok && /^VE[0-9a-f]{32}$/i.test(verification.body.sid) && verification.body.status==='pending') {
      await db.prepare("UPDATE device_enrollments SET status='sms',verification_sid=? WHERE id=? AND status='sending'").bind(verification.body.sid,id).run();
    } else {
      // Teacher-assisted confirmation remains available during a delivery failure.
      await db.prepare("UPDATE device_enrollments SET status='pending',method='teacher',expires=? WHERE id=? AND status='sending'").bind(now+2*DAY,id).run();
    }
  }
  const row=await db.prepare('SELECT * FROM device_enrollments WHERE id=?').bind(id).first();
  const cookies=[h.cookie(PENDING,raw,2*86400+600)];
  if (!sameSignup) cookies.push(h.cookie(SIGNUP,signupSecret,365*86400));
  return result(req,db,row,h,cookies);
}
async function checkCode(req,db,env,body,h) {
  const row=await findPending(req,db,h);
  if (!row || row.expires<=Date.now() || row.status!=='sms') return result(req,db,row,h);
  const code=String(body.code??'').trim();
  if (!/^\d{4,10}$/.test(code)) h.deny('문자로 받은 인증번호를 확인해 주세요.');
  if (!smsEnabled(env)) h.deny('문자 인증 서비스에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.',503);
  await h.limit(db,'enroll-check/request/'+row.id,6);
  await h.limit(db,'enroll-check/phone/'+row.phone,12);
  let check;
  try { check=await verifyProvider(env,'VerificationCheck',{Code:code,VerificationSid:row.verification_sid}); }
  catch { h.deny('문자 인증 서비스에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.',503); }
  if (!check.ok && (check.status>=500 || check.status===429)) h.deny('문자 인증 서비스가 혼잡합니다. 잠시 후 다시 시도해 주세요.',503);
  if (!check.ok || check.body.status!=='approved' || check.body.sid!==row.verification_sid || check.body.to!==e164(row.phone) || check.body.service_sid!==env.TWILIO_VERIFY_SERVICE_SID) {
    h.deny('인증번호가 올바르지 않거나 만료되었습니다.',401);
  }
  await db.prepare("UPDATE device_enrollments SET status='verified',expires=?,verification_sid=NULL WHERE id=? AND proof=? AND expires>? AND status='sms'").bind(Date.now()+2*DAY,row.id,row.proof,Date.now()).run();
  const fresh=await db.prepare('SELECT * FROM device_enrollments WHERE id=?').bind(row.id).first();
  return result(req,db,fresh,h);
}
async function teacherAction(req,db,api,body,h) {
  const {actor}=await h.getSession(req,db);
  if (actor.role!=='teacher') h.deny('선생님만 학생의 기기를 확인할 수 있습니다.',403);
  if (api==='auth/enroll-list') {
    const {results}=await db.prepare(`SELECT e.id,e.phone,e.name,e.phrase,e.method,e.status,e.created,e.expires,i.student_id,
      json_extract(s.payload,'$.name') AS student_name FROM device_enrollments e
      LEFT JOIN student_identity i ON i.phone=e.phone AND i.student_id=e.student_id AND i.epoch=e.epoch
      LEFT JOIN class_entries s ON s.kind='students' AND s.id=i.student_id
      WHERE e.expires>? AND (e.status='pending' OR (e.status='verified' AND i.student_id IS NULL))
      AND (e.student_id IS NULL OR i.student_id IS NOT NULL) ORDER BY e.created DESC`).bind(Date.now()).all();
    return h.json({requests:results.map(r=>({id:r.id,phone:r.phone,name:r.name,phrase:r.method==='teacher'?r.phrase:'',method:r.method,verified:r.status==='verified',studentId:r.student_id,studentName:r.student_name,created:new Date(r.created).toISOString(),expires:new Date(r.expires).toISOString()}))});
  }
  const id=String(body.id??'');
  const change=api==='auth/enroll-deny'
    ? db.prepare("UPDATE device_enrollments SET status='denied' WHERE id=? AND status IN ('pending','sending','sms','verified','approved') AND expires>? RETURNING id").bind(id,Date.now())
    : db.prepare(`UPDATE device_enrollments SET status='approved' WHERE id=? AND method='teacher' AND status='pending' AND expires>?
      AND EXISTS (SELECT 1 FROM student_identity i WHERE i.student_id=? AND i.student_id=device_enrollments.student_id AND i.epoch=device_enrollments.epoch AND i.phone=device_enrollments.phone) RETURNING id`).bind(id,Date.now(),String(body.studentId??''));
  if (!await change.first()) h.deny('요청을 확인할 수 없습니다. 학생의 등록 번호와 요청 상태를 확인해 주세요.',409);
  return h.json({ok:true});
}
export async function handleEnrollment(req,db,env,api,body,helpers) {
  if (!enrollmentRoutes.has(api)) helpers.deny('페이지를 찾을 수 없습니다.',404);
  if (api==='auth/enroll') return begin(req,db,env,body,helpers);
  if (api==='auth/enroll-status') return result(req,db,await findPending(req,db,helpers),helpers);
  if (api==='auth/enroll-verify') return checkCode(req,db,env,body,helpers);
  return teacherAction(req,db,api,body,helpers);
}
