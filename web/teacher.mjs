import {occurrences, nextLesson, report, belongsToAssignment, regularClasses, weekdayIndex, WEEKDAYS} from '/domain.mjs';
import {createChat,mountChat} from '/chat.mjs';
import {mountWorkbookReview,printWorkbooks,printAnswerSheet} from '/workbook-view.mjs';
import {mountWorkbookStats} from '/stats-view.mjs';
import {createPush} from '/push.mjs';
import {esc,nowK,today,addDays,dateLabel,phoneLabel,kindLabel,studentName,schoolLabel,targetLabel,bookingStatus,pill,actBtn,makeEmpty,studentForm,lessonForm,changeLessonForm,assignmentForm,workbookForm,workLabel,recordForm,slotForm,slotLabel,bookForm,feedbackForm,adaptForm} from './teacher-forms.mjs';

const paths={
 book:'<path d="M3 5.5c3-.6 5.7.1 9 2.2 3.3-2.1 6-2.8 9-2.2v13c-3-.6-5.7.1-9 2.2-3.3-2.1-6-2.8-9-2.2z"/><path d="M12 8v12"/>',
 grid:'<rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1.4"/><rect x="14" y="3.5" width="6.5" height="6.5" rx="1.4"/><rect x="3.5" y="14" width="6.5" height="6.5" rx="1.4"/><rect x="14" y="14" width="6.5" height="6.5" rx="1.4"/>',
 users:'<circle cx="9" cy="8" r="3"/><path d="M2.5 20v-1.5a6.5 6.5 0 0 1 13 0V20M16 5.3a3 3 0 0 1 0 5.6m1 3a5.5 5.5 0 0 1 4 5.4V20"/>',
 cal:'<rect x="3.5" y="5" width="17" height="16" rx="2"/><path d="M7.5 3v4m9-4v4m-13 3.6h17M7.5 15h3"/>',
 task:'<rect x="5" y="4.5" width="14" height="16.5" rx="2"/><rect x="8.5" y="2.5" width="7" height="4" rx="1.2"/><path d="m8.3 14 2.2 2.2 5-5"/>',
 clinic:'<path d="M5 4.5h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-7l-5 4v-4H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2z"/><path d="M8 11h8m-4-3.5v7"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',ask:'<path d="M12 20.5a8.5 8.5 0 1 0-7.6-4.7L3.5 20.5l4.8-.9A8.5 8.5 0 0 0 12 20.5Z"/><path d="M9.8 9.6a2.3 2.3 0 1 1 3 2.2c-.5.2-.8.6-.8 1.1v.4M12 16.2v.1"/>',search:'<circle cx="10" cy="10" r="6.5"/><path d="m15 15 5.5 5.5"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
 place:'<path d="M19 9.5c0 5.3-7 11.3-7 11.3s-7-6-7-11.3a7 7 0 1 1 14 0z"/><circle cx="12" cy="9.5" r="2.2"/>',
 chevron:'<path d="m9 5 7 7-7 7"/>',back:'<path d="m15 5-7 7 7 7"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>',
 logout:'<path d="M10 4H5v16h5m4-13 5 5-5 5m-6-5h11"/>',person:'<circle cx="12" cy="8" r="3.3"/><path d="M5 20a7 7 0 0 1 14 0"/>',
 menu:'<path d="M3 6h18M3 12h18M3 18h18"/>',demo:'<path d="M8 3h8m-6 0v6l-5 9a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-9V3M8 15h8"/>',
 repeat:'<path d="m16 3 4 4-4 4m4-4H8a4 4 0 0 0-4 4m4 10-4-4 4-4m-4 4h12a4 4 0 0 0 4-4"/>',
 pencil:'<path d="m14.5 5 4.5 4.5M4 20l4.5-1 11-11a2 2 0 0 0-3-3l-11 11z"/>',dots:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
 phone:'<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M10 18.5h4"/>',check:'<path d="m4 12 5 5L20 6"/>',cap:'<path d="m2 9 10-5 10 5-10 5zM6 11v5c3.5 3 8.5 3 12 0v-5m4-2v7"/>',
 copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15.5 8V4.5a1 1 0 0 0-1-1h-10a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1H8"/>'
};
const icon=(n,size=19)=>'<svg class="ct-icon" aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+(paths[n]||'')+'</svg>';
const navigation=[['home','grid','운영 홈'],['students','users','학생 명단'],['schedule','cal','수업 시간표'],['work','task','과제·점수'],['clinics','clinic','클리닉'],['messages','ask','질문함']];
const titleFor=route=>navigation.find(([k])=>k===route)?.[2]||'운영 홈';
const byTime=(a,b)=>(a.date+a.start).localeCompare(b.date+b.start);
const sortDue=(a,b)=>b.due.localeCompare(a.due);
const headline=(title,sub,actions='')=>'<div class="ct-headline"><div><h1>'+esc(title)+'</h1>'+(sub?'<p>'+esc(sub)+'</p>':'')+'</div><div class="ct-head-actions">'+actions+'</div></div>';
const btn=(text,action,data={},tone='ct-btn',glyph='')=>actBtn(text,action,data,tone,glyph?icon(glyph,16):'');
const iconBtn=(label,action,data,glyph)=>'<button type="button" class="ct-iconbtn" data-action="'+action+'" '+Object.entries(data||{}).map(([k,v])=>'data-'+k+'="'+esc(v)+'"').join(' ')+' aria-label="'+esc(label)+'" title="'+esc(label)+'">'+icon(glyph,18)+'</button>';
const avatar=(name,idx=0)=>'<span class="ct-avatar ct-av'+(idx%5)+'">'+esc([...String(name || '학')].slice(-2).join(''))+'</span>';
const panelHead=(title,action='',info='')=>'<div class="ct-panel-head"><div><h2>'+esc(title)+'</h2>'+(info?'<div class="ct-panel-sub">'+esc(info)+'</div>':'')+'</div>'+action+'</div>';
const metadata=(glyph,label)=>'<span class="ct-meta">'+icon(glyph,15)+esc(label)+'</span>';
const kDate=(d)=>dateLabel(d,false)+' ('+['일','월','화','수','목','금','토'][new Date(d+'T00:00:00Z').getUTCDay()]+')';
const localSort=(x,y)=>x.name.localeCompare(y.name,'ko');
function timeState(o){const now=nowK(); if(o.cancelled)return ['휴강','red'];if(o.date+'T'+o.end<=now)return ['종료','neutral'];if(o.date+'T'+o.start<=now)return ['수업 중','green'];return ['예정','blue'];}
function searchBox(id,placeholder,value=''){return '<label class="ct-search">'+icon('search',18)+'<input type="search" id="'+id+'" value="'+esc(value)+'" placeholder="'+esc(placeholder)+'" aria-label="'+esc(placeholder)+'" autocomplete="off"></label>';}
const submittedLabel=iso=>{const k=new Date(Date.parse(iso)+32400000).toISOString();return (k.slice(0,10)===today()?'오늘':dateLabel(k.slice(0,10),false))+' '+k.slice(11,16);};
function weekStart(d){const dow=new Date(d+'T00:00:00Z').getUTCDay();return addDays(d,-((dow+6)%7));}

