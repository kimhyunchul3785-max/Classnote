import { occurrences, nextLesson, kstDateTime } from '/domain.mjs';
import { createChat, mountChat } from '/chat.mjs';
import { mountWorkbook } from '/workbook-view.mjs';
import { mountTask } from '/tasks-view.mjs';
import { isTask } from '/tasks.mjs';

const navItems = [
  ['today','오늘','home'],['schedule','수업 일정','calendar'],['tasks','과제','book'],
  ['clinic','클리닉','clinic']
];
const drawings = {
  brand:'<path d="M3 5.5c3.7-.8 6.3.2 9 2.3 2.7-2.1 5.3-3.1 9-2.3v13c-3.6-.7-6.4.1-9 2-2.6-1.9-5.4-2.7-9-2zM12 8v12"/>',
  home:'<path d="m3 10 9-7 9 7v10H15v-6H9v6H3z"/>',
  calendar:'<rect x="3.5" y="5" width="17" height="16" rx="2.5"/><path d="M7.5 3v4M16.5 3v4M4 10h16M8 14h2m3 0h2"/>',
  book:'<path d="M6 3.5h11a2 2 0 0 1 2 2V21H6a2.5 2.5 0 0 1-2.5-2.5V6A2.5 2.5 0 0 1 6 3.5ZM4 17.5h15M8 8h7m-7 3h5"/>',
  word:'<path d="M3.5 19 8.5 5l5 14M5.2 14.5h6.6"/><path d="M16 9.5h5M18.5 7v5"/>',
  clinic:'<path d="M7 3.5h10a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-5l-6 4v-4a3 3 0 0 1-2-3v-8a3 3 0 0 1 3-3Z"/><path d="M8 8h8m-8 4h5"/>',
  user:'<circle cx="12" cy="8.5" r="3.5"/><path d="M4 20a8 8 0 0 1 16 0"/>',
  time:'<circle cx="12" cy="12" r="8.5"/><path d="M12 6.5V12l3.5 2"/>',
  place:'<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.3"/>',
  chevron:'<path d="m9 6 6 6-6 6"/>', left:'<path d="m15 6-6 6 6 6"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>', sheet:'<path d="M5 3h10l4 4v14H5zM14 3v5h5M8 12h8m-8 4h6"/>',
  pencil:'<path d="M5 15.5 15.6 4.9a2.4 2.4 0 0 1 3.4 3.4L8.4 18.9 4 20zM13.8 6.7l3.4 3.4"/>',
  check:'<path d="m4.5 12.5 5 5 10-11"/>',
  ask:'<path d="M12 20.5a8.5 8.5 0 1 0-7.6-4.7L3.5 20.5l4.8-.9A8.5 8.5 0 0 0 12 20.5Z"/><path d="M9.8 9.6a2.3 2.3 0 1 1 3 2.2c-.5.2-.8.6-.8 1.1v.4M12 16.2v.1"/>'
};
const icon = name => '<svg class="st-icon" aria-hidden="true" viewBox="0 0 24 24">'+(drawings[name]||'')+'</svg>';
const esc = value => String(value ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const isoDay = date => date.toISOString().slice(0,10);
const atUTC = date => new Date(date+'T12:00:00Z');
const shiftDay = (day,delta) => { const d=atUTC(day); d.setUTCDate(d.getUTCDate()+delta); return isoDay(d); };
const weekOf = day => shiftDay(day,-((atUTC(day).getUTCDay()+6)%7));
const kstNow = () => kstDateTime();
const shortDay = day => { const d=atUTC(day); return (d.getUTCMonth()+1)+'월 '+d.getUTCDate()+'일'; };
const longDay = day => shortDay(day)+' ('+'일월화수목금토'[atUTC(day).getUTCDay()]+')';
const readable = dt => dt ? shortDay(dt.slice(0,10))+' '+dt.slice(11,16) : '';
const phoneLabel = number => String(number || '').replace(/^(01\d)(\d{3,4})(\d{4})$/, '$1-$2-$3');
const nfmt = value => Number(value).toLocaleString('ko-KR',{maximumFractionDigits:1});
const absoluteDate = dt => { if (!dt) return ''; const d=new Date(dt); return Number.isNaN(+d)?dt:d.toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}); };
const KINDS={online:'앱 제출',paper:'종이 과제',exam:'시험'};
const kindOf=a=>a.workbook?.stage==='check'?'과제':a.workbook?.stage==='words'?'단어시험':a.workbook?(a.workbook.stage==='extra'?'추가문항':'워크북'):KINDS[a.kind];
const statusChip = (name,tone='quiet') => '<span class="st-chip '+tone+'">'+esc(name)+'</span>';
const action = (key,label,cls='',id='') => '<button type="button" class="st-btn '+cls+'" data-act="'+key+'" data-id="'+esc(id)+'">'+label+'</button>';
const tinyAction = (key,label,id='') => '<button type="button" class="st-tinyaction" data-act="'+key+'" data-id="'+esc(id)+'">'+esc(label)+icon('chevron')+'</button>';
const periodBtn = (key,label,i) => '<button type="button" class="st-iconbtn" data-act="'+key+'" aria-label="'+label+'">'+icon(i)+'</button>';
const empty = message => '<p class="st-empty">'+esc(message)+'</p>';
const sortSlot = (a,b) => (a.date+a.start).localeCompare(b.date+b.start)||a.id.localeCompare(b.id);
const hasScore = record => Boolean(record?.published && record.score !== null && record.score !== undefined);
const scoreText = (a,r) => hasScore(r) ? nfmt(r.score)+' / '+nfmt(a.maxScore)+'점' : r?'미채점':'기록 없음';
const taskStatus = (a,r,now=kstNow()) => {
  if(a.kind==='exam') return hasScore(r)?['점수 공개','done']:r?['미채점','quiet']:(a.due<=now?['기록 없음','quiet']:['예정','quiet']);
  if(r?.completed) return ['완료','done'];
  if(a.due<=now) return ['미완료','late'];
  return ['마감 전','pending'];
};
const row = ({id,key,title,sub,right='',glyph}) => '<li><button class="st-row" type="button" data-act="'+key+'" data-id="'+esc(id)+'">'+(glyph?'<span class="st-rowglyph">'+icon(glyph)+'</span>':'')+'<span class="st-row-body"><span class="st-row-title">'+esc(title)+'</span><span class="st-row-sub">'+esc(sub)+'</span></span>'+right+'</button></li>';

