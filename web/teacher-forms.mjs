import { appliesTo, WEEKDAYS, firstOnWeekday, weekdayIndex } from '/domain.mjs';

export const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const local = t => new Date(t + 32400000).toISOString().slice(0,16);
export const nowK = () => local(Date.now());
export const today = () => nowK().slice(0,10);
export const addDays = (d,n) => { const t = new Date(d+'T00:00:00Z'); t.setUTCDate(t.getUTCDate()+n); return t.toISOString().slice(0,10); };
export const dateLabel = (d,weekday = true) => new Date(d+'T00:00:00+09:00').toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul',month:'long',day:'numeric',...(weekday?{weekday:'short'}:{})});
export const phoneLabel = v => String(v || '').replace(/^(\d{3})(\d{3,4})(\d{4})$/,'$1-$2-$3');
export const kindLabel = k => ({online:'앱 제출',paper:'종이 과제',exam:'시험'}[k] || '과제');
export const workLabel = a => a.workbook?(a.workbook.stage==='extra'?'추가문항':'워크북'):kindLabel(a.kind);
export const studentName = (s,id) => s.students.find(x=>x.id===id)?.name || '학생';
export const schoolLabel = s => [s.school,s.grade].filter(Boolean).join(' · ') || '학교 미입력';
export const targetLabel = (s,o) => o.targetType==='class'? o.targetId : studentName(s,o.targetId)+' · 개인';
export const bookingStatus = status => ({pending:'확정 대기',confirmed:'확정',cancelled:'취소'}[status] || '');
export const pill = (label,tone='neutral') => '<span class="ct-pill ct-'+esc(tone)+'">'+esc(label)+'</span>';
export const actBtn=(label,action,data={},style='ct-btn',icon='')=>'<button type="button" class="'+style+'" data-action="'+esc(action)+'" '+Object.entries(data).map(([k,v])=>'data-'+esc(k)+'="'+esc(v)+'"').join(' ')+'>'+icon+esc(label)+'</button>';
const attr = (k,v) => v===undefined || v===null ? '' : ' '+k+'="'+esc(v)+'"';
const field = (label,html) => '<label class="ct-field"><span>'+label+'</span>'+html+'</label>';
const input = (name,value,type='text',more='')=>'<input name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+more+'>';
const option = (k,v,selected) => '<option value="'+esc(k)+'"'+(k===selected?' selected':'')+'>'+esc(v)+'</option>';
const select = (name,options,selected,more='') => '<select name="'+name+'" '+more+'>'+options.map(([k,v])=>option(k,v,selected)).join('')+'</select>';
const two=(a,b)=>'<div class="ct-fields-two">'+a+b+'</div>';
const area=(name,value,more='')=>'<textarea rows="3" name="'+name+'" '+more+'>'+esc(value)+'</textarea>';
export const formFields = {field,input,option,select,two,area};
export const makeEmpty=(title,description='')=>'<div class="ct-empty"><strong>'+esc(title)+'</strong>'+(description?'<p>'+esc(description)+'</p>':'')+'</div>';
const classNames = s=>[...new Set([...s.students.map(x=>x.className),...s.lessons.filter(x=>x.targetType==='class').map(x=>x.targetId),...s.assignments.filter(x=>x.targetType==='class').map(x=>x.targetId)])].filter(Boolean).sort((a,b)=>a.localeCompare(b,'ko'));
const classInput=(state,name,value)=>input(name,value,'text','required maxlength="80" list="ct-class-list" placeholder="예: 고2 심화반"')+'<datalist id="ct-class-list">'+classNames(state).map(x=>option(x,x,'')).join('')+'</datalist>';
function target(state,studentId,o={}) {
  if(o.id && o.kind) return '<div class="ct-form-context"><b>배정 대상</b><span>'+esc(targetLabel(state,o))+'</span></div>'+input('targetType',o.targetType,'hidden')+input('targetId',o.targetId,'hidden');
  const type=studentId?'student':o.targetType || 'class', id=studentId || o.targetId || '';
  if(studentId) return '<div class="ct-form-context">'+pill('개인','green')+'<b>'+esc(studentName(state,studentId))+'</b></div>'+input('targetType','student','hidden')+input('targetId',studentId,'hidden');
  const people=state.students.map(x=>[x.id,x.name+' · '+x.className+' · '+phoneLabel(x.phone)]);
  return field('대상',select('targetType',[['class','반 전체'],['student','학생 한 명']],type))+'<div data-target="class" '+(type==='class'?'':'hidden')+'>'+field('소속 반',classInput(state,'classTarget',type==='class'?id:''))+'</div><div data-target="student" '+(type==='student'?'':'hidden')+'>'+field('학생',select('studentTarget',[['','학생 선택'],...people],type==='student'?id:'','required'))+'</div>';
}
function convertTarget(f){ if(f.targetId) return {targetType:f.targetType,targetId:f.targetId}; return {targetType:f.targetType,targetId:f.targetType==='class'?f.classTarget:f.studentTarget}; }
export function studentForm(s,o={}) {
  return {title:o.id?'학생 정보 수정':'학생 등록',button:o.id?'변경 저장':'학생 등록',body:two(field('이름',input('name',o.name,'text','required maxlength="80" autocomplete="off"')),field('휴대폰 번호',input('phone',o.phone,'tel','required placeholder="010-0000-0000"'+(o.fixedPhone?' readonly':''))))+two(field('학교 <small>선택</small>',input('school',o.school,'text','maxlength="100"')),field('학년 <small>선택</small>',input('grade',o.grade,'text','maxlength="24" placeholder="예: 고2"')))+field('소속 반',classInput(s,'className',o.className))+field('학부모 연락처 <small>선택</small>',input('parentPhone',o.parentPhone,'tel','placeholder="010-0000-0000"')),...actionMaker(f=>({type:'student.save',...(o.id?{id:o.id}:{}),...f}))};
}
const actionMaker=fn=>({build:fn});
const weekdayPicker=day=>'<fieldset class="ct-field ct-weekdays"><legend>수업 요일 <small>여러 개 선택할 수 있습니다</small></legend><div>'+WEEKDAYS.map((label,i)=>'<label><input type="checkbox" name="weekday'+i+'" data-weekday="'+i+'" aria-label="'+label+'요일" '+(i===day?'checked':'')+'><span>'+label+'</span></label>').join('')+'</div><p class="ct-help" data-weekday-summary aria-live="polite"></p></fieldset>';
export function lessonForm(s,studentId,date,existing={}) {
  const o=existing,first=o.date||date||today(),weekly=o.id?o.weekly:!studentId;
  return {title:o.id?'수업 정보 수정':'수업 등록',button:'수업 저장',body:target(s,studentId,o)+field('수업명',input('title',o.title,'text','required maxlength="120" placeholder="예: 구문 독해 심화"'))+field('반복',select('repeat',[['weekly','매주 반복'],['once','반복 없음']],weekly?'weekly':'once'))+(o.id?'':'<div data-weekly>'+weekdayPicker(weekdayIndex(first))+'</div>')+field('<span data-date-label>수업 날짜</span>',input('date',first,'date','required'))+two(field('시작 시간',input('start',o.start||'17:00','time','required')),field('종료 시간',input('end',o.end||'18:30','time','required')))+field('장소',input('place',o.place,'text','required maxlength="120" placeholder="예: 2강의실"'))+'<div data-weekly>'+field('반복 종료일 <small>선택</small>',input('until',o.until,'date'))+(studentId?'':'<label class="ct-check"><input type="checkbox" name="signup" '+(!o.id||o.signup?'checked':'')+'>학생 가입 화면의 반 목록에 표시 (반 전체 수업만)</label>')+'</div>',...actionMaker(f=>{
    const repeats=f.repeat==='weekly';
    return {type:'lesson.save',...(o.id?{id:o.id}:{}),...convertTarget(f),title:f.title,date:f.date,start:f.start,end:f.end,place:f.place,weekly:repeats,until:repeats?f.until:'',signup:repeats&&f.signup==='on',...(repeats&&!o.id?{weekdays:WEEKDAYS.map((_,i)=>i).filter(i=>f['weekday'+i])}:{})};
  })};
}
export function changeLessonForm(o) {
  return {title:'이 회차 일정 변경',button:'변경 저장',body:'<div class="ct-form-context"><b>'+esc(o.title)+'</b><span>'+esc(dateLabel(o.date)+' · '+o.start+'–'+o.end)+'</span></div>'+field('변경할 날짜',input('date',o.date,'date','required'))+two(field('시작 시간',input('start',o.start,'time','required')),field('종료 시간',input('end',o.end,'time','required')))+field('장소',input('place',o.place,'text','required maxlength="120"')),...actionMaker(f=>({type:'lesson.change',lessonId:o.lessonId,originalDate:o.originalDate,cancelled:false,...f}))};
}
export function assignmentForm(s,studentId,o={}) {
  return {title:o.id?'과제·시험 수정':'과제·시험 등록',button:'저장',body:target(s,studentId,o)+(o.workbook?input('kind',o.kind,'hidden')+input('maxScore',o.maxScore,'hidden'):two(field('종류',select('kind',[['online','앱 제출 과제'],['paper','종이 과제'],['exam','시험']],o.kind||'online')),field('만점',input('maxScore',o.maxScore??100,'number','required min="0.01" step="any"'))))+field('제목',input('title',o.title,'text','required maxlength="150" placeholder="예: 6강 어휘 테스트"'))+field('마감 일시',input('due',o.due||addDays(today(),3)+'T23:59','datetime-local','required'))+field('안내 <small>선택</small>',area('description',o.description,'maxlength="5000"')),...actionMaker(f=>({type:'assignment.save',...(o.id?{id:o.id}:{}),...convertTarget(f),kind:f.kind,title:f.title,due:f.due,maxScore:Number(f.maxScore),description:f.description}))};
}
export function workbookForm(s,books,studentId) {
  return {title:'워크북 배정',button:'워크북 배정',body:field('워크북',select('workbookId',books.map(b=>[b.id,b.title+' · '+b.total+'문항']),books[0]?.id,'required'))+target(s,studentId)+field('마감 일시',input('due',addDays(today(),7)+'T23:59','datetime-local','required'))+two(field('틀린 문항 하나에 추가문항',select('perWrong',[['1','1개까지'],['2','2개까지'],['3','3개까지']],'2')),field('추가문항 마감',select('extraDays',[['1','제출 다음 날'],['2','제출 2일 뒤'],['3','제출 3일 뒤'],['5','제출 5일 뒤'],['7','제출 7일 뒤']],'3')))+'<p class="ct-help">학생이 제출하면 바로 채점하고, 틀린 문항에 맞는 추가문항을 그 학생의 과제로 배부합니다.</p>',...actionMaker(f=>({type:'workbook.assign',workbookId:f.workbookId,...convertTarget(f),due:f.due,perWrong:Number(f.perWrong),extraDays:Number(f.extraDays)}))};
}
export function recordForm(state,ass,studentId) {
  const rec=state.records.find(r=>r.assignmentId===ass.id && r.studentId===studentId);
  return {title:'학습 기록 입력',button:'기록 저장',body:'<div class="ct-form-context"><b>'+esc(studentName(state,studentId))+'</b><span>'+esc(ass.title)+'</span></div>'+(rec?.submission?'<div class="ct-submission"><small>학생 제출 답안</small><p>'+esc(rec.submission)+'</p></div>':'')+field(ass.kind==='exam'?'응시 여부':'과제 수행',select('completed',[['false',ass.kind==='exam'?'미응시':'미완료'],['true',ass.kind==='exam'?'응시':'완료']],String(rec?.completed??false)))+field('점수 <small>'+esc(ass.maxScore)+'점 만점</small>',input('score',rec?.score??'','number','step="any" min="0" max="'+esc(ass.maxScore)+'" placeholder="미채점"'))+'<label class="ct-check"><input type="checkbox" name="published" '+(rec?.published?'checked':'')+'>학생에게 점수 공개</label>',...actionMaker(f=>({type:'record.save',assignmentId:ass.id,studentId,completed:f.completed==='true',score:f.score===''?null:Number(f.score),published:f.published==='on'}))};
}
export function slotForm(date,o={}) {
  const day=o.date||date||addDays(today(),1);
  return {title:o.id?'클리닉 일정 조정':'클리닉 개설',button:o.id?'변경 저장':'시간대 개설',body:field('클리닉 날짜',input('date',day,'date','required'))+two(field('시작 시간',input('start',o.start||'18:00','time','required')),field('종료 시간',input('end',o.end||'18:30','time','required')))+two(field('장소',input('place',o.place,'text','required maxlength="120" placeholder="예: 상담실"')),field('정원',input('capacity',o.capacity??1,'number','required min="1" step="1"')))+field('학생 변경·취소 기한',input('changeUntil',o.changeUntil||day+'T12:00','datetime-local','required')),...actionMaker(f=>({type:'slot.save',...(o.id?{id:o.id}:{}),...f,capacity:Number(f.capacity)}))};
}
export const slotLabel = sl => dateLabel(sl.date)+' '+sl.start+'–'+sl.end+' · '+sl.place;
export function bookForm(s,studentId,slotId,booking) {
  const current=s.slots.find(sl=>sl.id===booking?.slotId);
  const avail=s.slots.filter(sl=>sl.id!==current?.id && sl.remaining>0 && sl.date+'T'+sl.start>nowK()).sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start));
  const students=s.students.map(st=>[st.id,st.name+' · '+st.className+' · '+phoneLabel(st.phone)]);
  const chosen=studentId||booking?.studentId;
  return {title:booking?'예약 시간 변경':'학생 클리닉 예약',button:booking?'시간 변경':'예약 신청',body:(chosen?'<div class="ct-form-context"><b>'+esc(studentName(s,chosen))+'</b>'+(current?'<span>현재 예약 · '+esc(slotLabel(current))+'</span>':'')+'</div>':field('학생',select('studentId',[['','학생 선택'],...students],'','required')))+field('예약할 시간대',select('slotId',[['','시간대 선택'],...avail.map(sl=>[sl.id,slotLabel(sl)+' · '+sl.remaining+'자리'])],slotId||'','required'))+(avail.length?'':'<p class="ct-help">신청 가능한 시간대가 없습니다. 새 클리닉을 개설해 주세요.</p>'),...actionMaker(f=>booking?{type:'booking.move',bookingId:booking.id,slotId:f.slotId}:{type:'booking.create',studentId:chosen||f.studentId,slotId:f.slotId})};
}
export function feedbackForm(s,b,sl) {
  const linked=s.assignments.find(a=>a.id===b.followupAssignmentId);
  return {title:'클리닉 피드백',button:'피드백 저장',body:'<div class="ct-form-context"><b>'+esc(studentName(s,b.studentId))+'</b><span>'+esc(slotLabel(sl))+'</span></div>'+field('학생에게 남길 코멘트',area('comment',b.comment,'maxlength="5000"'))+(linked?'<div class="ct-submission"><small>연결된 후속 과제</small><p>'+esc(linked.title)+'</p></div>':field('후속 과제 <small>선택</small>',input('followupTitle','','text','maxlength="150"'))+'<div data-followup hidden>'+field('과제 마감',input('followupDue',addDays(today(),3)+'T23:59','datetime-local'))+'</div>'),...actionMaker(f=>({type:'booking.feedback',bookingId:b.id,comment:f.comment,...(f.followupTitle?.trim()?{followupTitle:f.followupTitle,followupDue:f.followupDue}:{})}))};
}
export function adaptForm(form) {
  // 요일을 직접 고르기 전에는 시작 날짜의 요일을 따라간다.
  const days=[...form.querySelectorAll('[data-weekday]')];
  let daysChosen=false;
  const refreshWeekdays=()=>{
    const date=form.elements.date.value;
    if(!daysChosen&&date) days.forEach((el,i)=>{el.checked=i===weekdayIndex(date);});
    const picked=days.flatMap((el,i)=>el.checked?[i]:[]);
    days[0].setCustomValidity(picked.length?'':'수업 요일을 하나 이상 선택해 주세요.');
    form.querySelector('[data-weekday-summary]').textContent=!picked.length?'수업 요일을 선택해 주세요.':date?'매주 '+picked.map(i=>WEEKDAYS[i]).join('·')+'요일, 첫 수업 '+dateLabel(picked.map(i=>firstOnWeekday(date,i)).sort()[0]):'';
  };
  const refresh=e=>{
    if(e?.target.dataset.weekday) daysChosen=true;
    const type=form.elements.targetType?.value;
    form.querySelectorAll('[data-target]').forEach(el=>{el.hidden=el.dataset.target!==type;el.querySelectorAll('input,select').forEach(i=>i.disabled=el.hidden);});
    const repeats=form.elements.repeat?.value==='weekly';
    form.querySelectorAll('[data-weekly]').forEach(el=>{el.hidden=!repeats;el.querySelectorAll('input').forEach(i=>i.disabled=!repeats);});
    const dateLabelEl=form.querySelector('[data-date-label]'); if(dateLabelEl) dateLabelEl.textContent=repeats?'시작 날짜':'수업 날짜';
    if(days.length) refreshWeekdays();
    const followup=form.querySelector('[data-followup]'); if(followup){followup.hidden=!form.elements.followupTitle.value.trim();form.elements.followupDue.required=!followup.hidden;}
  };
  form.addEventListener('input',refresh); refresh();
}
export {appliesTo};