export function mountTeacher(root,ctx) {
  let route='home',studentId='',studentTab='overview',reportFilter='all',month=today().slice(0,7),studentFrom=today(),week=weekStart(today()),clinicFilter='upcoming',workFilter='',query='',drawer=false,dialog=null;
  let toastId=0,lastFocus=null,busy=false,disposed=false,behind=false,stats=null;
  // One Stream connection for the whole teacher session keeps the 질문함 badge current.
  const chat=createChat({api:ctx.api,demo:ctx.demo,role:'teacher',students:ctx.state.students});
  const chatView=mountChat(document.createElement('div'),chat,{role:'teacher',roster:()=>state().students,demo:ctx.demo});
  const push=createPush({api:ctx.api,demo:ctx.demo});
  push.load().then(()=>{if(!disposed&&push.offer)render(false);},()=>{});
  let shownUnread=-1;
  const offBadge=chat.on(()=>{
    if(disposed||chat.unread===shownUnread)return;
    const nav=root.querySelector('.ct-navbtn[data-page="messages"]');if(!nav)return;
    shownUnread=chat.unread;nav.querySelector('em')?.remove();
    if(chat.unread)nav.insertAdjacentHTML('beforeend','<em>'+chat.unread+'</em>');
  });
  const state=()=>ctx.state;
  // 새 제출: 학생이 제출하면 기록에 fresh가 붙고, 선생님이 그 답안을 열면 사라진다(record.seen).
  const freshOf=s=>s.records.filter(r=>r.fresh).map(r=>({r,a:s.assignments.find(a=>a.id===r.assignmentId)})).filter(x=>x.a).sort((x,y)=>y.r.submittedAt.localeCompare(x.r.submittedAt));
  const stamp=x=>x.r.id+x.r.submittedAt;
  let announced=new Set(freshOf(ctx.state).map(stamp));
  const canPopup=()=>!ctx.demo&&!window.cnPush&&'Notification' in window&&!/Android|iPhone|iPad/.test(navigator.userAgent);
  function announce(){
    const news=freshOf(state()).filter(x=>!announced.has(stamp(x)));
    if(!news.length)return;
    for(const x of news)announced.add(stamp(x));
    const text=news.length===1?studentName(state(),news[0].r.studentId)+' 학생이 ‘'+news[0].a.title+'’을 제출했습니다.':'새 제출이 '+news.length+'건 들어왔습니다.';
    notify(text);
    if(document.hidden&&canPopup()&&ctx.submitPopup())try{const n=new Notification('새 제출',{body:text,tag:'cn-submit'});n.onclick=()=>{window.focus();close();goto('work');n.close();};}catch{}
  }
  async function markSeen(ids){
    if(!ids.length)return;
    try{await ctx.act({type:'record.seen',recordIds:ids});if(disposed)return;if(dialog?.open)behind=true;else render(true);}catch{}
  }
  function freshPanel(max){
    const s=state(),list=freshOf(s);
    if(!list.length)return '';
    return '<section class="ct-panel ct-fresh">'+panelHead('새 제출 '+list.length+'건',btn('모두 확인','seen-all',{},'ct-link'))+list.slice(0,max).map(({r,a},i)=>'<div class="ct-request">'+avatar(studentName(s,r.studentId),i)+'<div class="ct-request-copy"><strong>'+esc(studentName(s,r.studentId))+'</strong><small>'+esc(a.title+' · '+submittedLabel(r.submittedAt)+(r.result?' · '+r.result.correct+' / '+r.result.total+' 정답'+(r.result.review?' · 확인할 답 '+r.result.review:''):''))+'</small></div>'+btn('답안 보기','record',{id:a.id,student:r.studentId},'ct-btn ct-small')+'</div>').join('')+(list.length>max?'<p class="ct-help">그 밖에 '+(list.length-max)+'건이 더 있습니다.'+(route==='home'?' '+btn('모두 보기','go',{page:'work'},'ct-link'):'')+'</p>':'')+'</section>';
  }
  const find=(table,id)=>state()[table].find(x=>x.id===id);
  function fromHash(){
    const pieces=location.hash.slice(1).split('/');
    if(pieces[0]==='t' && navigation.some(([k])=>k===pieces[1])){route=pieces[1];try{studentId=pieces[1]==='students'?decodeURIComponent(pieces[2]||''):'';}catch{studentId='';}}
    else {route='home';studentId='';}
  }
  function goto(page,sid=''){const h='#t/'+page+(sid?'/'+encodeURIComponent(sid):'');drawer=false;if(location.hash!==h)history.pushState(null,'',h);route=page;studentId=sid;studentTab='overview';studentFrom=today();reportFilter='all';render(true);window.scrollTo?.(0,0);}
  function pop(){if(!root.isConnected||!root.querySelector('.ct-shell')){window.removeEventListener('popstate',pop);return;}close();fromHash();studentTab='overview';reportFilter='all';render(true);}
  window.addEventListener('popstate',pop);fromHash();

  function lessonRows(oList){
    if(!oList.length)return makeEmpty('등록된 수업이 없습니다.','수업을 등록하면 여기에 표시됩니다.');
    return '<div class="ct-lessons">'+oList.map(o=>{const [label,tone]=timeState(o),isInd=o.targetType==='student';return '<button type="button" class="ct-lesson-row" data-action="occ" data-id="'+esc(o.lessonId)+'" data-date="'+esc(o.originalDate)+'"><span class="ct-time">'+esc(o.start)+'<small>'+esc(o.end)+'</small></span><span class="ct-lesson-text"><span class="ct-row-title">'+esc(o.title)+'</span><span class="ct-lesson-info"><span class="ct-target-mark '+(isInd?'ct-ind':'')+'"></span>'+esc(targetLabel(state(),o))+'<i></i>'+esc(o.place)+'</span></span>'+pill(label,tone)+icon('chevron',15)+'</button>';}).join('')+'</div>';
  }
  function nextCard(){
    const s=state(),o=nextLesson(s,undefined,new Date());
    const when=o?(o.date===today()?'오늘':o.date===addDays(today(),1)?'내일':kDate(o.date)):'';
    const details=o
      ? '<h2>'+esc(o.title)+'</h2><p>'+esc(targetLabel(s,o))+'</p><div class="ct-next-meta">'+metadata('clock',when+' '+o.start+'–'+o.end)+metadata('place',o.place)+'</div>'
      : '<h2>예정된 수업이 없습니다</h2>'+btn('수업 등록','lesson-new',{},'ct-btn ct-small','plus');
    return '<section class="ct-next"><div class="ct-next-image" aria-hidden="true"></div><div class="ct-next-text"><div class="ct-next-label">'+icon('book',16)+'다음 수업</div>'+details+'</div></section>';
  }
  function taskTiles(){
    const tiles=[
      ['수업 등록','lesson-new','cal',{}],
      ['과제 등록','assignment-new','task',{}],
      ['점수 입력','go','pencil',{page:'work'}],
      ['클리닉 개설','slot-new','clinic',{}]
    ];
    return '<nav class="ct-task-grid" aria-label="수업 관리 바로가기">'+tiles.map(([label,action,glyph,attrs])=>btn(label,action,attrs,'ct-task-tile',glyph)).join('')+'</nav>';
  }
  function pendingRows(max=4){
    const s=state(),pending=s.bookings.filter(b=>b.status==='pending').map(b=>({b,sl:find('slots',b.slotId)})).filter(x=>x.sl).sort((a,b)=>byTime(a.sl,b.sl));
    return '<section class="ct-panel ct-requests">'+panelHead('클리닉 신청',btn('전체 보기','go',{page:'clinics'},'ct-link'))+'<div class="ct-panel-desc">확정 대기 <b>'+pending.length+'건</b></div>'+(pending.length?pending.slice(0,max).map(({b,sl},i)=>'<div class="ct-request">'+avatar(studentName(s,b.studentId),i)+'<div class="ct-request-copy"><strong>'+esc(studentName(s,b.studentId))+'</strong><small>'+esc(dateLabel(sl.date,false)+' · '+sl.start)+'</small></div>'+btn('확정','confirm',{id:b.id},'ct-btn ct-small')+'</div>').join(''):makeEmpty('대기 중인 신청이 없습니다.'))+'</section>';
  }
  function listStudents(compact=false,term=''){
    const s=state(),q=term.trim().toLowerCase(),digits=q.replace(/[^0-9]/g,'');
    let list=s.students.filter(x=>!q||x.name.toLowerCase().includes(q)||(digits && /^[\d\s()+-]+$/.test(q) && x.phone.replace(/\D/g,'').includes(digits))).sort(localSort);
    if(compact) list=term?list.slice(0,4):s.students.slice(-3).reverse();
    if(!list.length)return makeEmpty(q?'검색 결과가 없습니다.':'등록한 학생이 없습니다.',q?'이름이나 휴대폰 번호를 확인해 주세요.':'학생을 등록해 관리를 시작하세요.');
    if(compact)return list.map((st,i)=>'<button type="button" class="ct-quick-person" data-action="student" data-id="'+esc(st.id)+'">'+avatar(st.name,i+1)+'<span><strong>'+esc(st.name)+'</strong><small>'+esc(schoolLabel(st))+'</small></span>'+icon('chevron',15)+'</button>').join('');
    return '<div class="ct-table-wrap"><table class="ct-table"><thead><tr><th>학생</th><th>학교·학년</th><th>소속 반</th><th>휴대폰 번호</th><th><span class="ct-sr">학생 상세</span></th></tr></thead><tbody>'+list.map((st,i)=>'<tr data-action="student" data-id="'+esc(st.id)+'"><td><button class="ct-name-btn" type="button" data-action="student" data-id="'+esc(st.id)+'">'+avatar(st.name,i)+'<b>'+esc(st.name)+'</b>'+newPill(st)+'</button></td><td>'+esc(schoolLabel(st))+'</td><td>'+esc(st.className)+'</td><td class="ct-num">'+esc(phoneLabel(st.phone))+'</td><td>'+icon('chevron',16)+'</td></tr>').join('')+'</tbody></table></div>';
  }
  // 학생이 직접 가입한 뒤 일주일 동안 명단에서 눈에 띄게 한다.
  function newPill(st){return st.joinedAt&&Date.now()-Date.parse(st.joinedAt)<7*86400000?' '+pill('새로 가입','blue'):'';}
  function home(){
    const lc=occurrences(state(),today(),today()).sort(byTime);
    const count=lc.filter(x=>!x.cancelled).length;
    const waiting=state().bookings.filter(b=>b.status==='pending').length;
    const masthead=headline('수업 대시보드','오늘 수업 '+count+'개 · 확인할 클리닉 신청 '+waiting+'건',btn('학생 등록','student-new',{},'ct-btn ct-primary','plus'));
    const enrollment=ctx.enrollments?.length?'<div class="ct-enroll-note"><span>'+icon('users',16)+' 확인할 학생 가입 요청 <b>'+ctx.enrollments.length+'건</b></span>'+btn('요청 보기','go',{page:'students'},'ct-link')+'</div>':'';
    const hero='<div class="ct-launch-grid">'+nextCard()+taskTiles()+'</div>';
    const todayPanel='<section class="ct-panel ct-today">'+panelHead('오늘 수업',btn('시간표 보기','go',{page:'schedule'},'ct-link'))+lessonRows(lc)+'</section>';
    const students='<section class="ct-panel ct-lookup">'+panelHead('학생 찾기',btn('명단 보기','go',{page:'students'},'ct-link'))+searchBox('ct-quick-search','이름 또는 휴대폰 번호')+'<div id="ct-quick-result">'+listStudents(true)+'</div></section>';
    const offer=push.offer?'<div class="ct-enroll-note"><span>'+icon('phone',16)+' 학생이 제출하면 이 휴대폰으로 알려 드릴까요?</span><span>'+btn('나중에','push-later',{},'ct-link')+btn('알림 켜기','push-on',{},'ct-btn ct-small ct-primary')+'</span></div>':'';
    return masthead+enrollment+offer+hero+freshPanel(4)+'<div class="ct-dash-grid">'+todayPanel+pendingRows()+students+'</div>';
  }
  function enrollmentBlock(){
    const requests=ctx.enrollments||[];
    if(!requests.length)return '';
    return '<section class="ct-panel ct-enrollment-block">'+panelHead('학생 가입 요청 '+requests.length+'건')+requests.map((r,i)=>{
      const linked=state().students.find(st=>st.phone===r.phone);
      return '<div class="ct-person-record">'+avatar(r.name||linked?.name||'학생',i)+'<div><b>'+esc(r.name||linked?.name||'가입 요청')+'</b><small>'+esc(phoneLabel(r.phone))+' · '+(r.verified?'본인 확인 완료':'기기 확인 대기')+'</small></div>'+btn(linked?'가입 확인':'학생 등록','enrollment',{id:r.id},'ct-btn ct-small')+'</div>';
    }).join('')+'</section>';
  }
  function enrollmentDialog(id){
    const r=(ctx.enrollments||[]).find(x=>x.id===id);
    if(!r){close();render(true);return;}
    const st=state().students.find(x=>x.phone===r.phone);
    const summary='<div class="ct-modal-title"><h3>'+esc(st?.name||r.name||'신규 학생')+'</h3><p>'+esc(phoneLabel(r.phone))+'</p></div>';
    if(!st){
      openModal('가입 요청 확인',summary+'<p class="ct-help ct-space">학교와 소속 반을 추가하면 이 가입 요청에 학생 기록을 연결할 수 있습니다.</p>',btn('요청 거절','enrollment-deny',{id},'ct-btn ct-danger')+btn('명단에 학생 등록','enrollment-register',{id},'ct-btn ct-primary','plus'));
      return;
    }
    const explanation=r.verified?'문자로 본인 확인을 마친 기기입니다. 이 학생의 수업 기록을 연결합니다.':'학생의 기기 화면 또는 명단에 등록된 연락처로 아래 확인 문구를 대조해 주세요.';
    const body=summary+'<p class="ct-help ct-space">'+esc(explanation)+'</p>'+(r.verified?'':'<output class="ct-code">'+esc(r.phrase)+'</output><label class="ct-check"><input type="checkbox" id="ct-ack-device">학생 본인과 확인 문구가 일치합니다.</label>');
    openModal('학생 기기 확인',body,btn('요청 거절','enrollment-deny',{id},'ct-btn ct-danger')+btn('학생 기록 연결','enrollment-approve',{id},'ct-btn ct-primary'));
    const box=dialog.querySelector('#ct-ack-device');if(box){const ok=dialog.querySelector('[data-action="enrollment-approve"]');ok.disabled=true;box.addEventListener('change',()=>{ok.disabled=!box.checked;});}
  }
  async function decideEnrollment(id,approve){
    const r=(ctx.enrollments||[]).find(x=>x.id===id);if(!r||busy)return;
    const st=state().students.find(x=>x.phone===r.phone);if(approve&&!st)return;
    if(approve&&!r.verified&&!dialog?.querySelector('#ct-ack-device')?.checked)return;
    busy=true;const buttons=[...dialog.querySelectorAll('button')];for(const b of buttons)b.disabled=true;
    try{if(approve)await ctx.approveEnrollment(id,st.id);else await ctx.denyEnrollment(id);
      busy=false;close();render(true);notify(approve?'학생 기기를 확인했습니다.':'가입 요청을 거절했습니다.');
    }catch(e){busy=false;for(const b of buttons)b.disabled=false;modalErr(e.message||'가입 요청을 처리하지 못했습니다.');}
  }
  const inviteUntil=iso=>new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'long',day:'numeric'}).format(new Date(iso));
  const inviteText=(st,v)=>'[차현종 영어] '+st.name+' 학생, 아래 링크를 누르면 바로 시작해요.\n'+location.origin+'/?view=student#join='+v.token+'\n앱에서는 내 휴대폰 번호와 가입 코드('+v.code+')를 입력하세요. '+inviteUntil(v.expires)+'까지 쓸 수 있어요.';
  let invited=new Map();
  async function copyText(text){
    try{await navigator.clipboard.writeText(text);return;}catch{}
    const area=document.createElement('textarea');area.value=text;area.style.cssText='position:fixed;opacity:0';(dialog||root).append(area);area.select();
    const done=document.execCommand('copy');area.remove();if(!done)throw new Error('복사하지 못했습니다. 가입 코드를 알려 주세요.');
  }
  async function loadInvites(body){
    try{const list=await ctx.invites(body);if(disposed)return false;invited=new Map(list.map(v=>[v.studentId,v]));return true;}
    catch(e){if(dialog?.open)modalErr(e.message);else notify(e.message||'초대를 불러오지 못했습니다.');return false;}
  }
  /** 학생 한 명의 초대. 링크를 보내거나 코드를 불러 주면 학생이 승인 없이 바로 연결된다. */
  async function inviteStudent(id,renew=false){
    if(!await loadInvites({studentId:id,...(renew?{renew}:{})}))return;
    const st=find('students',id),v=invited.get(id);if(!st||!v?.code)return;
    openModal('가입 초대','<div class="ct-modal-title"><h3>'+esc(st.name)+'</h3><p>'+esc(phoneLabel(st.phone)+(v.devices?' · 연결된 기기 '+v.devices+'대':' · 아직 연결 전'))+'</p></div><p class="ct-help ct-space">초대 문구를 카카오톡이나 문자로 학생 본인에게 보내세요. 링크를 누르면 바로 가입됩니다. 앱에서는 번호와 아래 코드를 입력합니다.</p><output class="ct-code">'+esc(v.code)+'</output><p class="ct-help">'+esc(inviteUntil(v.expires))+'까지, 기기 3대까지 쓸 수 있습니다.</p>',
      btn('새 코드 만들기','invite-renew',{id},'ct-btn')+btn('초대 문구 복사','invite-copy',{id},'ct-btn ct-primary','copy'));
  }
  async function inviteAll(){
    if(!await loadInvites({}))return;
    const waiting=state().students.filter(st=>invited.get(st.id)?.code&&!invited.get(st.id).devices).sort(localSort);
    openModal('가입 초대','<p class="ct-help">아직 연결하지 않은 학생 '+waiting.length+'명입니다. 초대 문구를 보내거나, 수업에서 본인에게 코드를 알려 주세요.</p>'+(waiting.length?waiting.map((st,i)=>'<div class="ct-person-record">'+avatar(st.name,i)+'<div><b>'+esc(st.name)+'</b><small>'+esc(st.className+' · 코드 ')+'<b class="ct-invite-code">'+esc(invited.get(st.id).code)+'</b></small></div>'+btn('초대 문구 복사','invite-copy',{id:st.id},'ct-btn ct-small','copy')+'</div>').join(''):makeEmpty('모든 학생이 연결되어 있습니다.')),btn('닫기','close'));
  }
  function roster(){
    return headline('학생 명단','학생을 선택하면 수업, 학습 기록, 클리닉 예약을 확인할 수 있습니다.',btn('가입 초대','invite-all',{},'ct-btn','phone')+btn('학생 등록','student-new',{},'ct-btn ct-primary','plus'))+enrollmentBlock()+'<section class="ct-panel">'+panelHead('전체 학생 '+state().students.length+'명',searchBox('ct-roster-search','이름 또는 휴대폰 번호 검색',query))+'<div id="ct-roster-result">'+listStudents(false,query)+'</div></section>';
  }
  function timeline(st){
    const next=nextLesson(state(),st.id,new Date()),start=studentFrom,end=addDays(start,27),oc=occurrences(state(),start,end,st.id).sort(byTime);
    const grouped=groupLessons(oc);
    const previous=iconBtn('이전 4주','student-period',{delta:'-28'},'back'),following=iconBtn('다음 4주','student-period',{delta:'28'},'chevron');
    const range='<div class="ct-range">'+previous+'<label class="ct-field-inline"><span class="ct-sr">학생 시간표 시작일</span><input id="ct-student-from" type="date" value="'+esc(start)+'"></label><span>– '+esc(dateLabel(end,false))+'</span>'+following+'</div>';
    return '<section class="ct-panel">'+panelHead('학생 수업 일정',btn('개인 수업 등록','lesson-new',{student:st.id},'ct-btn ct-small','plus'))+range+(grouped||makeEmpty('이 기간에 등록된 수업이 없습니다.',next?'다음 수업은 '+kDate(next.date)+' '+next.start+'입니다.':''))+'</section>';
  }
  function groupLessons(items){ const by=new Map();items.forEach(o=>{if(!by.has(o.date))by.set(o.date,[]);by.get(o.date).push(o);});return [...by].map(([d,list])=>'<div class="ct-day-group"><h3>'+esc(kDate(d))+(d===today()?pill('오늘','green'):'')+'</h3>'+lessonRows(list)+'</div>').join(''); }
  /** 매주 반복하는 반 수업을 반별로 한 줄씩. 첫 수업 전이라 이번 주가 비어 있어도 등록된 시간표를 확인할 수 있다. */
  function regular(){
    const list=regularClasses(state());
    if(!list.length)return '';
    return '<section class="ct-panel ct-regular">'+panelHead('정규 반 '+list.length+'개','','가입 표시가 있는 반은 학생이 가입할 때 고를 수 있습니다.')+list.map(c=>'<div class="ct-detail-item"><div><strong>'+esc(c.name)+'</strong><small>'+esc(c.schedule+' · '+c.places.join(', ')+' · '+(c.starts>today()?kDate(c.starts)+' 시작 · ':'')+'학생 '+state().students.filter(st=>st.className===c.name).length+'명')+'</small></div>'+(c.signup?pill('가입','green'):'')+c.lessons.map(l=>btn(WEEKDAYS[weekdayIndex(l.date)]+' 수정','lesson-edit',{id:l.id},'ct-btn ct-small')).join('')+'</div>').join('')+'</section>';
  }
  function sched(){
    const end=addDays(week,6),items=occurrences(state(),week,end).sort(byTime);
    const controls=iconBtn('이전 주','week',{delta:'-7'},'back')+btn('이번 주','thisweek',{},'ct-btn ct-small')+iconBtn('다음 주','week',{delta:'7'},'chevron');
    return headline('수업 시간표','반 수업과 개인 수업을 한국 시간으로 표시합니다.',btn('수업 등록','lesson-new',{},'ct-btn ct-primary','plus'))+'<section class="ct-panel">'+panelHead(dateLabel(week,false)+' – '+dateLabel(end,false),'<div class="ct-inline">'+controls+'<label class="ct-field-inline"><span class="ct-sr">주 이동</span><input type="date" id="ct-week" value="'+esc(week)+'"></label></div>')+(groupLessons(items)||makeEmpty(week===weekStart(today())?'이번 주에 등록된 수업이 없습니다.':'이 주에 등록된 수업이 없습니다.'))+'</section>'+regular();
  }
  function grades(st,brief=false){
    const r=report(state(),st.id,month,new Date());
    const tasks=brief?r.items.slice(0,3):r.items.filter(x=>reportFilter==='scores'?x.score100!==null:reportFilter==='missing'?x.assignment.kind!=='exam'&&x.duePassed&&!x.completed:true);
    return '<section class="ct-panel ct-report">'+panelHead('월간 학습 리포트','<label class="ct-field-inline"><span class="ct-sr">리포트 월</span><input id="ct-month" type="month" value="'+esc(month)+'" required></label>')+'<div class="ct-metrics"><button type="button" data-action="metric" data-kind="scores"><span>평균 점수</span><b>'+esc(r.average===null?'—':r.average)+'<small>점</small></b></button><button type="button" data-action="metric" data-kind="missing"><span>과제 수행률</span><b>'+esc(r.completionRate===null?'—':r.completionRate)+'<small>%</small></b><em>'+r.completedCount+' / '+r.dueCount+'개 완료</em></button></div>'+(!brief?'<div class="ct-tabs ct-filter">'+[['all','전체 기록'],['scores','공개 점수'],['missing','마감 지난 미완료']].map(([id,t])=>btn(t,'report-filter',{filter:id},'ct-tab '+(reportFilter===id?'active':''))).join('')+'</div>':'')+(tasks.length?'<div class="ct-grades">'+tasks.map(item=>{
      const a=item.assignment,rec=item.record,score=rec?.score==null?(rec?'미채점':'기록 없음'):(rec.published?'':'비공개 ')+rec.score+' / '+a.maxScore+'점';
      return '<button type="button" class="ct-grade-row" data-action="record" data-id="'+esc(a.id)+'" data-student="'+esc(st.id)+'"><span><b>'+esc(a.title)+'</b><small>'+esc(workLabel(a)+' · '+a.due.replace('T',' '))+'</small></span><span>'+esc(score)+(item.score100==null?'':'<small>환산 '+esc(Math.round(item.score100*10)/10)+'점</small>')+'</span>'+pill(a.kind==='exam'?(item.completed?'응시':item.duePassed?'미응시':'마감 전'):item.completed?'완료':item.duePassed?'미완료':'마감 전',item.completed?'green':item.duePassed?'amber':'neutral')+'</button>';}).join('')+'</div>':makeEmpty('해당 학습 기록이 없습니다.'))+'</section>';
  }
  function studentBookings(st){
    const s=state(),bs=s.bookings.filter(b=>b.studentId===st.id).map(b=>({b,sl:find('slots',b.slotId)})).filter(x=>x.sl).sort((x,y)=>byTime(y.sl,x.sl));
    return '<section class="ct-panel">'+panelHead('클리닉 예약',btn('예약 등록','book-new',{student:st.id},'ct-btn ct-small','plus'))+(bs.length?bs.map(({b,sl})=>'<div class="ct-detail-item"><div><strong>'+esc(slotLabel(sl))+'</strong><small>'+esc(b.comment||'')+'</small></div>'+pill(bookingStatus(b.status),b.status==='pending'?'amber':b.status==='confirmed'?'green':'neutral')+btn('예약 보기','booking',{id:b.id},'ct-btn ct-small')+'</div>').join(''):makeEmpty('클리닉 예약이 없습니다.'))+'</section>';
  }
  function detail(st){
    return '<div class="ct-backline">'+btn('학생 명단','go',{page:'students'},'ct-back','back')+'</div>'+headline(st.name,schoolLabel(st)+' · '+st.className,btn('가입 초대','invite',{id:st.id},'ct-btn','phone')+btn('질문 대화','student-chat',{id:st.id},'ct-btn','ask')+(st.joinedAt?btn('가입 삭제','student-remove',{id:st.id},'ct-btn ct-danger'):'')+btn('정보 수정','student-edit',{id:st.id},'ct-btn','pencil')+btn('워크북 배정','workbook-new',{student:st.id},'ct-btn','book')+btn('개인 과제 등록','assignment-new',{student:st.id},'ct-btn ct-primary','plus'))+
    '<div class="ct-student-contact">'+metadata('phone',phoneLabel(st.phone))+(st.parentPhone?metadata('person','학부모 '+phoneLabel(st.parentPhone)):'')+'</div>'+
    '<div class="ct-tabs ct-profile-tabs">'+[['overview','전체'],['schedule','수업 일정'],['report','학습 리포트'],['clinics','클리닉']].map(([id,label])=>btn(label,'student-tab',{tab:id},'ct-tab '+(studentTab===id?'active':''))).join('')+'</div><div class="ct-detail-grid">'+
    (studentTab==='overview'?'<div class="ct-col">'+grades(st,true)+studentBookings(st)+'</div><div class="ct-col">'+timeline(st)+'</div>':studentTab==='schedule'?timeline(st):studentTab==='report'?grades(st):studentBookings(st))+'</div>';
  }
  function work(){
    const s=state(),rows=s.assignments.filter(a=>a.workbook?.stage!=='extra'&&(!workFilter||a.kind===workFilter)).slice().sort(sortDue);
    return headline('과제·점수','과제별 제출 현황을 확인하고 학생의 점수를 입력하세요.',btn('워크북 배정','workbook-new',{},'ct-btn','book')+btn('과제·시험 등록','assignment-new',{},'ct-btn ct-primary','plus'))+freshPanel(20)+'<section class="ct-panel">'+panelHead('과제·시험 목록',(ctx.demo?'':btn('제출 알림 설정','alerts',{},'ct-link'))+'<select aria-label="종류별 보기" id="ct-kind"><option value="">모든 종류</option>'+['online','paper','exam'].map(k=>'<option value="'+k+'" '+(workFilter===k?'selected':'')+'>'+kindLabel(k)+'</option>').join('')+'</select>')+(rows.length?'<div class="ct-table-wrap"><table class="ct-table"><thead><tr><th>과제·시험명</th><th>대상</th><th>마감 (한국 시간)</th><th>수행 현황</th><th></th></tr></thead><tbody>'+rows.map(a=>{
      const recipients=s.students.filter(st=>belongsToAssignment(s,a,st));
      const count=s.records.filter(r=>r.assignmentId===a.id&&r.completed).length,news=s.records.filter(r=>r.fresh&&(r.assignmentId===a.id||s.assignments.some(x=>x.id===r.assignmentId&&x.workbook?.parentId===a.id))).length;
      return '<tr data-action="assignment" data-id="'+esc(a.id)+'"><td><button type="button" class="ct-name-btn" data-action="assignment" data-id="'+esc(a.id)+'"><span><b>'+esc(a.title)+'</b><small>'+workLabel(a)+'</small></span></button></td><td>'+esc(targetLabel(s,a))+'</td><td class="ct-num" data-label="마감">'+esc(a.due.replace('T',' '))+'</td><td data-label="수행">'+count+' / '+recipients.length+'명'+(news?' '+pill('새 제출 '+news,'green'):'')+'</td><td>'+icon('chevron',16)+'</td></tr>';}).join('')+'</tbody></table></div>':makeEmpty('등록된 과제·시험이 없습니다.'))+(s.trash?.length?'<div class="ct-trash">'+btn('삭제한 워크북 '+s.trash.length+'개','trash',{},'ct-link')+'</div>':'')+'</section>';
  }
  function clinics(){
    const s=state(), slots=s.slots.filter(sl=>clinicFilter==='all'||(clinicFilter==='pending'?s.bookings.some(b=>b.slotId===sl.id&&b.status==='pending'):sl.date+'T'+sl.end>nowK())).slice().sort(byTime);
    return headline('클리닉','시간대별 잔여 자리와 신청 학생을 확인하세요.',btn('클리닉 개설','slot-new',{},'ct-btn ct-primary','plus'))+'<section class="ct-panel">'+panelHead('클리닉 시간대','<select aria-label="시간대 필터" id="ct-slot-filter">'+[['upcoming','예정된 시간대'],['pending','확정 대기 포함'],['all','전체 시간대']].map(([k,l])=>'<option value="'+k+'" '+(clinicFilter===k?'selected':'')+'>'+l+'</option>').join('')+'</select>')+(slots.length?slots.map(sl=>{const bs=s.bookings.filter(b=>b.slotId===sl.id&&b.status!=='cancelled');return '<div class="ct-slot-row"><div class="ct-date-block"><small>'+Number(sl.date.slice(5,7))+'월</small><b>'+Number(sl.date.slice(8))+'</b></div><div class="ct-slot-content"><strong>'+esc(sl.start+' – '+sl.end)+' <small>'+esc(sl.place)+'</small></strong><div class="ct-slotpeople">'+(bs.length?bs.map(b=>'<button type="button" data-action="booking" data-id="'+esc(b.id)+'">'+esc(studentName(s,b.studentId))+' · '+esc(bookingStatus(b.status))+'</button>').join(''):'<span>신청 학생 없음</span>')+'</div></div><div class="ct-slot-tally">'+pill(sl.remaining>0?'잔여 '+sl.remaining+'석':'정원 마감',sl.remaining?'green':'neutral')+'<small>정원 '+sl.capacity+'명</small></div>'+btn('관리','slot',{id:sl.id},'ct-btn ct-small')+'</div>';}).join(''):makeEmpty('해당하는 클리닉 시간대가 없습니다.','클리닉 개설에서 날짜와 정원을 지정하세요.'))+'</section>';
  }
  function messages(){
    return headline('질문함','학생이 앱에서 보낸 질문을 확인하고 답장하세요.')+'<div id="ct-chat-slot"></div>';
  }
  function render(force=false){
    if(!force&&dialog?.open)behind=true;
    if(disposed || (!force && (dialog?.open||busy||root.querySelector('input:focus,select:focus,textarea:focus'))))return;
    behind=false;
    const s=state(),st=studentId?find('students',studentId):null,active=titleFor(route);
    if(route==='students'&&studentId&&!st){studentId='';}
    const main=route==='students'?(st?detail(st):roster()):route==='schedule'?sched():route==='work'?work():route==='clinics'?clinics():route==='messages'?messages():home();
    const pending=s.bookings.filter(x=>x.status==='pending').length,news=freshOf(s).length;
    const topDate=new Date().toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'long',day:'numeric',weekday:'short'});
    root.innerHTML='<div class="ct-shell '+(drawer?'ct-drawer-open':'')+'"><button aria-label="메뉴 닫기" class="ct-scrim" data-action="toggle-drawer"></button><aside class="ct-sidebar"><div class="ct-identity"><div class="ct-brand-symbol">'+icon('book',24)+'</div><div><b>Classnote</b><span>차현종 영어</span></div></div><nav aria-label="선생님 메뉴">'+navigation.map(([key,i,label])=>'<button type="button" data-action="go" data-page="'+key+'" class="ct-navbtn '+(route===key?'active':'')+'" '+(route===key?'aria-current="page"':'')+'>'+icon(i,20)+'<span>'+label+'</span>'+(key==='clinics'&&pending?'<em>'+pending+'</em>':'')+(key==='work'&&news?'<em aria-label="새 제출 '+news+'건">'+news+'</em>':'')+(key==='messages'&&chat.unread?'<em>'+chat.unread+'</em>':'')+'</button>').join('')+'</nav><div class="ct-sidebar-foot">'+(ctx.demo?btn('실제 수업 관리','login',{},'ct-side-btn')+btn('학생 화면 체험','switch-role',{},'ct-side-text','phone'):btn('로그아웃','logout',{},'ct-side-text','logout'))+'<div class="ct-owner"><span class="ct-teacher-avatar">차</span><div><b>차현종 선생님</b><small>영어 수업 관리</small></div></div></div></aside><div class="ct-main"><header class="ct-topbar"><div class="ct-crumb">'+iconBtn('메뉴 열기','toggle-drawer',{},'menu')+icon('book',16)+'<span>차현종 영어</span><i>/</i><b>'+esc(active)+'</b></div><div class="ct-top-right">'+(ctx.demo?'<span class="ct-demo-mini">체험용</span>':'')+icon('cal',15)+'<span>'+esc(topDate)+'</span></div></header><main class="ct-content">'+main+'</main></div><div class="ct-toasts" aria-live="polite" role="status"></div></div>';
    shownUnread=chat.unread;
    const slot=root.querySelector('#ct-chat-slot');if(slot){slot.replaceWith(chatView.el);chatView.refresh();}
  }
  function notify(t){
    const el=root.querySelector('.ct-toasts');if(!el)return;clearTimeout(toastId);el.textContent=t;el.classList.add('ct-toast-on');toastId=setTimeout(()=>el.classList.remove('ct-toast-on'),3500);
  }
  function close(){
    if(!dialog)return;const restore=lastFocus;dialog.close?.();dialog.remove();dialog=null;lastFocus=null;stats=null;
    if(behind)render(true);
    if(restore?.isConnected)restore.focus({preventScroll:true});
  }
  function openModal(title,body,footer='',form=null){
    const origin=dialog?lastFocus:document.activeElement;close();lastFocus=origin;
    const d=document.createElement('dialog'); d.className='ct-dialog';d.setAttribute('aria-labelledby','ct-dialog-title');
    d.innerHTML='<div class="ct-dialog-head"><h2 id="ct-dialog-title">'+esc(title)+'</h2>'+iconBtn('닫기','close',{},'close')+'</div><form class="ct-dialog-form"><div class="ct-dialog-body">'+body+'</div><div class="ct-error" role="alert" hidden></div>'+(footer?'<div class="ct-dialog-foot">'+footer+'</div>':'')+'</form>';
    root.append(d);dialog=d;d.showModal();d.addEventListener('cancel',e=>{e.preventDefault();if(!busy)close();});d.addEventListener('click',e=>{if(e.target===d&&!busy){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close();}});
    const el=d.querySelector('form');adaptForm(el);
    if(form){el.addEventListener('submit',async e=>{e.preventDefault();if(busy||!el.reportValidity())return;const f=Object.fromEntries(new FormData(el).entries());await commit(form.build(f),form.after);});}
    else el.addEventListener('submit',e=>e.preventDefault());
    requestAnimationFrame(()=>{if(d.open){const target=el.querySelector('input:not([type=hidden]):not(:disabled),select:not(:disabled),textarea');(target || d.querySelector('button'))?.focus({preventScroll:true});}});
  }
  function showForm(conf,after){
    openModal(conf.title,conf.body,btn('닫기','close')+'<button type="submit" class="ct-btn ct-primary">'+esc(conf.button)+'</button>',{build:conf.build,after});
  }
  function modalErr(message){
    if(!dialog?.open){notify(message);return;}const e=dialog.querySelector('.ct-error');e.hidden=false;e.textContent=message;e.scrollIntoView({block:'nearest'});
  }
  async function commit(action,after){
    if(busy)return;busy=true;
    const buttons=dialog?[...dialog.querySelectorAll('button')]:[];for(const b of buttons)b.disabled=true;
    try{
      await ctx.act(action);busy=false;close();render(true);if(after)after();notify('변경 사항을 저장했습니다.');
    }catch(e){busy=false;for(const b of buttons)b.disabled=false;modalErr(e.message||'저장하지 못했습니다. 다시 시도해 주세요.');}
  }
  function confirmAction(title,body,a,after){
    openModal(title,'<p class="ct-confirm-text">'+esc(body)+'</p>',btn('돌아가기','close')+'<button class="ct-btn ct-primary" type="submit">'+esc(title)+'</button>',{build:()=>a,after});
  }
  function occBy(id,date){
    const l=find('lessons',id);if(!l)return null;
    const x=l.overrides?.[date]||{}, actual=x.date||date;
    return occurrences(state(),actual,actual).find(o=>o.lessonId===id&&o.originalDate===date)||{...l,...x,lessonId:id,originalDate:date,date:actual};
  }
  function occModal(o){
    if(!o)return;const l=find('lessons',o.lessonId);
    const body='<div class="ct-modal-title">'+pill(l?.weekly?'매주 반복':'일회성',l?.weekly?'green':'blue')+'<h3>'+esc(o.title)+'</h3><p>'+esc(targetLabel(state(),o))+'</p></div><div class="ct-read-lines">'+metadata('cal',kDate(o.date))+metadata('clock',o.start+' – '+o.end)+metadata('place',o.place)+'</div>'+(l?.weekly?'<p class="ct-help">선택한 '+esc(dateLabel(o.originalDate,false))+' 회차에만 적용됩니다.</p>':'');
    const dat={id:o.lessonId,date:o.originalDate};
    openModal('수업 상세',body,btn(o.cancelled?'회차 재개':'이 회차 휴강',o.cancelled?'occ-resume':'occ-cancel',dat,'ct-btn ct-danger')+btn('이 회차 일정 변경','occ-move',dat,'ct-btn ct-primary','pencil'));
  }
  function workbookStatus(a,st){
    const s=state(),r=s.records.find(x=>x.assignmentId===a.id&&x.studentId===st.id);
    if(!r?.submittedAt)return r?.started?'푸는 중':'제출 전';
    const extras=s.assignments.filter(x=>x.workbook?.parentId===a.id&&x.targetId===st.id);
    const left=extras.filter(x=>!s.records.some(q=>q.assignmentId===x.id&&q.submittedAt)).length;
    return r.result.correct+' / '+r.result.total+' 정답'+(r.result.review?' · 확인할 답 '+r.result.review:'')+' · '+(extras.length?'추가문항 '+extras.reduce((n,x)=>n+x.workbook.items.length,0)+'개 '+(left?'제출 전':'완료'):'추가문항 없음');
  }
  function workbookModal(a,sid,parent){
    if(!a||!find('students',sid))return;
    openModal(workLabel(a)+' 채점 결과','<div class="ct-modal-title"><h3>'+esc(studentName(state(),sid))+'</h3><p>'+esc(a.title)+'</p></div><div data-workbook></div>',parent?btn('워크북 결과로','record',{id:parent,student:sid,return:'assignment'}):btn('학생 목록으로','assignment',{id:a.id})+btn('과제 정보 수정','assignment-edit',{id:a.id},'ct-btn','pencil'));
    mountWorkbookReview(dialog.querySelector('[data-workbook]'),{assignmentId:a.id,studentId:sid},{open:ctx.openWorkbook,act:ctx.act,photo:ctx.workbookPhoto,notify,openExtra:id=>workbookModal(find('assignments',id),sid,a.id)});
  }
  function assignmentModal(a){
    if(!a)return;const s=state(),sts=s.students.filter(st=>belongsToAssignment(s,a,st)).sort(localSort);
    const rows=sts.length?sts.map((st,i)=>{if(a.workbook)return '<div class="ct-person-record">'+avatar(st.name,i)+'<div><b>'+esc(st.name)+'</b><small>'+esc(workbookStatus(a,st))+'</small></div>'+btn('답안 보기','record',{id:a.id,student:st.id},'ct-btn ct-small')+'</div>';const r=s.records.find(x=>x.assignmentId===a.id&&x.studentId===st.id);return '<div class="ct-person-record">'+avatar(st.name,i)+'<div><b>'+esc(st.name)+'</b><small>'+esc(r?(r.completed?(a.kind==='exam'?'응시':'완료'):(a.kind==='exam'?'미응시':'미완료'))+' · '+(r.score==null?'미채점':r.score+'점'+(r.published?' · 공개':' · 비공개')):'기록 없음')+'</small></div>'+btn('기록 입력','record',{id:a.id,student:st.id,return:'assignment'},'ct-btn ct-small')+'</div>';}).join(''):makeEmpty('배정된 학생이 없습니다.');
    openModal('과제·시험 상세','<div class="ct-modal-title">'+pill(workLabel(a),'green')+'<h3>'+esc(a.title)+'</h3><p>'+esc(targetLabel(s,a)+' · '+a.maxScore+'점 만점')+'</p></div><div class="ct-read-lines">'+metadata('clock',a.due.replace('T',' ')+' 마감')+'</div>'+(a.description?'<p class="ct-help">'+esc(a.description)+'</p>':'')+''+(a.workbook?.stage==='main'?'<div class="ct-wb-actions">'+btn('결과 통계·엑셀','workbook-stats',{id:a.id},'ct-btn ct-primary','grid')+'</div>':'')+'<h4 class="ct-subhead">학생별 학습 기록</h4>'+rows,(a.workbook?.stage==='main'?btn('답안지 PDF','workbook-sheet',{id:a.id},'ct-btn','book')+btn('학생별 추가문항 PDF','workbook-print',{id:a.id},'ct-btn','book')+btn('삭제','workbook-delete',{id:a.id},'ct-btn ct-danger'):'')+btn('과제 정보 수정','assignment-edit',{id:a.id},'ct-btn','pencil'));
  }
  /** 반 전체가 많이 틀린 문항과 취약 개념. 학생을 누르면 그 학생의 채점 결과로 간다. */
  function statsModal(a){
    if(!a)return;
    openModal('워크북 결과 통계','<div class="ct-modal-title"><h3>'+esc(a.title)+'</h3><p>'+esc(targetLabel(state(),a))+'</p></div><div data-stats></div>',btn('학생 목록으로','assignment',{id:a.id})+btn('엑셀로 저장','stats-save',{},'ct-btn ct-primary'));
    stats=mountWorkbookStats(dialog.querySelector('[data-stats]'),{open:scope=>ctx.workbookStats({assignmentId:a.id,scope}),notify,
      openStudent:(id,sid,stage)=>{
        const extra=stage==='extra'&&state().assignments.find(x=>x.workbook?.parentId===id&&x.targetId===sid&&state().records.some(r=>r.assignmentId===x.id&&r.submittedAt));
        dispatch({dataset:{action:'record',id:extra?extra.id:id,student:sid}});
      }});
  }
  function deleteModal(a){
    const s=state(),done=s.records.filter(r=>r.assignmentId===a.id&&r.submittedAt).length;
    confirmAction('워크북 삭제',a.title+' · '+targetLabel(s,a)+'\n'+(done?'이미 제출한 학생이 '+done+'명 있습니다. 답안, 점수, 추가문항이 학생 화면과 리포트에서 함께 사라집니다.':'아직 제출한 학생이 없습니다. 학생 화면에서 바로 사라집니다.')+'\n30일 안에는 과제·점수 화면 아래의 ‘삭제한 워크북’에서 그대로 되돌릴 수 있습니다.',{type:'workbook.delete',assignmentId:a.id});
  }
  function trashModal(){
    const s=state(),list=(s.trash||[]).slice().sort((x,y)=>y.deletedAt.localeCompare(x.deletedAt));
    openModal('삭제한 워크북','<p class="ct-help">삭제하고 30일이 지나면 답안과 점수까지 완전히 지워집니다.</p>'+list.map(x=>'<div class="ct-person-record"><div><b>'+esc(x.title)+'</b><small>'+esc(targetLabel(s,x)+' · 제출 '+x.submitted+'명 · '+submittedLabel(x.deletedAt)+' 삭제')+'</small></div>'+btn('되돌리기','workbook-restore',{id:x.id},'ct-btn ct-small')+'</div>').join(''),btn('닫기','close'));
  }
  /** 제출 알림 설정: PC 알림창, 이 휴대폰 푸시, 켜 둔 휴대폰 수 */
  function alertsModal(note=''){
    const st=push.status,total=st?st.devices.android+st.devices.ios:0,line=(title,text,button)=>'<div class="ct-person-record"><div><b>'+esc(title)+'</b><small>'+esc(text)+'</small></div>'+button+'</div>';
    const ready=st?.ready[push.platform];
    const phone=push.native
      ?line('이 휴대폰',push.on?'앱을 닫아도 알림이 옵니다.':!st?'서버 상태를 확인하지 못했습니다. 잠시 후 다시 열어 주세요.':ready?'앱을 닫아도 학생이 제출하면 알림이 옵니다.':'서버에 푸시 키를 등록하면 켤 수 있습니다.',push.on?btn('시험 알림','push-test',{},'ct-btn ct-small')+btn('끄기','push-off',{},'ct-btn ct-small'):ready?btn('켜기','push-on',{},'ct-btn ct-small ct-primary'):'')
      :line('휴대폰','앱에서 선생님으로 로그인한 뒤 이 창을 열면 켤 수 있습니다.','');
    openModal('제출 알림 설정','<p class="ct-help">새 제출은 운영 홈과 과제·점수에 늘 표시됩니다. 아래를 켜면 화면을 보고 있지 않을 때도 알려 드립니다.</p>'+
      (canPopup()?line('이 PC의 알림창',ctx.submitPopup()?'이 창을 열어 두는 동안 알림창이 뜹니다.':'다른 창을 보고 있어도 새 제출을 알려 드립니다.',btn(ctx.submitPopup()?'끄기':'켜기','popup',{},'ct-btn ct-small'+(ctx.submitPopup()?'':' ct-primary'))):'')+phone+
      (total?line('알림을 켠 휴대폰 '+total+'대','잃어버리거나 바꾼 휴대폰이 있으면 모두 끄고 다시 켜 주세요.',btn('모두 끄기','push-clear',{},'ct-btn ct-small ct-danger')):''),btn('닫기','close'));
    if(note)modalErr(note);
  }
  async function pushAction(work,done){
    if(busy)return;
    for(const b of dialog?.querySelectorAll('button')||[])b.disabled=true;
    const inside=Boolean(dialog?.open);let note='';
    try{await work();}catch(e){note=e?.message||'알림 설정을 바꾸지 못했습니다.';}
    if(disposed)return;
    if(inside&&dialog?.open)alertsModal(note);
    if(!inside)render(true);
    notify(note||done);
  }
  async function togglePopup(){
    if(ctx.submitPopup()){ctx.submitPopup(false);alertsModal();return;}
    const answer=await Notification.requestPermission();
    if(answer==='granted')ctx.submitPopup(true);
    alertsModal(answer==='granted'?'':'브라우저 주소창 옆의 사이트 설정에서 알림을 허용해 주세요.');
  }
  function slotModal(sl){
    if(!sl)return;const s=state(),bs=s.bookings.filter(b=>b.slotId===sl.id);
    const body='<div class="ct-modal-title">'+pill('잔여 '+sl.remaining+' / '+sl.capacity+'석','green')+'<h3>'+esc(dateLabel(sl.date)+' '+sl.start)+'</h3><p>'+esc(sl.start+'–'+sl.end+' · '+sl.place)+'</p></div><p class="ct-help">학생 변경·취소 기한 '+esc(sl.changeUntil.replace('T',' '))+'</p><h4 class="ct-subhead">신청 학생</h4>'+(bs.length?bs.map((b,i)=>'<div class="ct-person-record">'+avatar(studentName(s,b.studentId),i)+'<div><b>'+esc(studentName(s,b.studentId))+'</b><small>'+esc(bookingStatus(b.status))+'</small></div>'+btn('예약 보기','booking',{id:b.id},'ct-btn ct-small')+'</div>').join(''):makeEmpty('신청한 학생이 없습니다.'));
    openModal('클리닉 시간대',body,btn('일정 조정','slot-edit',{id:sl.id})+(sl.remaining>0&&sl.date+'T'+sl.start>nowK()?btn('학생 예약','book-new',{slot:sl.id},'ct-btn ct-primary','plus'):''));
  }
  function bookingModal(b){
    if(!b)return;const sl=find('slots',b.slotId);if(!sl)return;
    const ended=sl.date+'T'+sl.end<=nowK(),active=b.status!=='cancelled',fu=state().assignments.find(a=>a.id===b.followupAssignmentId);
    openModal('예약 상세','<div class="ct-modal-title">'+pill(bookingStatus(b.status),b.status==='confirmed'?'green':b.status==='pending'?'amber':'neutral')+'<h3>'+esc(studentName(state(),b.studentId))+'</h3><p>'+esc(slotLabel(sl))+'</p></div><p class="ct-help">학생 변경·취소 기한 '+esc(sl.changeUntil.replace('T',' '))+'</p>'+(b.comment?'<div class="ct-submission"><small>클리닉 코멘트</small><p>'+esc(b.comment)+'</p></div>':'')+(fu?'<div class="ct-submission"><small>후속 과제</small><p>'+esc(fu.title)+'</p></div>':''),
    (active&&!ended?btn('예약 취소','booking-cancel',{id:b.id},'ct-btn ct-danger')+btn('시간 변경','booking-move',{id:b.id}):'')+(b.status==='pending'?btn('예약 확정','confirm',{id:b.id},'ct-btn ct-primary','check'):'')+(b.status==='confirmed'&&ended?btn('피드백 작성','feedback',{id:b.id},'ct-btn ct-primary','pencil'):'')+(!active?btn('닫기','close'):''));
  }

  function dispatch(b){
    const d=b.dataset,id=d.id,student=d.student,a=d.action;
    if(a==='close'){close();return;}
    if(a==='toggle-drawer'){drawer=!drawer;root.querySelector('.ct-shell')?.classList.toggle('ct-drawer-open',drawer);return;}
    if(a==='go'){if(d.page==='clinics')clinicFilter='upcoming';goto(d.page);return;}
    if(a==='student'){goto('students',id);return;}
    if(a==='login'){ctx.enterLive();return;}
    if(a==='logout'){ctx.logout();return;}
    if(a==='switch-role'){ctx.switchRole();return;}
    if(a==='student-tab'){studentTab=d.tab;reportFilter='all';render(true);return;}
    if(a==='metric'){studentTab='report';reportFilter=d.kind;render(true);return;}
    if(a==='report-filter'){reportFilter=d.filter;render(true);return;}
    if(a==='student-period'){studentFrom=addDays(studentFrom,Number(d.delta));render(true);return;}
    if(a==='week'||a==='thisweek'){week=a==='week'?addDays(week,Number(d.delta)):weekStart(today());render(true);return;}
    if(a==='student-new'){const before=new Set(state().students.map(x=>x.id));showForm(studentForm(state()),()=>{const n=find('students',ctx.lastResult?.id)||state().students.find(x=>!before.has(x.id));if(n){goto('students',n.id);if(!ctx.demo)inviteStudent(n.id);}});return;}
    if(a==='invite'||a==='invite-renew'){inviteStudent(id,a==='invite-renew');return;}
    if(a==='invite-all'){inviteAll();return;}
    if(a==='invite-copy'){const st=find('students',id),v=invited.get(id);if(st&&v)copyText(inviteText(st,v)).then(()=>{b.textContent='복사했어요';},e=>modalErr(e.message));return;}
    if(a==='student-chat'){goto('messages');chatView.openStudent(id);return;}
    if(a==='student-edit'){showForm(studentForm(state(),find('students',id)));return;}
    if(a==='student-remove'){const st=find('students',id);confirmAction('가입 삭제',st.name+' 학생을 명단에서 지우고 로그인을 끊을까요? 주고받은 질문도 함께 지워지며 되돌릴 수 없습니다. 과제 기록이나 예약이 있으면 지워지지 않습니다.',{type:'student.remove',id},()=>goto('students'));return;}
    if(a==='enrollment'){enrollmentDialog(id);return;}
    if(a==='enrollment-register'){
      const r=(ctx.enrollments||[]).find(x=>x.id===id);if(!r)return;
      const conf=studentForm(state(),{name:r.name,phone:r.phone,fixedPhone:true});
      showForm(conf,()=>{const st=find('students',ctx.lastResult?.id);if(st)goto('students',st.id);if((ctx.enrollments||[]).some(x=>x.id===id))enrollmentDialog(id);});return;
    }
    if(a==='enrollment-deny'){openModal('가입 요청 거절','<p class="ct-confirm-text">이 기기의 가입 요청을 거절할까요?</p>',btn('돌아가기','enrollment',{id})+btn('요청 거절','enrollment-reject',{id},'ct-btn ct-danger'));return;}
    if(a==='enrollment-reject'||a==='enrollment-approve'){decideEnrollment(id,a==='enrollment-approve');return;}
    if(a==='lesson-new'){showForm(lessonForm(state(),student,route==='schedule'&&week!==weekStart(today())?week:today()));return;}
    if(a==='lesson-edit'){const l=find('lessons',id);if(l)showForm(lessonForm(state(),undefined,undefined,l));return;}
    if(a==='occ'||a.startsWith('occ-')){const o=occBy(id,d.date);if(!o)return;
      if(a==='occ')occModal(o);else if(a==='occ-move')showForm(changeLessonForm(o));else confirmAction(a==='occ-cancel'?'이 회차 휴강':'회차 재개',dateLabel(o.date)+' '+o.title,{type:'lesson.change',lessonId:id,originalDate:d.date,date:o.date,start:o.start,end:o.end,place:o.place,cancelled:a==='occ-cancel'});
      return;
    }
    if(a==='assignment-new'){showForm(assignmentForm(state(),student));return;}
    if(a==='workbook-new'){showForm(workbookForm(state(),ctx.workbooks,student),()=>assignmentModal(find('assignments',ctx.lastResult?.id)));return;}
    if(a==='workbook-sheet'){
      // 이름 칸이 빈 답안지 한 벌. 반 인원만큼 양면으로 복사해 나눠 준다.
      const ass=find('assignments',id),st=ass&&state().students.find(x=>belongsToAssignment(state(),ass,x));
      if(!st){notify('배정된 학생이 없습니다.');return;}
      ctx.openWorkbook({assignmentId:id,studentId:st.id}).then(d=>printAnswerSheet(d),e=>notify(e?.message||'답안지를 불러오지 못했습니다.'));
      return;
    }
    if(a==='workbook-print'){
      // 이 워크북에서 추가문항을 받은 학생마다 한 부씩, 학생별로 쪽을 나눠 인쇄한다.
      const s=state(),list=s.assignments.filter(x=>x.workbook?.parentId===id).sort((x,y)=>studentName(s,x.targetId).localeCompare(studentName(s,y.targetId),'ko'));
      if(!list.length){notify('아직 추가문항이 배정된 학생이 없습니다.');return;}
      Promise.all(list.map(x=>ctx.openWorkbook({assignmentId:x.id,studentId:x.targetId}))).then(printWorkbooks,e=>notify(e?.message||'인쇄할 내용을 불러오지 못했습니다.'));
      return;
    }
    if(a==='workbook-stats'){statsModal(find('assignments',id));return;}
    if(a==='stats-save'){stats?.save();return;}
    if(a==='workbook-delete'){const ass=find('assignments',id);if(ass)deleteModal(ass);return;}
    if(a==='workbook-restore'){commit({type:'workbook.restore',assignmentId:id});return;}
    if(a==='trash'){trashModal();return;}
    if(a==='alerts'){alertsModal();return;}
    if(a==='popup'){togglePopup();return;}
    if(a==='push-later'){push.later();render(true);notify('과제·점수의 ‘제출 알림 설정’에서 언제든 켤 수 있습니다.');return;}
    if(a==='push-on'){pushAction(()=>push.enable(),'이 휴대폰으로 제출 알림을 보내 드립니다.');return;}
    if(a==='push-off'){pushAction(()=>push.disable(),'이 휴대폰의 제출 알림을 껐습니다.');return;}
    if(a==='push-test'){pushAction(()=>push.test(),'시험 알림을 보냈습니다. 몇 초 안에 도착합니다.');return;}
    if(a==='push-clear'){pushAction(()=>push.clearAll(),'모든 휴대폰의 제출 알림을 껐습니다.');return;}
    if(a==='seen-all'){markSeen(freshOf(state()).map(x=>x.r.id));return;}
    if(a==='assignment'){assignmentModal(find('assignments',id));return;}
    if(a==='assignment-edit'){const ass=find('assignments',id);showForm(assignmentForm(state(),null,ass),()=>assignmentModal(find('assignments',id)));return;}
    if(a==='record'){const ass=find('assignments',id);
      markSeen(state().records.filter(r=>r.fresh&&r.assignmentId===id&&r.studentId===student).map(r=>r.id));
      if(ass?.workbook){workbookModal(ass,student,ass.workbook.parentId);return;}if(ass)showForm(recordForm(state(),ass,student),d.return==='assignment'?()=>assignmentModal(find('assignments',id)):undefined);return;}
    if(a==='slot-new'){showForm(slotForm());return;}
    if(a==='slot-edit'){showForm(slotForm('',find('slots',id)));return;}
    if(a==='slot'){slotModal(find('slots',id));return;}
    if(a==='book-new'){showForm(bookForm(state(),student,d.slot));return;}
    if(a==='booking'){bookingModal(find('bookings',id));return;}
    if(a==='booking-move'){showForm(bookForm(state(),null,null,find('bookings',id)),()=>bookingModal(find('bookings',id)));return;}
    if(a==='booking-cancel'){const bk=find('bookings',id),sl=find('slots',bk.slotId);confirmAction('예약 취소',studentName(state(),bk.studentId)+' · '+slotLabel(sl),{type:'booking.cancel',bookingId:id});return;}
    if(a==='confirm'){const bk=find('bookings',id),sl=find('slots',bk.slotId);confirmAction('예약 확정',studentName(state(),bk.studentId)+' · '+slotLabel(sl),{type:'booking.confirm',bookingId:id});return;}
    if(a==='feedback'){const bk=find('bookings',id);showForm(feedbackForm(state(),bk,find('slots',bk.slotId)));return;}
  }
  const events=new AbortController(),opts={signal:events.signal};
  function owned(){return !disposed&&root.querySelector('.ct-shell');}
  root.addEventListener('click',e=>{if(!owned()||busy)return;const b=e.target.closest('[data-action]');if(b && root.contains(b))dispatch(b);},opts);
  root.addEventListener('change',e=>{if(!owned())return;const el=e.target;if(el.id==='ct-month'&&/^\d{4}-\d{2}$/.test(el.value)){month=el.value;render(true);}if(el.id==='ct-week'&&el.value){week=weekStart(el.value);render(true);}if(el.id==='ct-student-from'&&el.value){studentFrom=el.value;render(true);}if(el.id==='ct-kind'){workFilter=el.value;render(true);}if(el.id==='ct-slot-filter'){clinicFilter=el.value;render(true);}},opts);
  root.addEventListener('input',e=>{if(!owned())return;if(e.target.id==='ct-quick-search'){root.querySelector('#ct-quick-result').innerHTML=listStudents(true,e.target.value);}if(e.target.id==='ct-roster-search'){query=e.target.value;root.querySelector('#ct-roster-result').innerHTML=listStudents(false,query);}},opts);
  if(typeof root.__ctUnmount==='function')root.__ctUnmount();
  root.__ctUnmount=()=>{disposed=true;offBadge();chatView.destroy();chat.close();close();clearTimeout(toastId);events.abort();window.removeEventListener('popstate',pop);};
  render(true);
  return ()=>{render(false);announce();};
}