export function mountStudent(root,ctx){
  let page='today';
  let day=kstNow().slice(0,10);
  let taskFilter='pending', clinicFilter='mine';
  let dialog=null, busy=false, notice='';
  let chat=null, chatView=null, unread=0, unreadAt=0, unreadTimer=null;
  let book=null;
  if(ctx.embedChat)page='chat';
  if(ctx.embedWorkbook)page='workbook';
  const mountToken=Symbol('student workspace');
  root._stMountToken=mountToken;
  // When the application changes role, its root persists. Release the previous
  // student listeners when the same node is used for another student mount.
  root._stCleanup?.();
  const isPendingEnrollment=()=>!!ctx.pendingEnrollment;
  const unlinkedState={students:[{id:'pending',name:'학생',school:'',grade:'',className:''}],lessons:[],assignments:[],records:[],slots:[],bookings:[]};
  const state=()=>isPendingEnrollment()?unlinkedState:ctx.state;
  const pupil=()=>state().students.find(s=>s.id===ctx.actor.studentId)||state().students[0];
  const records=()=>new Map(state().records.map(r=>[r.assignmentId,r]));
  const slotById=id=>state().slots.find(s=>s.id===id);
  const getBooking=id=>state().bookings.find(b=>b.id===id);
  const getTask=id=>state().assignments.find(a=>a.id===id);
  const activeBookings=()=>state().bookings.filter(b=>b.status!=='cancelled');
  const ownRecords=()=>{const byAssignment=records();return state().assignments.map(a=>({a,r:byAssignment.get(a.id)}));};
  const slotTitle=s=>longDay(s.date)+' '+s.start+'–'+s.end;
  const slotSummary=s=>slotTitle(s)+' · '+s.place;
  const futureSlot=s=>s.date+'T'+s.start>kstNow();
  const canChange=s=>futureSlot(s)&&s.changeUntil>kstNow();
  function availableSlots(exclude=''){
    const active=activeBookings().filter(b=>b.id!==exclude);
    const current=getBooking(exclude)?.slotId;
    return state().slots.filter(s=>futureSlot(s)&&s.remaining>0&&s.id!==current&&!active.some(b=>b.slotId===s.id)).sort(sortSlot);
  }
  const glyphOf=a=>a.workbook?.stage==='words'?'word':a.kind==='online'?'sheet':'pencil';
  // 단어시험은 맞힌 개수, 과제는 표시한 문항 수를 목록에서 바로 보여 준다.
  const outcome=(a,r)=>!r?.submittedAt&&!hasScore(r)?'':r.check?r.submission:r.result?r.result.correct+' / '+r.result.total+' 정답':hasScore(r)?scoreText(a,r):'';
  function assignmentRow(a,r){
    const [label,tone]=taskStatus(a,r);
    return row({id:a.id,key:'task',title:a.title,sub:[kindOf(a),readable(a.due)+' 마감',outcome(a,r)].filter(Boolean).join(' · '),right:statusChip(label,tone),glyph:glyphOf(a)});
  }
  function enrollmentPanel(){
    const enroll=ctx.pendingEnrollment;
    if(!enroll)return '';
    const unlinked=enroll.status==='unlinked';
    let expires='';
    if(enroll.expires){
      const d=new Date(enroll.expires);
      if(!Number.isNaN(+d)) expires=absoluteDate(d);
    }
    return '<section class="st-enroll" aria-label="학생 계정 연결"><div><strong>'+ (unlinked?'휴대폰 번호로 가입했어요.':'수업 기록 연결을 기다리고 있어요.')+'</strong><p>'+(unlinked?'선생님이 등록한 일정과 과제를 보려면 수업 기록 연결을 신청하세요.':'선생님이 본인 확인을 마치면 미리 등록한 수업과 과제가 표시돼요.')+'</p>'+
      (enroll.phrase?'<p class="st-enroll-code">선생님께 보여줄 확인 문구 <b>'+esc(enroll.phrase)+'</b></p>':'')+
      (expires?'<p class="st-hint">확인 기한 '+esc(expires)+'</p>':'')+'</div>'+
      (unlinked?action('requestLink','수업 기록 연결 신청','soft'):action('checkEnrollment','연결 상태 확인'))+'</section>';
  }
  async function enrollmentAction(key){
    if(!isPendingEnrollment())return;
    busy=true;
    const source=dialog?.open?dialog:root;
    const controls=[...source.querySelectorAll('[data-act="'+key+'"]')];
    controls.forEach(b=>b.disabled=true);
    try {
      const response=await (key==='requestLink'?ctx.requestLink():ctx.checkEnrollment());
      if(!root.isConnected||root._stMountToken!==mountToken||!root.querySelector('.st-app'))return;
      if(typeof response==='string')notice=response;
      else if(ctx.pendingEnrollment)notice=ctx.pendingEnrollment.status==='unlinked'?'아직 연결된 수업 기록이 없어요.':key==='requestLink'?'수업 기록 연결을 신청했어요.':'선생님의 확인을 기다리고 있어요.';
      dismiss();
    } catch(error) {
      if(!root.isConnected||root._stMountToken!==mountToken)return;
      if(dialog?.open)dialog.querySelector('.st-error').textContent=error?.message||'연결 상태를 확인할 수 없어요.';
      else{notice=error?.message||'연결 상태를 확인할 수 없어요.';repaint();}
    } finally {
      busy=false;controls.forEach(b=>b.disabled=false);
    }
  }
  function homeworkTile({a,r},today){
    const date=a.due.slice(0,10);
    const [status,tone]=taskStatus(a,r);
    const dueDay=date===today?'오늘':date===shiftDay(today,1)?'내일':Number(date.slice(5,7))+'.'+Number(date.slice(-2))+'.';
    const glyph=glyphOf(a);
    return '<li><button type="button" class="st-tasktile" data-act="task" data-id="'+esc(a.id)+'" aria-label="'+esc(a.title+' · '+status+' · '+readable(a.due)+' 마감')+'">'+
      '<span class="st-tiletop">'+icon(glyph)+(tone==='late'?statusChip('미완료','late'):'')+'</span>'+
      '<span class="st-tiletext"><strong>'+esc(a.title)+'</strong><small>'+esc(dueDay+' '+a.due.slice(11,16))+'</small></span></button></li>';
  }
  function home(){
    const today=kstNow().slice(0,10);
    const next=nextLesson(state(),pupil().id);
    const pending=ownRecords().filter(({a,r})=>a.kind!=='exam'&&!r?.completed).sort((x,y)=>x.a.due.localeCompare(y.a.due));
    const clinic=activeBookings().map(b=>({b,s:slotById(b.slotId)})).filter(x=>x.s&&futureSlot(x.s)).sort((a,b)=>sortSlot(a.s,b.s))[0];
    const lessonDetails=next?
      '<h2>'+esc(next.title)+'</h2><p class="st-herotime">'+longDay(next.date)+'<span aria-hidden="true"> · </span>'+esc(next.start)+'–'+esc(next.end)+'</p><p class="st-heroplace">'+icon('place')+esc(next.place)+'</p>':
      '<h2>예정된 수업이 없어요</h2>';
    const hero='<section class="st-hero"><div class="st-herocopy"><div class="st-herolabel">'+icon('calendar')+'다음 수업</div>'+lessonDetails+
      '<button type="button" class="st-herolink" data-act="viewSchedule" data-id="'+(next?esc(next.date):today)+'">수업 일정 보기'+icon('chevron')+'</button></div></section>';
    const homework='<section class="st-homework"><div class="st-cardhead"><h2>해야 할 과제 <span class="st-count">'+pending.length+'</span></h2>'+tinyAction('goto','전체 보기','tasks')+'</div>'+
      (pending.length?'<ul class="st-taskgrid">'+pending.slice(0,3).map(item=>homeworkTile(item,today)).join('')+'</ul>':'<div class="st-card">'+empty('남은 과제가 없어요.')+'</div>')+'</section>';
    const booking='<section class="st-home-clinic st-card"><div class="st-cardhead"><h2>내 클리닉</h2>'+tinyAction('goto','예약 관리','clinic')+'</div>'+
      (clinic?'<div class="st-clinic-summary"><span class="st-clinicicon">'+icon('clinic')+'</span><div><strong>'+slotTitle(clinic.s)+'</strong><span class="st-meta">'+esc(clinic.s.place)+' · '+(clinic.b.status==='confirmed'?'확정':'확정 대기')+'</span></div></div>':empty('예정된 클리닉이 없어요.'))+'</section>';
    return '<div class="st-title st-todaytitle"><div><h1>오늘</h1><p class="st-subtitle">'+longDay(today)+(isPendingEnrollment()?'':' · '+esc(pupil().name)+' 학생')+'</p></div></div>'+
      enrollmentPanel()+hero+'<div class="st-homelayout"><div class="st-homeprimary">'+homework+askCard()+'</div><div class="st-homeside">'+booking+'</div></div>';
  }
  function askCard(){
    if(isPendingEnrollment())return '';
    return '<section class="st-ask"><button type="button" class="st-askrow" data-act="chat"><span class="st-askicon">'+icon('ask')+'</span><span class="st-row-body"><span class="st-row-title">선생님께 질문하기</span><span class="st-row-sub">'+(unread?'새 답장 '+unread+'개가 있어요':'모르는 문제, 과제 범위 무엇이든 물어보세요')+'</span></span>'+(unread?'<em class="st-askbadge">'+unread+'</em>':icon('chevron'))+'</button></section>';
  }
  function chatPage(){
    return ctx.embedChat?'':'<div class="st-title"><div><h1>질문하기</h1><p class="st-subtitle">수업·과제 궁금한 점을 선생님께 바로 물어보세요</p></div></div>';
  }
  function openChat(){
    if(isPendingEnrollment()){notice='본인 확인을 마치면 선생님께 질문할 수 있어요.';if(!ctx.embedChat)page='today';repaint();return;}
    if(!chat){
      chat=createChat({api:ctx.api,demo:ctx.demo,role:'student'});
      chatView=mountChat(document.createElement('div'),chat,{role:'student',demo:ctx.demo,embedded:ctx.embedChat});
    }
    unread=0;notice='';page='chat';repaint();window.scrollTo(0,0);
  }
  // 워크북은 입력 중인 답을 지키기 위해 새 상태가 와도 화면을 다시 그리지 않는다.
  function openBook(id){
    dismiss(false);book?.destroy();notice='';page='workbook';
    if(isTask(getTask(id)))book=mountTask(document.createElement('div'),id,{studentId:pupil().id,embedded:!!ctx.embedWorkbook,state,call:ctx.call,act:ctx.act,reload:ctx.reload,onClose:()=>navigate('tasks')});
    else book=mountWorkbook(document.createElement('div'),id,{studentId:pupil().id,embedded:!!ctx.embedWorkbook,open:ctx.openWorkbook,act:ctx.act,scan:ctx.scanWorkbook,onClose:()=>navigate('tasks')});
    repaint();window.scrollTo(0,0);
  }
  function closeBook(){book?.save();book?.destroy();book=null;}
  function closeChat(){
    chatView?.destroy();chat?.close();chat=null;chatView=null;
  }
  async function pollUnread(force=false){
    if(ctx.demo||ctx.embedChat||isPendingEnrollment()||chat||!ctx.api||document.hidden)return;
    if(!force&&Date.now()-unreadAt<60000)return;
    unreadAt=Date.now();
    try{
      const r=await ctx.api('chat/unread',{});
      const next=r.enabled?r.unread:0;
      if(next!==unread&&root._stMountToken===mountToken){unread=next;if(!root.querySelector('input:focus,textarea:focus'))repaint();}
    }catch{}
  }
  function schedule(){
    const start=weekOf(day),end=shiftDay(start,6);
    const nowday=kstNow().slice(0,10);
    const week=occurrences(state(),start,end,pupil().id);
    const buttons=Array.from({length:7},(_,i)=>{
      const date=shiftDay(start,i), active=date===day;
      return '<button type="button" class="st-day'+(date===nowday?' is-today':'')+(week.some(o=>o.date===date)?' has-items':'')+'" data-act="day" data-id="'+date+'" aria-pressed="'+active+'" aria-label="'+longDay(date)+'"><small>'+'월화수목금토일'[i]+'</small><strong>'+Number(date.slice(-2))+'</strong><i></i></button>';
    }).join('');
    const chosen=week.filter(o=>o.date===day).sort((a,b)=>a.start.localeCompare(b.start));
    return '<div class="st-title"><div><h1>수업 일정</h1><p class="st-subtitle">'+(pupil().className?esc(pupil().className)+' · ':'')+'개인 수업 포함 · 한국 시간</p></div></div><div class="st-content">'+
      '<section class="st-card"><div class="st-period"><strong>'+Number(start.slice(5,7))+'월 '+Number(start.slice(-2))+'일 – '+(start.slice(5,7)!==end.slice(5,7)?Number(end.slice(5,7))+'월 ':'')+Number(end.slice(-2))+'일</strong><div class="st-range">'+periodBtn('prevWeek','이전 주','left')+periodBtn('nextWeek','다음 주','chevron')+'</div></div><div class="st-week">'+buttons+'</div></section>'+
      '<section class="st-group"><div class="st-cardhead"><h2>'+longDay(day)+'</h2><input type="date" class="st-dateinput" value="'+day+'" aria-label="날짜 선택" data-pick="day"></div><div class="st-card">'+
      (chosen.length?chosen.map(o=>'<article class="st-session"><div class="time">'+esc(o.start)+'<small>'+esc(o.end)+'</small></div><div><strong>'+esc(o.title)+'</strong><span class="st-meta">'+icon('place')+' '+esc(o.place)+' · '+(o.targetType==='student'?'개인 수업':'반 수업')+'</span>'+(o.originalDate!==o.date?'<span class="st-meta">'+shortDay(o.originalDate)+'에서 변경</span>':'')+'</div>'+statusChip(o.cancelled?'휴강':o.originalDate!==o.date?'일정 변경':'수업',o.cancelled?'late':o.originalDate!==o.date?'pending':'done')+'</article>').join(''):empty('이날은 예정된 수업이 없어요.'))+'</div></section></div>';
  }
  function filterTabs(key,selected,items){
    return '<div class="st-filters">'+items.map(([value,label])=>'<button type="button" class="st-filter" data-act="'+key+'" data-id="'+value+'" aria-pressed="'+(selected===value)+'">'+esc(label)+'</button>').join('')+'</div>';
  }
  function tasks(){
    const open=x=>x.a.kind!=='exam'&&!x.r?.completed,all=ownRecords(),filtered=all.filter(x=>open(x)===(taskFilter==='pending'));
    filtered.sort((x,y)=>taskFilter==='pending'?x.a.due.localeCompare(y.a.due):y.a.due.localeCompare(x.a.due));
    return '<div class="st-title"><div><h1>과제</h1><p class="st-subtitle">과제 제출과 단어시험</p></div></div><div class="st-content">'+filterTabs('taskFilter',taskFilter,[['pending','할 일 '+all.filter(open).length],['done','지난 과제']])+
      '<section class="st-card">'+(filtered.length?'<ul class="st-cleanlist">'+filtered.map(({a,r})=>assignmentRow(a,r)).join('')+'</ul>':empty(taskFilter==='pending'?'남은 과제가 없어요.':'지난 과제가 없어요.'))+'</section></div>';
  }
  function bookingMarkup(b,s){
    const active=b.status!=='cancelled', past=!futureSlot(s);
    const label=!active?'취소':past&&b.status==='confirmed'?'지난 클리닉':b.status==='confirmed'?'확정':'확정 대기';
    const assignment=b.followupAssignmentId&&getTask(b.followupAssignmentId);
    return '<article class="st-pane"><div class="st-panehead"><h3>'+slotTitle(s)+'</h3>'+statusChip(label,!active?'quiet':b.status==='pending'?'pending':'done')+'</div>'+
      '<p class="st-meta">'+icon('place')+' '+esc(s.place)+'</p>'+
      (active&&!past?'<p class="st-hint">변경·취소 기한 '+readable(s.changeUntil)+'</p>':'')+
      (active&&canChange(s)?'<div class="st-actions">'+action('move','시간 변경','',b.id)+action('cancel','예약 취소','danger',b.id)+'</div>':'')+
      (b.comment?'<div class="st-comment"><strong>선생님 코멘트</strong><p class="st-text">'+esc(b.comment)+'</p></div>':'')+
      (assignment?tinyAction('task','후속 과제 · '+assignment.title,assignment.id):'')+'</article>';
  }
  function clinics(){
    const own=state().bookings.map(b=>({b,s:slotById(b.slotId)})).filter(x=>x.s);
    const upcoming=own.filter(({b,s})=>b.status!=='cancelled'&&futureSlot(s)).sort((a,b)=>sortSlot(a.s,b.s));
    const history=own.filter(({b,s})=>b.status==='cancelled'||!futureSlot(s)).sort((a,b)=>sortSlot(b.s,a.s));
    const browse=state().slots.filter(futureSlot).sort(sortSlot);
    function group(label,list){
      if(!list.length)return '';
      return '<section class="st-group"><h2>'+label+'</h2><div class="st-card">'+list.map(({b,s})=>bookingMarkup(b,s)).join('')+'</div></section>';
    }
    const mine='<div class="st-content">'+(upcoming.length?group('다가오는 예약',upcoming):'<section class="st-card"><h2>다가오는 예약</h2>'+empty('신청한 클리닉이 없어요.')+'<div class="st-actions">'+action('clinicFilter','빈 시간 찾기','soft','available')+'</div></section>')+group('지난 예약과 코멘트',history)+'</div>';
    const open='<section class="st-card st-content">'+(browse.length?browse.map(s=>{
      const my=upcoming.find(x=>x.s.id===s.id);
      const label=my?'내 예약':s.remaining>0?'잔여 '+s.remaining+'석':'마감';
      return '<article class="st-pane"><div class="st-panehead"><h3>'+slotTitle(s)+'</h3>'+statusChip(label,s.remaining>0&&!my?'done':'quiet')+'</div><p class="st-meta">'+icon('place')+' '+esc(s.place)+' · 정원 '+s.capacity+'명</p>'+
        (!my&&s.remaining>0?'<div class="st-actions">'+action('apply','시간 선택','soft',s.id)+'</div>':'')+'</article>';
    }).join(''):empty('선생님이 개설한 클리닉 시간이 아직 없어요.'))+'</section>';
    return '<div class="st-title"><div><h1>클리닉</h1><p class="st-subtitle">상담 예약과 선생님 코멘트</p></div></div>'+filterTabs('clinicFilter',clinicFilter,[['mine','내 예약'],['available','신청 가능한 시간']])+(clinicFilter==='mine'?mine:open);
  }
  function repaint(){
    if (dialog?.isConnected&&dialog.open) return;
    if (!pupil()) { root.innerHTML='<main class="st-app"><div class="st-main">'+empty('등록된 학생 정보를 찾을 수 없어요.')+'</div></main>'; return; }
    const nav='<nav class="st-nav" aria-label="학생 메뉴">'+navItems.map(([key,label,i])=>'<button type="button" data-act="goto" data-id="'+key+'"'+(page===key||(page==='workbook'&&key==='tasks')?' aria-current="page"':'')+'>'+icon(i)+label+'</button>').join('')+'</nav>';
    if(page==='chat'&&!chatView){
      if(!isPendingEnrollment()){openChat();return;}
      if(ctx.embedChat){root.innerHTML='<div class="st-app st-embed">'+empty('본인 확인을 마치면 선생님께 질문할 수 있어요.')+'</div>';return;}
      page='today';
    }
    if(ctx.embedWorkbook){
      if(!book){openBook(ctx.embedWorkbook);return;}
      if(!root.contains(book.el)){root.innerHTML='<div class="st-app st-embed"></div>';root.firstChild.append(book.el);}
      return;
    }
    if(page==='workbook'&&book&&root.contains(book.el))return;
    if(ctx.embedChat){root.innerHTML='<div class="st-app st-embed"></div>';root.firstChild.append(chatView.el);chatView.refresh();return;}
    const content={today:home,schedule,tasks,clinic:clinics,chat:chatPage,workbook:()=>''}[page]();
    root.innerHTML='<div class="st-app'+(page==='chat'?' st-chatpage':'')+'"><header class="st-bar"><div class="st-top"><div class="st-brand"><span class="st-emblem">'+icon('brand')+'</span><div><span class="st-wordmark">Classnote</span><small>차현종 영어</small></div></div><div class="st-who">'+(ctx.demo?'<span class="st-chip quiet">체험</span>':'')+'<strong>'+esc(pupil().name)+'</strong>'+(isPendingEnrollment()?'':'<button type="button" class="st-iconbtn st-chatbtn'+(page==='chat'?' is-on':'')+'" aria-label="선생님께 질문'+(unread?' · 새 답장 '+unread+'개':'')+'" data-act="chat">'+icon('ask')+(unread?'<i class="st-dot" aria-hidden="true"></i>':'')+'</button>')+'<button type="button" class="st-iconbtn" aria-label="내 계정" data-act="profile">'+icon('user')+'</button></div></div>'+nav+'</header><main class="st-main">'+(notice?'<div role="status" class="st-banner">'+esc(notice)+'</div>':'')+content+'</main></div>';
    if(page==='workbook'&&book)root.querySelector('.st-main').append(book.el);
    if(page==='chat'&&chatView){root.querySelector('.st-main').append(chatView.el);chatView.refresh();}
  }
  function dismiss(render=true){
    if(dialog){const el=dialog; dialog=null; if(el.open)el.close();el.remove();}
    if(render)repaint();
  }
  function showDialog(title,body){
    dismiss(false);
    dialog=document.createElement('dialog');dialog.className='st-dialog';dialog.setAttribute('aria-labelledby','st-modal-title');
    dialog.innerHTML='<div class="st-dialog-inner"><div class="st-dialog-head"><h2 id="st-modal-title">'+esc(title)+'</h2>'+periodBtn('close','닫기','close')+'</div>'+body+'<p class="st-error" role="alert"></p></div>';
    root.append(dialog);
    dialog.addEventListener('cancel',e=>{e.preventDefault();if(!busy)dismiss()});
    dialog.addEventListener('click',e=>{if(e.target===dialog&&!busy){const box=dialog.getBoundingClientRect();if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)dismiss();}});
    dialog.showModal();
  }
  function showTask(id){
    const a=getTask(id); if(!a) return;
    if(a.workbook){openBook(id);return;}
    const r=records().get(id), [label,tone]=taskStatus(a,r);
    const text=r?.submission||'';
    const allowed=a.kind==='online';
    const late=a.due<=kstNow();
    showDialog(a.title,'<p>'+statusChip(KINDS[a.kind]||'과제')+' '+statusChip(label,tone)+'</p>'+
      '<p class="st-note">마감 '+longDay(a.due.slice(0,10))+' '+esc(a.due.slice(11,16))+' · '+esc(a.targetType==='class'?a.targetId:'개인 과제')+'</p>'+
      (a.description?'<p class="st-text st-snug">'+esc(a.description)+'</p>':'')+
      '<p class="st-note"><strong>점수</strong> '+esc(scoreText(a,r))+'</p>'+
      (r?.submittedAt?'<p class="st-note"><strong>제출 시각</strong> '+esc(absoluteDate(r.submittedAt))+'</p>':'')+
      (allowed?'<form data-form="submitTask" data-id="'+esc(id)+'"><label for="st-answer">제출할 답안</label><textarea id="st-answer" name="answer" required maxlength="16000" placeholder="답안이나 과제 링크를 입력하세요.">'+esc(text)+'</textarea>'+(late?'<p class="st-hint">마감 후 제출하면 실제 제출 시각이 기록돼요.</p>':'')+'<div class="st-actions st-dialog-actions"><button type="submit" class="st-btn primary">'+(text?'수정해서 제출':late?'마감 후 제출':'과제 제출')+'</button></div></form>':
      (text?'<div class="st-comment"><strong>제출한 답안</strong><p class="st-text">'+esc(text)+'</p></div>':''))+
      (a.kind==='paper'?'<p class="st-note">종이 과제의 수행 여부는 선생님이 기록해요.</p>':''));
  }
  function applySlot(id){
    const s=slotById(id); if(!s)return;
    showDialog('클리닉 신청','<p><strong>'+slotTitle(s)+'</strong></p><p class="st-meta">'+esc(s.place)+' · 잔여 '+s.remaining+'석</p><p class="st-note">신청 후 선생님이 예약을 확정해요. '+readable(s.changeUntil)+'까지 시간을 변경하거나 취소할 수 있어요.</p>'+
      '<div class="st-actions st-dialog-actions">'+action('close','닫기')+action('saveApply','신청하기','primary',id)+'</div>');
  }
  function moveBooking(id){
    const b=getBooking(id),s=b&&slotById(b.slotId); if(!s)return;
    const available=availableSlots(id);
    showDialog('클리닉 시간 변경','<div class="st-comment"><strong>현재 예약</strong><p>'+esc(slotSummary(s))+'</p></div>'+
      (available.length?'<form data-form="moveBooking" data-id="'+esc(id)+'"><fieldset><legend class="st-note">옮길 시간을 선택하세요.</legend>'+available.map(v=>'<label class="st-slot-option"><input required type="radio" name="slot" value="'+esc(v.id)+'"><span><strong>'+slotTitle(v)+'</strong><small class="st-meta">'+esc(v.place)+' · 잔여 '+v.remaining+'석</small></span></label>').join('')+'</fieldset><p class="st-note">새 시간은 선생님의 확정을 기다려요.</p><div class="st-actions st-dialog-actions">'+action('close','닫기')+'<button type="submit" class="st-btn primary">선택한 시간으로 변경</button></div></form>':empty('옮길 수 있는 빈 시간이 없어요. 현재 예약은 유지돼요.')));
  }
  function cancelBooking(id){
    const b=getBooking(id),s=b&&slotById(b.slotId); if(!s)return;
    showDialog('예약을 취소할까요?','<p>'+esc(slotSummary(s))+'</p><div class="st-actions st-dialog-actions">'+action('close','예약 유지')+action('saveCancel','예약 취소','danger',id)+'</div>');
  }
  function profile(){
    const s=pupil();
    showDialog('내 계정','<p><strong>'+esc(s.name)+'</strong>'+(s.className?' · '+esc(s.className):'')+'</p><p class="st-meta">'+[s.school,s.grade,phoneLabel(ctx.pendingEnrollment?.phone||s.phone)].filter(Boolean).map(esc).join(' · ')+'</p>'+enrollmentPanel()+'<div class="st-actions">'+
      (ctx.demo?action('switchDemo','선생님 체험 화면')+action('enterLive','학생 로그인','primary'):
      action('logout','로그아웃')+action('forget','이 기기 등록 해제','danger'))+'</div>');
  }
  async function run(actionData,message,onSuccess){
    if(busy)return;
    busy=true;
    const el=dialog; const controls=el?[...el.querySelectorAll('button,input,textarea')]:[];
    controls.forEach(c=>c.disabled=true);
    try{
      await ctx.act(actionData);
      if(onSuccess)onSuccess();
      notice=message;dismiss();
    }catch(e){
      const error=el?.querySelector('.st-error');
      if(error){error.textContent=e?.message||'다시 시도해 주세요.';error.scrollIntoView({block:'nearest'});}
      else{notice=e?.message||'다시 시도해 주세요.';repaint();}
    }finally{busy=false;controls.forEach(c=>c.disabled=false);}
  }
  function navigate(target){
    if(!navItems.some(([key])=>key===target))return;
    notice='';
    if(page==='chat'&&target!=='chat'){closeChat();pollUnread(true);}
    if(book)closeBook();
    page=target;
    repaint();window.scrollTo(0,0);
  }
  function clicked(e){
    const button=e.target.closest('[data-act]');
    if(!button||!root.contains(button)||!button.closest('.st-app,.st-dialog')||busy)return;
    const key=button.dataset.act,id=button.dataset.id;
    if(key==='requestLink'||key==='checkEnrollment'){enrollmentAction(key);return;}
    if(isPendingEnrollment()&&['task','apply','move','cancel','saveApply','saveCancel'].includes(key))return;
    if(key==='goto'){navigate(id);return;}
    if(key==='chat'){if(book)closeBook();openChat();return;}
    if(key==='viewSchedule'){day=id;navigate('schedule');return;}
    if(key==='close'){dismiss();return;}
    if(key==='profile'){profile();return;}
    if(key==='task'){showTask(id);return;}
    if(key==='apply'){applySlot(id);return;}
    if(key==='move'){moveBooking(id);return;}
    if(key==='cancel'){cancelBooking(id);return;}
    if(key==='saveApply'){run({type:'booking.create',slotId:id},'클리닉을 신청했어요. 선생님이 확인하면 예약이 확정돼요.',()=>clinicFilter='mine');return;}
    if(key==='saveCancel'){run({type:'booking.cancel',bookingId:id},'예약을 취소했어요.');return;}
    if(key==='switchDemo'||key==='enterLive'||key==='logout'||key==='forgetNow'){
      dismiss(false);({switchDemo:ctx.switchRole,enterLive:ctx.enterLive,logout:ctx.logout,forgetNow:ctx.forgetDevice})[key]?.();return;
    }
    if(key==='forget'){
      showDialog('이 기기 등록을 해제할까요?','<p>다음에 이 기기로 로그인할 때 다시 본인 확인을 해요.</p><div class="st-actions st-dialog-actions">'+action('close','등록 유지')+action('forgetNow','등록 해제','danger')+'</div>'); return;
    }
    notice='';
    if(key==='day')day=id;
    if(key==='prevWeek'||key==='nextWeek')day=shiftDay(day,key==='prevWeek'?-7:7);
    if(key==='taskFilter')taskFilter=id;
    if(key==='clinicFilter')clinicFilter=id;
    repaint();
  }
  function selected(e){
    if(e.target.matches('.st-app [data-pick="day"]')&&/^\d{4}-\d\d-\d\d$/.test(e.target.value)){day=e.target.value;repaint();}
  }
  function submitted(e){
    const form=e.target;
    if(!form.matches('.st-dialog form[data-form]'))return;
    e.preventDefault();if(isPendingEnrollment())return;
    const values=new FormData(form),id=form.dataset.id;
    if(form.dataset.form==='submitTask'){
      const text=String(values.get('answer')||'').trim();
      if(!text){form.querySelector('textarea').focus();dialog.querySelector('.st-error').textContent='답안을 입력해 주세요.';return;}
      run({type:'record.submit',assignmentId:id,text},'과제를 제출했어요.');
    }
    if(form.dataset.form==='moveBooking'){
      const slotId=String(values.get('slot')||''),s=slotById(slotId);
      if(s)run({type:'booking.move',bookingId:id,slotId},slotSummary(s)+'로 예약을 변경했어요.');
    }
  }
  const onFocus=()=>pollUnread();
  root.addEventListener('click',clicked);root.addEventListener('change',selected);root.addEventListener('submit',submitted);
  window.addEventListener('focus',onFocus);unreadTimer=setInterval(()=>pollUnread(),60000);
  root._stCleanup=()=>{root.removeEventListener('click',clicked);root.removeEventListener('change',selected);root.removeEventListener('submit',submitted);window.removeEventListener('focus',onFocus);clearInterval(unreadTimer);closeChat();if(book)closeBook();dismiss(false);};
  pollUnread(true);
  repaint();return repaint;
}
