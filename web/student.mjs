import { occurrences, report, monthly, nextLesson, kstDateTime } from '/domain.mjs';
import { createChat, mountChat } from '/chat.mjs';
import { mountWorkbook } from '/workbook-view.mjs';

const navItems = [
  ['today','오늘','home'],['schedule','수업 일정','calendar'],['tasks','과제','book'],
  ['report','리포트','chart'],['clinic','클리닉','clinic']
];
const drawings = {
  brand:'<path d="M3 5.5c3.7-.8 6.3.2 9 2.3 2.7-2.1 5.3-3.1 9-2.3v13c-3.6-.7-6.4.1-9 2-2.6-1.9-5.4-2.7-9-2zM12 8v12"/>',
  home:'<path d="m3 10 9-7 9 7v10H15v-6H9v6H3z"/>',
  calendar:'<rect x="3.5" y="5" width="17" height="16" rx="2.5"/><path d="M7.5 3v4M16.5 3v4M4 10h16M8 14h2m3 0h2"/>',
  book:'<path d="M6 3.5h11a2 2 0 0 1 2 2V21H6a2.5 2.5 0 0 1-2.5-2.5V6A2.5 2.5 0 0 1 6 3.5ZM4 17.5h15M8 8h7m-7 3h5"/>',
  chart:'<path d="M4 3v17h17M8 15v-3m5 3V7m5 8v-5"/>',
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
const shiftMonth = (month,delta) => {
  const d=atUTC(month+'-01'); d.setUTCMonth(d.getUTCMonth()+delta); return isoDay(d).slice(0,7);
};
const kstNow = () => kstDateTime();
const shortDay = day => { const d=atUTC(day); return (d.getUTCMonth()+1)+'월 '+d.getUTCDate()+'일'; };
const longDay = day => shortDay(day)+' ('+'일월화수목금토'[atUTC(day).getUTCDay()]+')';
const readable = dt => dt ? shortDay(dt.slice(0,10))+' '+dt.slice(11,16) : '';
const phoneLabel = number => String(number || '').replace(/^(01\d)(\d{3,4})(\d{4})$/, '$1-$2-$3');
const monthName = month => month.slice(0,4)+'년 '+Number(month.slice(5))+'월';
const nfmt = value => Number(value).toLocaleString('ko-KR',{maximumFractionDigits:1});
const absoluteDate = dt => { if (!dt) return ''; const d=new Date(dt); return Number.isNaN(+d)?dt:d.toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}); };
const KINDS={online:'앱 제출',paper:'종이 과제',exam:'시험'};
const kindOf=a=>a.workbook?(a.workbook.stage==='extra'?'추가문항':'워크북'):KINDS[a.kind];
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
  let month=day.slice(0,7);
  let taskFilter='all', reportFilter='all', clinicFilter='mine';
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
  const reportFor=m=>report(state(),pupil().id,m);
  const slotTitle=s=>longDay(s.date)+' '+s.start+'–'+s.end;
  const slotSummary=s=>slotTitle(s)+' · '+s.place;
  const futureSlot=s=>s.date+'T'+s.start>kstNow();
  const canChange=s=>futureSlot(s)&&s.changeUntil>kstNow();
  function availableSlots(exclude=''){
    const active=activeBookings().filter(b=>b.id!==exclude);
    const current=getBooking(exclude)?.slotId;
    return state().slots.filter(s=>futureSlot(s)&&s.remaining>0&&s.id!==current&&!active.some(b=>b.slotId===s.id)).sort(sortSlot);
  }
  function progressMetrics(data,interactive=false){
    const render=(key,label,value,unit)=>{
      const shown=value===null||value===undefined?'<strong class="st-no-value">기록 없음</strong>':'<strong>'+nfmt(value)+'</strong><em>'+unit+'</em>';
      return '<button type="button" class="st-metric" data-act="metric" data-id="'+key+'"'+(interactive?' aria-pressed="'+(key===reportFilter)+'"':'')+'><small>'+label+'</small>'+shown+'</button>';
    };
    return '<div class="st-metrics">'+render('scores','평균 점수',data.average,'점')+render('missing','과제 수행률',data.completionRate,'%')+'</div>';
  }
  function assignmentRow(a,r,withGrade=false){
    const [label,tone]=taskStatus(a,r);
    return row({id:a.id,key:'task',title:a.title,sub:kindOf(a)+' · '+readable(a.due)+(withGrade?' · '+scoreText(a,r):''),right:statusChip(label,tone),glyph:'sheet'});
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
    const glyph=a.kind==='online'?'sheet':'pencil';
    return '<li><button type="button" class="st-tasktile" data-act="task" data-id="'+esc(a.id)+'" aria-label="'+esc(a.title+' · '+status+' · '+readable(a.due)+' 마감')+'">'+
      '<span class="st-tiletop">'+icon(glyph)+(tone==='late'?statusChip('미완료','late'):'')+'</span>'+
      '<span class="st-tiletext"><strong>'+esc(a.title)+'</strong><small>'+esc(dueDay+' '+a.due.slice(11,16))+'</small></span></button></li>';
  }
  function home(){
    const today=kstNow().slice(0,10);
    const next=nextLesson(state(),pupil().id);
    const pending=ownRecords().filter(({a,r})=>a.kind!=='exam'&&!r?.completed).sort((x,y)=>x.a.due.localeCompare(y.a.due));
    const clinic=activeBookings().map(b=>({b,s:slotById(b.slotId)})).filter(x=>x.s&&futureSlot(x.s)).sort((a,b)=>sortSlot(a.s,b.s))[0];
    const data=reportFor(today.slice(0,7));
    const lessonDetails=next?
      '<h2>'+esc(next.title)+'</h2><p class="st-herotime">'+longDay(next.date)+'<span aria-hidden="true"> · </span>'+esc(next.start)+'–'+esc(next.end)+'</p><p class="st-heroplace">'+icon('place')+esc(next.place)+'</p>':
      '<h2>예정된 수업이 없어요</h2>';
    const hero='<section class="st-hero"><div class="st-herocopy"><div class="st-herolabel">'+icon('calendar')+'다음 수업</div>'+lessonDetails+
      '<button type="button" class="st-herolink" data-act="viewSchedule" data-id="'+(next?esc(next.date):today)+'">수업 일정 보기'+icon('chevron')+'</button></div></section>';
    const homework='<section class="st-homework"><div class="st-cardhead"><h2>해야 할 과제 <span class="st-count">'+pending.length+'</span></h2>'+tinyAction('goto','전체 보기','tasks')+'</div>'+
      (pending.length?'<ul class="st-taskgrid">'+pending.slice(0,3).map(item=>homeworkTile(item,today)).join('')+'</ul>':'<div class="st-card">'+empty('남은 과제가 없어요.')+'</div>')+'</section>';
    const monthly='<section class="st-home-report st-card"><div class="st-cardhead"><h2>'+Number(today.slice(5,7))+'월 리포트</h2>'+tinyAction('goto','상세 보기','report')+'</div>'+progressMetrics(data)+
      '<p class="st-note">마감된 과제 '+data.dueCount+'개 중 '+data.completedCount+'개 완료</p></section>';
    const booking='<section class="st-home-clinic st-card"><div class="st-cardhead"><h2>내 클리닉</h2>'+tinyAction('goto','예약 관리','clinic')+'</div>'+
      (clinic?'<div class="st-clinic-summary"><span class="st-clinicicon">'+icon('clinic')+'</span><div><strong>'+slotTitle(clinic.s)+'</strong><span class="st-meta">'+esc(clinic.s.place)+' · '+(clinic.b.status==='confirmed'?'확정':'확정 대기')+'</span></div></div>':empty('예정된 클리닉이 없어요.'))+'</section>';
    return '<div class="st-title st-todaytitle"><div><h1>오늘</h1><p class="st-subtitle">'+longDay(today)+(isPendingEnrollment()?'':' · '+esc(pupil().name)+' 학생')+'</p></div></div>'+
      enrollmentPanel()+hero+'<div class="st-homelayout"><div class="st-homeprimary">'+homework+askCard()+'</div><div class="st-homeside">'+monthly+booking+'</div></div>';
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
    book=mountWorkbook(document.createElement('div'),id,{studentId:pupil().id,embedded:!!ctx.embedWorkbook,open:ctx.openWorkbook,act:ctx.act,scan:ctx.scanWorkbook,onClose:()=>navigate('tasks')});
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
    const all=ownRecords();
    const filtered=all.filter(({a,r})=>taskFilter==='all'||(taskFilter==='pending'&&a.kind!=='exam'&&!r?.completed)||(taskFilter==='done'&&a.kind!=='exam'&&r?.completed)||(taskFilter==='exams'&&a.kind==='exam'));
    filtered.sort((x,y)=>(Number(!!x.r?.completed)-Number(!!y.r?.completed))||x.a.due.localeCompare(y.a.due));
    return '<div class="st-title"><div><h1>과제</h1><p class="st-subtitle">제출할 과제와 시험 기록</p></div></div><div class="st-content">'+filterTabs('taskFilter',taskFilter,[['all','전체'],['pending','할 과제'],['done','완료'],['exams','시험']])+
      '<section class="st-card">'+(filtered.length?'<ul class="st-cleanlist">'+filtered.map(({a,r})=>assignmentRow(a,r,true)).join('')+'</ul>':empty('표시할 과제나 시험이 없어요.'))+'</section></div>';
  }
  // Monthly extras: summary, 4-month trend, by kind, lessons calendar and clinic.
  const dotDate = day => Number(day.slice(5,7))+'.'+Number(day.slice(8,10))+'.';
  function monthHero(x){
    const chips=[];
    if(x.previousAverage!==null)chips.push('지난달 평균 '+nfmt(x.previousAverage)+'점');
    chips.push(x.remaining.count?'남은 마감 '+x.remaining.count+'개':'남은 마감 없음');
    if(x.remaining.count&&x.remaining.next)chips.push('다음 마감 '+dotDate(x.remaining.next));
    return '<section class="st-mx-hero"><small>이번 달 한눈에</small><p>'+esc(x.summary)+'</p><div class="st-mx-chips">'+chips.map(c=>'<span>'+esc(c)+'</span>').join('')+'</div></section>';
  }
  function trendCard(x){
    const last=x.trend.length-1;
    const spoken=x.trend.map(p=>Number(p.month.slice(5))+'월 '+(p.average===null?'기록 없음':nfmt(p.average)+'점')).join(', ');
    return '<section class="st-group"><h2>점수 흐름</h2><div class="st-card st-mx-trend" role="img" aria-label="최근 4개월 평균 점수, '+esc(spoken)+'"><div class="st-mx-head"><span>최근 4개월 평균</span><span>100점 환산</span></div><div class="st-mx-bars" aria-hidden="true">'+
      x.trend.map((p,i)=>{const none=p.average===null,h=none?8:Math.max(16,Math.round(Math.min(100,Math.max(0,p.average))*1.04));
        return '<div class="'+(i===last?'now':i===last-1?'prev':'')+'"><b>'+(none?'—':nfmt(p.average))+'</b><i style="height:'+h+'px">'+(i===last&&!none&&h>=28?'<u></u>':'')+'</i><span>'+Number(p.month.slice(5))+'월</span></div>';}).join('')+'</div></div></section>';
  }
  function kindCards(x){
    const names={online:'앱 제출 과제',paper:'종이 과제',exam:'시험'};
    const cards=['online','paper','exam'].map(key=>{
      const k=x.kinds[key];if(!k.total)return '';
      const exam=key==='exam',done=exam?k.scored:k.completed,avg=k.average===null?'':'평균 '+nfmt(k.average);
      const summary=exam?(k.due===0?'예정 '+k.total+'회':done?done+'회 · '+avg+'점':'점수 공개 전'):(k.due===0?'마감 전 '+k.total+'개':[done+' / '+k.due+' 완료',avg].filter(Boolean).join(' · '));
      const notes=[];
      if(exam){if(k.due>done)notes.push('점수 공개 전 '+(k.due-done)+'회');if(k.next)notes.push('다음 시험 '+readable(k.next.due)+' '+k.next.title);}
      else{if(k.due>done)notes.push('마감 지난 미완료 '+(k.due-done)+'개');if(k.total>k.due)notes.push('남은 '+(k.total-k.due)+'개'+(k.next?' ('+readable(k.next.due)+' 마감)':''));}
      const bar=Array.from({length:k.total},(_,i)=>'<i class="'+(i<done?'on':i<k.due?'miss':'')+'"></i>').join('');
      return '<div class="st-card st-mx-kind"><div class="st-mx-head"><strong>'+names[key]+'</strong><span>'+esc(summary)+'</span></div><div class="st-mx-seg" aria-hidden="true">'+bar+'</div>'+(notes.length?'<p>'+esc(notes.join(' · '))+'</p>':'')+'</div>';
    }).join('');
    return cards?'<section class="st-group"><h2>과제 종류별</h2><div class="st-mx-stack">'+cards+'</div></section>':'';
  }
  function lessonMonth(x){
    const L=x.lessons,today=kstNow().slice(0,10),dates=new Set(L.dates);
    const first=month+'-01',days=Number(shiftDay(shiftMonth(month,1)+'-01',-1).slice(8)),lead=(atUTC(first).getUTCDay()+6)%7;
    const cells=[];
    for(let c=0;c<lead+days||c%7;c++){
      const d=c-lead+1;
      if(d<1||d>days){cells.push('<span></span>');continue;}
      const date=month+'-'+String(d).padStart(2,'0'),has=dates.has(date),now=date===today,past=date<today;
      cells.push('<span class="'+[has?(past||now?'held':'next'):'',now?'today':''].filter(Boolean).join(' ')+'">'+d+'</span>');
    }
    const detail='지난 수업 '+L.past+' · 변경 '+L.changed+' · 휴강 '+L.cancelled;
    return '<section class="st-group"><h2>이번 달 수업</h2><button type="button" class="st-card st-mx-lessons" data-act="goto" data-id="schedule" aria-label="이번 달 수업 '+L.total+'회 · '+detail+' · 수업 일정 보기"><span class="st-mx-big"><b>'+L.total+'</b>회 · '+detail+'</span><span class="st-mx-cal" aria-hidden="true">'+
      '월화수목금토일'.split('').map(w=>'<em>'+w+'</em>').join('')+cells.join('')+'</span><small>'+(L.total===0&&L.cancelled===0?'이달에 잡힌 수업이 없어요.':'검은 원 지난 수업 · 테두리 남은 수업')+'</small></button></section>';
  }
  function clinicMonth(x){
    const C=x.clinic,chips=C.total?['신청 '+C.total+'회',C.confirmed?'확정 '+C.confirmed:'',C.pending?'대기 '+C.pending:''].filter(Boolean):['이번 달 신청 없음'];
    const note=C.comment?'<span class="st-mx-note"><small>선생님 코멘트 · '+shortDay(C.comment.date)+' 클리닉</small>'+esc(C.comment.text)+'</span>':'<span class="st-mx-none">아직 받은 코멘트가 없어요.</span>';
    return '<section class="st-group"><h2>클리닉</h2><button type="button" class="st-card st-mx-clinic" data-act="goto" data-id="clinic"><span class="st-mx-chips light">'+chips.map(c=>'<span>'+esc(c)+'</span>').join('')+'</span>'+note+'</button></section>';
  }
  function reportPage(){
    const data=reportFor(month), extra=monthly(state(),pupil().id,month);
    const filtered=data.items.filter(item=>reportFilter==='all'||(reportFilter==='scores'&&item.score100!==null)||(reportFilter==='missing'&&item.assignment.kind!=='exam'&&item.duePassed&&!item.completed));
    return '<div class="st-title"><div><h1>월간 리포트</h1><p class="st-subtitle">'+(isPendingEnrollment()?'내':esc(pupil().name)+' 학생의')+' 과제·시험 기록</p></div></div><div class="st-content"><section class="st-card"><div class="st-period"><strong>'+monthName(month)+'</strong><div class="st-range">'+periodBtn('prevMonth','이전 달','left')+periodBtn('nextMonth','다음 달','chevron')+'</div></div>'+progressMetrics(data,true)+
      '<p class="st-note">공개 점수 '+data.items.filter(i=>i.score100!==null).length+'개를 100점 만점으로 환산 · 마감된 과제 '+data.dueCount+'개 중 '+data.completedCount+'개 완료</p></section>'+monthHero(extra)+trendCard(extra)+kindCards(extra)+
      '<section class="st-group"><h2>과제·시험별 내역</h2><div class="st-snug">'+filterTabs('reportFilter',reportFilter,[['all','전체'],['scores','평균에 포함'],['missing','마감 후 미완료']])+'</div><div class="st-card">'+
      (filtered.length?'<ul class="st-cleanlist">'+filtered.map(({assignment:a,record:r,score100})=>{
        const [label,tone]=taskStatus(a,r);
        return row({id:a.id,key:'task',title:a.title,sub:(kindOf(a)||'')+' · '+readable(a.due)+' · '+(score100===null?scoreText(a,r):nfmt(r.score)+' / '+nfmt(a.maxScore)+'점 (환산 '+nfmt(score100)+'점)'),right:statusChip(label,tone)});
      }).join('')+'</ul>':empty(reportFilter==='missing'?'마감이 지난 미완료 과제가 없어요.':reportFilter==='scores'?'평균에 포함할 공개 점수가 없어요.':'이달에 마감되는 과제나 시험이 없어요.'))+'</div></section>'+lessonMonth(extra)+clinicMonth(extra)+'</div>';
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
    const content={today:home,schedule,tasks,report:reportPage,clinic:clinics,chat:chatPage,workbook:()=>''}[page]();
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
    if(target==='report'&&page!==target){month=kstNow().slice(0,7);reportFilter='all';}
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
    if(key==='prevMonth'||key==='nextMonth')month=shiftMonth(month,key==='prevMonth'?-1:1);
    if(key==='taskFilter')taskFilter=id;
    if(key==='clinicFilter')clinicFilter=id;
    if(key==='reportFilter')reportFilter=id;
    if(key==='metric'){
      if(page!=='report')month=kstNow().slice(0,7);
      page='report';reportFilter=id;
    }
    repaint();
    if(key==='metric')root.querySelector('.st-group')?.scrollIntoView({block:'nearest'});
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
