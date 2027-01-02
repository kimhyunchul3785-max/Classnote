// 가입 초대: 선생님이 학생마다 만든 링크(token)나 6자리 코드로 첫 기기를 바로 연결한다.
// 번호만으로는 연결하지 않는다. 링크나 '번호+코드'가 선생님의 본인 확인을 대신한다.
const DAY=86400000, VALID=14*DAY;
const MAX_DEVICES=3;   // 휴대폰, 태블릿, 카카오톡 안 브라우저처럼 나눠 여는 경우까지
const MAX_TRIES=10;    // 코드를 이만큼 틀리면 새 코드를 만들어야 한다. 링크는 계속 쓸 수 있다.
const INVALID='가입 코드를 확인해 주세요. 계속 안 되면 선생님께 새 코드를 받아 주세요.';
const EXPIRED='이 초대는 사용할 수 없습니다. 선생님께 새 초대를 받아 주세요.';

function newCode() {
  const n=new Uint32Array(1);
  do crypto.getRandomValues(n); while(n[0]>=4294000000); // 1,000,000의 배수까지만 써서 고르게 뽑는다.
  return String(n[0]%1000000).padStart(6,'0');
}
const usable=(v,now)=>v.token && v.invite_epoch===v.epoch && v.expires>now && v.uses<MAX_DEVICES && v.tries<MAX_TRIES;

/** 선생님: 학생 한 명(studentId) 또는 아직 연결하지 않은 모든 학생의 초대. 없거나 끝난 초대만 새로 만든다. */
async function invites(req,db,body,h) {
  const {actor}=await h.getSession(req,db);
  if(actor.role!=='teacher')h.deny('선생님만 학생을 초대할 수 있습니다.',403);
  const one=body.studentId===undefined?null:String(body.studentId), now=Date.now();
  const read=async()=>(await db.prepare(`SELECT i.student_id,i.phone,i.epoch,v.epoch AS invite_epoch,v.code,v.token,v.uses,v.tries,v.expires,
      (SELECT count(*) FROM trusted_devices d WHERE d.student_id=i.student_id AND d.epoch=i.epoch AND d.expires>?) AS devices
      FROM student_identity i LEFT JOIN class_invites v ON v.student_id=i.student_id WHERE ? IS NULL OR i.student_id=?`).bind(now,one,one).all()).results;
  let rows=await read();
  if(one!==null && !rows.length)h.deny('학생을 찾을 수 없습니다.',404);
  const stale=rows.filter(r=>(one!==null || !r.devices) && (!usable(r,now) || (one!==null && body.renew===true)));
  if(stale.length){
    await db.batch(stale.map(r=>db.prepare(`INSERT INTO class_invites(student_id,epoch,code,token,uses,tries,created,expires) VALUES(?,?,?,?,0,0,?,?)
      ON CONFLICT(student_id) DO UPDATE SET epoch=excluded.epoch,code=excluded.code,token=excluded.token,uses=0,tries=0,created=excluded.created,expires=excluded.expires`)
      .bind(r.student_id,r.epoch,newCode(),h.random(16),now,now+VALID)));
    rows=await read();
  }
  return h.json({invites:rows.map(r=>({studentId:r.student_id,devices:r.devices,...(usable(r,now)?{code:r.code,token:r.token,expires:new Date(r.expires).toISOString()}:{})}))});
}

