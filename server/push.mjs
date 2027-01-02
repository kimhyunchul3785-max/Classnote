// 학생이 제출하면 선생님 휴대폰으로 보내는 푸시. Android는 FCM HTTP v1, iPhone·iPad는 APNs로 바로 보낸다.
// 비밀값: FCM_SERVICE_ACCOUNT(서비스 계정 JSON 전체), APNS_KEY(.p8 내용), APNS_KEY_ID, APNS_TEAM_ID.
// 한쪽 비밀값만 있으면 그쪽 휴대폰만 울린다. 알림에는 학생 이름과 과제 이름만 넣고 점수와 답은 넣지 않는다.
const TOPIC='kr.chaenglish.student',MINUTE=60000,DAY=86400000;
const KEEP_DEVICE=60*DAY;   // 이 기간 동안 선생님이 앱을 열지 않은 휴대폰에는 더 보내지 않는다.
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const utf8=new TextEncoder();
const base64url=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
/** PEM을 붙여 넣을 때 줄바꿈이 빠지거나 \n 글자로 바뀌어도 읽는다. */
const pemBytes=pem=>Uint8Array.from(atob(String(pem).replace(/-----[^-]+-----/g,'').replace(/\\n/g,'').replace(/[^A-Za-z0-9+/=]/g,'')),c=>c.charCodeAt(0));
async function signed(header,claims,pem,algorithm){
  const key=await crypto.subtle.importKey('pkcs8',pemBytes(pem),algorithm,false,['sign']);
  const body=base64url(utf8.encode(JSON.stringify(header)))+'.'+base64url(utf8.encode(JSON.stringify(claims)));
  return body+'.'+base64url(await crypto.subtle.sign(algorithm,key,utf8.encode(body)));
}
// 인증 토큰은 40분 동안 다시 쓴다(FCM은 1시간 유효, APNs는 20분 안에 새로 만들지 않고 1시간을 넘기지 않아야 한다).
const kept=new Map();
async function reuse(id,make){
  const old=kept.get(id);
  if(old&&old.until>Date.now())return old.value;
  const value=await make();
  kept.set(id,{value,until:Date.now()+40*MINUTE});
  return value;
}
function account(env){
  if(!env.FCM_SERVICE_ACCOUNT)return null;
  try{const a=JSON.parse(env.FCM_SERVICE_ACCOUNT);return a.project_id&&a.client_email&&a.private_key?a:null;}catch{return null;}
}
const apple=env=>env.APNS_KEY&&env.APNS_KEY_ID&&env.APNS_TEAM_ID?{key:env.APNS_KEY,id:String(env.APNS_KEY_ID).trim(),team:String(env.APNS_TEAM_ID).trim()}:null;
const post=(url,init)=>fetch(url,{method:'POST',signal:AbortSignal.timeout(8000),...init});

