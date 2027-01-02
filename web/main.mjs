import {mountTeacher} from './teacher.mjs';
import {mountStudent} from './student.mjs';
import {mountAuth} from './auth.mjs';
import {createDemoState,DEMO_STUDENT_ID} from './demo.mjs';
import {applyAction,applyScan,projectState,openWorkbook,kstDateTime,emptyState} from './domain.mjs';
import {WORKBOOKS} from './workbook.mjs';
import {workbookStats} from './workbook-stats.mjs';
import {demoLibrary,demoReads} from './demo-workbook.mjs';
import {addDemoTasks,demoCall,DEMO_BOOKS} from './demo-tasks.mjs';

const host=document.getElementById('app');
const params=new URL(location.href).searchParams;
const requested=params.get('view');
let stage=null, repaint=null, teardown=null, root=null, refreshBusy=false;
const demoKey='classnote-demo-6-'+kstDateTime().slice(0,10);
let example;
const demoPhotos=new Map();
function demoState(){
  if(example)return example;
  try {const saved=sessionStorage.getItem(demoKey); if(saved)example=JSON.parse(saved);}catch{}
  return example??=addDemoTasks(createDemoState());
}
/** PC 브라우저의 새 제출 알림창. 값을 주면 켜고 끄고, 없으면 켜져 있는지 알려 준다. */
function submitPopup(on){
  try{
    if(on!==undefined)localStorage.setItem('cn-submit-popup',on?'1':'');
    return localStorage.getItem('cn-submit-popup')==='1'&&'Notification' in window&&Notification.permission==='granted';
  }catch{return false;}
}
async function api(path,body) {
  let response;
  try {response=await fetch('/api/'+path,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',headers:body===undefined?{}:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});}
  catch {throw new Error('인터넷 연결을 확인한 뒤 다시 시도해 주세요.');}
  let payload;try{payload=await response.json();}catch{throw new Error('수업 서버에 연결할 수 없습니다. 다시 시도해 주세요.');}
  if(!response.ok)throw Object.assign(new Error(payload.error||'요청을 처리하지 못했습니다.'),{status:response.status,reason:payload.reason});
  return payload;
}
function reset(){
  teardown?.();teardown=null;repaint=null;stage=null;
  root=document.createElement('div');host.replaceChildren(root);
  statusBar('');
}
function statusBar(msg){
  let bar=document.getElementById('net-state');
  if(!bar){bar=document.createElement('div');bar.id='net-state';bar.setAttribute('role','status');document.body.append(bar);}
  bar.textContent=msg;
}
function setView(role,demo){
  const url=new URL(location.href);
  url.searchParams.set('view',role);
  if(demo)url.searchParams.set('demo','1');else url.searchParams.delete('demo');
  url.hash='';history.replaceState(null,'',url);window.scrollTo(0,0);
}
function showAuth(role,join='') {
  reset(); setView(role,false);
  const auth=mountAuth(root,{role,join,api,onPending:openPending,onDemo:()=>openDemo(role),onRole:other=>showAuth(other),onSuccess:async()=>{const payload=await api('state');await openLive(payload);}});teardown=typeof auth==='function'?auth:auth?.destroy;
}
function openPending(enrollment){
  const state=emptyState();state.students.push({id:'pending',name:'학생',school:'',grade:'',className:''});
  mount({actor:{role:'student',studentId:'pending'},state,version:0,pendingEnrollment:enrollment},false);
}
async function checkPending(ctx,silent=false){
  const result=await api('auth/enroll-status',{});
  if(stage!==ctx)return;
  if(result.status==='ready'){await openLive(await api('state'));return;}
  if(result.status==='none'){
    try{await openLive(await api('state'));return;}catch{}
  }
  if(!['unlinked','pending'].includes(result.status)){showAuth('student');return;}
  const changed=ctx.pendingEnrollment?.status!==result.status;
  ctx.pendingEnrollment=result;if(changed)repaint?.();
  if(!silent){statusBar('수업 기록 연결을 기다리고 있습니다.');setTimeout(()=>{if(stage===ctx)statusBar('');},2800);}
}
function openDemo(role,keepHash=false){
  if(!keepHash)setView(role,true);
  const actor=role==='teacher'?{role}:{role:'student',studentId:DEMO_STUDENT_ID};
  mount({actor,state:projectState(demoState(),actor),version:0},true);
}
async function openLive(data){
  let enrollments=[];
  if(data.actor.role==='teacher')enrollments=(await api('auth/enroll-list',{})).requests;
  mount(data,false,enrollments);
}
function applyPayload(ctx,data) {
  if(stage!==ctx || data.version<ctx.version)return;
  ctx.state=data.state;ctx.version=data.version;
}
async function getEnrollments(ctx){
  if(ctx.demo || ctx.actor.role!=='teacher')return;
  ctx.enrollments=(await api('auth/enroll-list',{})).requests;
}
function mount(payload,demo,requests=[]){
  reset();
  const ctx={...payload,demo,enrollments:requests,api,embedChat:params.get('chat')==='1'&&payload.actor.role==='student',
    embedWorkbook:payload.actor.role==='student'&&!payload.pendingEnrollment?demo&&params.get('workbook')==='demo'?payload.state.assignments.find(a=>a.workbook?.stage==='check')?.id||'':params.get('workbook')||'':'',workbooks:demo?DEMO_BOOKS:WORKBOOKS,
    async openWorkbook(body){return demo?{photo:true,...structuredClone(openWorkbook(demoState(),ctx.actor,body,demoLibrary))}:api('workbook/open',body);},
    // 과제·단어시험·단어장·추가문항 파일. 저장 결과에 새 상태가 함께 오면 화면 상태도 바꾼다.
    async call(path,body){
      if(demo){
        const raw=structuredClone(demoState()),result=await demoCall(raw,ctx.actor,path,body,demoPhotos);
        if(result.changed){example=raw;try{sessionStorage.setItem(demoKey,JSON.stringify(raw));}catch{}ctx.state=projectState(raw,ctx.actor);}
        return result.data;
      }
      const data=await api(path,body);if(data.state)applyPayload(ctx,data);return data;
    },
    async reload(){if(!demo)applyPayload(ctx,await api('state'));},
    async workbookStats(body){return demo?structuredClone(workbookStats(demoState(),ctx.actor,body,demoLibrary)):api('workbook/stats',body);},
    submitPopup,
    // 체험에서는 사진을 어디에도 보내지 않고 정해 둔 예시 답을 읽은 것처럼 보여 준다.
    async scanWorkbook(body){
      if(!demo)return api('workbook/scan',body);
      await new Promise(done=>setTimeout(done,1500));
      const raw=structuredClone(demoState()),book=openWorkbook(raw,ctx.actor,body,demoLibrary).book;
      const row=applyScan(raw,ctx.actor,{assignmentId:body.assignmentId,page:1,reads:demoReads(book.questions)},Date.now(),demoLibrary);
      example=raw;try{sessionStorage.setItem(demoKey,JSON.stringify(raw));}catch{}
      demoPhotos.set(body.assignmentId+'/'+ctx.actor.studentId,'data:image/jpeg;base64,'+body.photo);
      return {page:1,pages:row.scan.pages,answers:row.answers,unsure:row.scan.unsure};
    },
    async workbookPhoto(body){
      if(!demo)return api('workbook/photo',body);
      const photo=demoPhotos.get(body.assignmentId+'/'+body.studentId);
      if(!photo)throw new Error('체험 사진은 새로고침하면 사라집니다.');
      return {photo};
    },
    async requestLink(){
        const result=await api('auth/enroll',{phone:ctx.pendingEnrollment.phone});
        if(result.status==='ready'){await openLive(await api('state'));return;}
        if(result.status==='sms'){showAuth('student');return;}
        ctx.pendingEnrollment=result;repaint?.();return result;
    },
    async checkEnrollment(){await checkPending(ctx);},
    async act(action){
      if(ctx.pendingEnrollment)throw new Error('본인 확인 후 수업 기록을 이용할 수 있습니다.');
      if(demo){
        const raw=structuredClone(demoState());
        const res=applyAction(raw,ctx.actor,action,Date.now(),demoLibrary);
        example=raw;
        try{sessionStorage.setItem(demoKey,JSON.stringify(raw));}catch{}
        ctx.lastResult={id:res.id};ctx.state=projectState(raw,ctx.actor);return ctx.state;
      }
      const data=await api('action',action);
      ctx.lastResult=data.result;applyPayload(ctx,data);
      if(action.type==='student.save')await getEnrollments(ctx);
      return ctx.state;
    },
    async approveEnrollment(id,studentId){
      if(demo)throw new Error('실제 수업 관리에서 가입 기기를 확인할 수 있습니다.');
      const r=ctx.enrollments.find(e=>e.id===id);
      studentId ||= ctx.state.students.find(s=>s.phone===r?.phone)?.id;
      await api('auth/enroll-approve',{id,studentId});await getEnrollments(ctx);
    },
    async invites(body={}){
      if(demo)throw new Error('실제 수업 관리에서 학생을 초대할 수 있습니다.');
      return (await api('auth/invites',body)).invites;
    },
    async denyEnrollment(id){
      await api('auth/enroll-deny',{id});await getEnrollments(ctx);
    },
    async logout(){try{if(!demo)await api('auth/logout',{});showAuth(ctx.actor.role);}catch(e){statusBar(e.message);}},
    async forgetDevice(){try{await api('auth/forget',{});showAuth('student');}catch(e){statusBar(e.message);}},
    switchRole(){openDemo(ctx.actor.role==='teacher'?'student':'teacher');},
    enterLive(){showAuth(ctx.actor.role);}
  };
  stage=ctx;
  const hook=(ctx.actor.role==='teacher'?mountTeacher:mountStudent)(root,ctx);
  repaint=typeof hook==='function'?hook:hook?.repaint;
  teardown=hook?.destroy||root.__ctUnmount||root._stCleanup||null;
}
async function refresh(){
  const ctx=stage;
  if(!ctx || ctx.demo||ctx.embedChat||ctx.embedWorkbook||refreshBusy)return;
  // 가려진 창은 쉬게 두되, 선생님이 제출 알림창을 켰으면 계속 확인한다.
  if(document.hidden&&!(ctx.actor.role==='teacher'&&submitPopup()))return;
  refreshBusy=true;
  try{
    if(ctx.pendingEnrollment){await checkPending(ctx,true);return;}
    const [data,reqs]=await Promise.all([api('state?since='+ctx.version),ctx.actor.role==='teacher'?api('auth/enroll-list',{}):Promise.resolve(null)]);
    if(stage!==ctx)return;
    if(data.actor.role!==ctx.actor.role || data.actor.studentId!==ctx.actor.studentId){await openLive(data.unchanged?await api('state'):data);return;}
    const changed=data.version!==ctx.version || (reqs&&JSON.stringify(ctx.enrollments)!==JSON.stringify(reqs.requests));
    if(!data.unchanged)applyPayload(ctx,data);
    if(reqs)ctx.enrollments=reqs.requests;
    statusBar('');
    if(changed || ctx.lastMinute!==kstDateTime())repaint?.();
    ctx.lastMinute=kstDateTime();
  }catch(e){
    if(stage===ctx){if(e.status===401)showAuth(ctx.actor.role);else statusBar('연결을 다시 확인하고 있습니다.');}
  }finally{refreshBusy=false;}
}
window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);setInterval(refresh,8000);
async function boot(){
  // 선생님이 보낸 가입 초대 링크. 비밀값이 서버 기록에 남지 않도록 # 뒤에 둔다.
  const invite=/^#join=([0-9a-f]{32})$/.exec(location.hash)?.[1];
  if(invite){showAuth('student',invite);return;}
  if(params.get('demo')==='1'){openDemo(requested==='student'?'student':'teacher',true);return;}
  let data=null;
  try{data=await api('state');}catch(e){
    if(e.status!==401 && requested){showAuth(requested==='student'?'student':'teacher');statusBar(e.message);return;}
  }
  if(data&&(!requested||requested===data.actor.role)){try{await openLive(data);}catch(e){showAuth(data.actor.role);statusBar(e.message);}return;}
  if(requested==='student'||requested==='teacher')showAuth(requested);else openDemo('teacher',true);
}
boot();