async function join(req,db,body,h) {
  const now=Date.now(), ip=req.headers.get('CF-Connecting-IP')||'local';
  // 교실 전체가 같은 와이파이를 쓸 수 있어 넉넉히 두고, 코드 추측은 초대마다 센 횟수로 막는다.
  await h.limit(db,'join-ip/'+ip,120);
  let row;
  const select=`SELECT i.student_id,i.phone,i.epoch,v.token,v.code,json_extract(s.payload,'$.name') AS name FROM class_invites v
    JOIN student_identity i ON i.student_id=v.student_id AND i.epoch=v.epoch
    LEFT JOIN class_entries s ON s.kind='students' AND s.id=i.student_id`;
  if(body.token!==undefined){
    const token=String(body.token);
    if(!/^[0-9a-f]{32}$/.test(token))h.deny(EXPIRED,410);
    row=await db.prepare(select+' WHERE v.token=? AND v.expires>? AND v.uses<?').bind(token,now,MAX_DEVICES).first();
    if(!row)h.deny(EXPIRED,410);
    if(body.check===true)return h.json({status:'invited',name:row.name||'',code:row.code});
  }else{
    const phone=h.normalizePhone(body.phone), code=String(body.code??'').replace(/\s/g,'');
    if(!/^\d{6}$/.test(code))h.deny('가입 코드 6자리를 입력해 주세요.');
    // 비교하기 전에 횟수를 먼저 올려 동시에 여러 번 추측해도 한도를 넘지 못하게 한다.
    const counted=await db.prepare(`UPDATE class_invites SET tries=tries+1 WHERE tries<? AND expires>? AND uses<?
      AND student_id=(SELECT student_id FROM student_identity WHERE phone=? AND epoch=class_invites.epoch) RETURNING student_id,code,token`).bind(MAX_TRIES,now,MAX_DEVICES,phone).first();
    if(!counted || counted.code!==code)h.deny(INVALID,401,'INVITE_INVALID');
    row=await db.prepare(select+' WHERE v.token=?').bind(counted.token).first();
    if(!row)h.deny(INVALID,401,'INVITE_INVALID');
  }
  const extra=[
    db.prepare('UPDATE class_invites SET tries=0 WHERE token=?').bind(row.token),
    db.prepare("UPDATE device_enrollments SET status='consumed',verification_sid=NULL WHERE proof=? AND phone=?").bind(await h.digest(h.getCookie(req,'__Host-cn_enroll')),row.phone),
    db.prepare('UPDATE class_signup_clients SET linked_student_id=? WHERE proof=? AND phone=?').bind(row.student_id,await h.digest(h.getCookie(req,'__Host-cn_signup')),row.phone),
  ];
  const clearPending=h.cookie('__Host-cn_enroll','',0);
  // 이미 연결된 기기가 다시 누르면 기기 수를 쓰지 않고 로그인만 한다.
  const known=await h.digest(h.getCookie(req,'__Host-cn_device'));
  if(await db.prepare('SELECT 1 AS n FROM trusted_devices WHERE token=? AND student_id=? AND epoch=? AND expires>?').bind(known,row.student_id,row.epoch,now).first())
    return h.json({status:'ready'},200,[await h.startSession(db,'student',row,known,extra),clearPending]);
  const raw=h.random(32), device=await h.digest(raw);
  // 저장하는 순간에도 초대가 살아 있어야 한다. 아니면 student_id가 NULL이 되어 전체가 취소된다.
  const claim=db.prepare(`INSERT INTO trusted_devices(token,student_id,epoch,expires) VALUES(?,
    (SELECT i.student_id FROM class_invites v JOIN student_identity i ON i.student_id=v.student_id AND i.epoch=v.epoch WHERE v.token=? AND v.uses<? AND v.expires>?),?,?)`)
    .bind(device,row.token,MAX_DEVICES,now,row.epoch,now+180*DAY);
  const spend=db.prepare('UPDATE class_invites SET uses=uses+1 WHERE token=?').bind(row.token);
  let session;
  try{session=await h.startSession(db,'student',row,device,[claim,spend,...extra]);}
  catch(error){
    if(!await db.prepare(select+' WHERE v.token=? AND v.uses<?').bind(row.token,MAX_DEVICES).first())h.deny(EXPIRED,410);
    throw error;
  }
  return h.json({status:'ready'},200,[session,h.cookie('__Host-cn_device',raw,180*86400),clearPending]);
}
export async function handleInvite(req,db,api,body,helpers) {
  return api==='auth/join'?join(req,db,body,helpers):invites(req,db,body,helpers);
}