async function sendAndroid(env,token,note){
  const a=account(env);
  if(!a)return {ok:false,reason:'NOT_CONFIGURED'};
  const access=await reuse('fcm/'+a.client_email+a.private_key_id,async()=>{
    const now=Math.floor(Date.now()/1000);
    const assertion=await signed({alg:'RS256',typ:'JWT'},{iss:a.client_email,scope:'https://www.googleapis.com/auth/firebase.messaging',aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+3600},a.private_key,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'});
    const r=await post((env.FCM_TOKEN_URL||'https://oauth2.googleapis.com/token'),{headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion})});
    if(!r.ok)throw new Error('FCM sign-in '+r.status);
    return (await r.json()).access_token;
  });
  const r=await post((env.FCM_BASE_URL||'https://fcm.googleapis.com')+'/v1/projects/'+encodeURIComponent(a.project_id)+'/messages:send',{headers:{Authorization:'Bearer '+access,'Content-Type':'application/json'},
    body:JSON.stringify({message:{token,notification:{title:note.title,body:note.body},android:{priority:'HIGH',ttl:'86400s',notification:{channel_id:'submits',tag:note.id}}}})});
  if(r.ok)return {ok:true};
  const error=(await r.json().catch(()=>null))?.error,code=error?.details?.find(d=>d.errorCode)?.errorCode||error?.status||String(r.status);
  return {ok:false,reason:code,gone:code==='UNREGISTERED'};
}
async function sendApple(env,token,note){
  const a=apple(env);
  if(!a)return {ok:false,reason:'NOT_CONFIGURED'};
  const jwt=await reuse('apns/'+a.team+a.id,()=>signed({alg:'ES256',kid:a.id},{iss:a.team,iat:Math.floor(Date.now()/1000)},a.key,{name:'ECDSA',namedCurve:'P-256',hash:'SHA-256'}));
  const r=await post((env.APNS_BASE_URL||'https://api.push.apple.com')+'/3/device/'+token,{headers:{authorization:'bearer '+jwt,'apns-topic':TOPIC,'apns-push-type':'alert','apns-priority':'10','apns-expiration':String(Math.floor(Date.now()/1000)+86400),'apns-collapse-id':note.id.slice(0,64)},
    body:JSON.stringify({aps:{alert:{title:note.title,body:note.body},sound:'default','thread-id':'submits'}})});
  if(r.ok)return {ok:true};
  const reason=(await r.json().catch(()=>null))?.reason||String(r.status);
  return {ok:false,reason,gone:r.status===410||['BadDeviceToken','DeviceTokenNotForTopic'].includes(reason)};
}
async function deliver(db,env,row,note){
  let result;
  try{result=await (row.platform==='ios'?sendApple:sendAndroid)(env,row.token,note);}
  catch(error){result={ok:false,reason:error.name==='TimeoutError'?'TIMEOUT':error.message||'FAILED'};}
  if(result.gone)await db.prepare('DELETE FROM class_push_devices WHERE token=?').bind(row.token).run();
  if(!result.ok)console.error('Push not delivered',row.platform,result.reason);
  return result;
}
/** 제출이 저장된 뒤에 부른다. 실패해도 학생의 제출에는 영향을 주지 않는다. saved = mutate()의 결과 */
export async function pushSubmission(db,env,saved){
  try{
    if(!account(env)&&!apple(env))return;
    const {results}=await db.prepare('SELECT token,platform FROM class_push_devices WHERE seen>?').bind(Date.now()-KEEP_DEVICE).all();
    if(!results.length)return;
    const record=saved.state.records.find(r=>r.id===saved.result.id),task=saved.state.assignments.find(a=>a.id===record?.assignmentId);
    if(!task)return;
    const note={id:record.id,title:'새 제출',body:saved.state.students[0].name+' 학생 · '+task.title};
    await Promise.all(results.map(row=>deliver(db,env,row,note)));
  }catch(error){console.error('Push failed',error.name);}
}

const validToken=(platform,token)=>typeof token==='string'&&(platform==='ios'?/^[0-9a-f]{64,200}$/i:/^[\w:.-]{20,4096}$/).test(token)&&['ios','android'].includes(platform);
const WHY={NOT_CONFIGURED:'서버에 푸시 키가 아직 등록되지 않았습니다.',TIMEOUT:'푸시 서버가 응답하지 않습니다. 잠시 후 다시 시도해 주세요.'};
/**
 * 선생님의 알림 받을 휴대폰. push/status, push/on {platform,token}, push/off {token}|{all:true}, push/test {token}
 * 로그아웃하면 그 로그인으로 켠 휴대폰도 함께 지워진다(auth/logout).
 */
export async function handlePush(db,env,auth,api,body){
  if(auth.actor.role!=='teacher')throw fail('선생님만 사용할 수 있습니다.',403);
  const token=body.token;
  if(api==='push/on'){
    if(!validToken(body.platform,token))throw fail('이 휴대폰의 알림 정보를 확인하지 못했습니다.');
    await db.prepare('INSERT INTO class_push_devices(token,platform,session,seen) VALUES(?,?,?,?) ON CONFLICT(token) DO UPDATE SET platform=excluded.platform,session=excluded.session,seen=excluded.seen').bind(token,body.platform,auth.token,Date.now()).run();
    await db.prepare('DELETE FROM class_push_devices WHERE seen<=?').bind(Date.now()-KEEP_DEVICE).run();
  }else if(api==='push/off'){
    await (body.all===true?db.prepare('DELETE FROM class_push_devices'):db.prepare('DELETE FROM class_push_devices WHERE token=?').bind(String(token??''))).run();
  }else if(api==='push/test'){
    const row=await db.prepare('SELECT token,platform FROM class_push_devices WHERE token=?').bind(String(token??'')).first();
    if(!row)throw fail('이 휴대폰의 알림을 먼저 켜 주세요.',404);
    const result=await deliver(db,env,row,{id:'test',title:'알림 시험',body:'학생이 제출하면 이렇게 알려 드립니다.'});
    if(!result.ok)throw fail(WHY[result.reason]||'알림을 보내지 못했습니다. ('+result.reason+')',502);
  }else if(api!=='push/status')throw fail('페이지를 찾을 수 없습니다.',404);
  const {results}=await db.prepare('SELECT platform,COUNT(*) AS n FROM class_push_devices WHERE seen>? GROUP BY platform').bind(Date.now()-KEEP_DEVICE).all();
  const count=p=>results.find(r=>r.platform===p)?.n||0;
  return {ready:{android:Boolean(account(env)),ios:Boolean(apple(env))},devices:{android:count('android'),ios:count('ios')}};
}
