// 과제 제출(틀린 문항 + 어려운 문항 + 클리닉 시간을 한 화면에서)과 단어시험 화면. 규칙은 lib/tasks.mjs, lib/words.mjs에 있다.
import {askName,markName,marksText,partOf,upcomingBooking} from '/tasks.mjs';
import {wordBoxes,wordBook} from '/words.mjs';
import {RETAKE,fromBase64,prepare,printHTML,sheetMarks} from '/workbook-view.mjs';
import {kstDateTime} from '/domain.mjs';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const day=d=>Number(d.slice(5,7))+'월 '+Number(d.slice(8,10))+'일('+'일월화수목금토'[new Date(d+'T00:00:00Z').getUTCDay()]+')';
const slotText=s=>day(s.date)+' '+s.start+'–'+s.end;
const head=(data,sub,embedded)=>'<header class="wb-head">'+(embedded?'':'<button type="button" class="wb-back" data-tk="close">과제로 돌아가기</button>')+'<h1>'+esc(data.title)+'</h1><p>'+sub+'</p></header>';
const errorHTML=text=>text?'<p class="wb-error" role="alert">'+esc(text)+'</p>':'';

/** 학생용. deps = {call(path,body), act(action), state(), studentId, embedded, onClose} */
export function mountTask(el,assignmentId,deps){
  let view=null,gone=false;
  el.className='wb tk';el.innerHTML='<p class="wb-empty">과제를 여는 중이에요…</p>';
  async function open(){
    try{
      const data=await deps.call('task/open',{assignmentId});
      if(gone)return;
      view=(data.kind==='check'?mountCheck:mountWords)(el,data,deps);
    }catch(e){
      if(gone)return;
      el.innerHTML=errorHTML(e?.message||'과제를 열지 못했어요.')+'<nav class="wb-foot">'+(deps.embedded?'':'<button type="button" class="wb-btn" data-tk="close">과제로 돌아가기</button>')+'<button type="button" class="wb-btn primary" data-tk="retry">다시 열기</button></nav>';
    }
  }
  function clicked(e){
    const act=e.target.closest('[data-tk]')?.dataset.tk;
    if(act==='close')deps.onClose?.();
    if(act==='retry')open();
  }
  el.addEventListener('click',clicked);open();
  return {el,save(){view?.save?.();},destroy(){gone=true;el.removeEventListener('click',clicked);view?.destroy();}};
}

// ── 과제 제출. 표시는 누르는 즉시 이 기기에 남겨 두어 화면을 닫아도 이어서 할 수 있다.
function mountCheck(el,data,deps){
  const key='cn-check-'+deps.studentId+'-'+data.assignmentId;
  let wrong=new Set(data.check?.wrong),hard=new Set(data.check?.hard),all=Boolean(data.check&&!data.check.wrong.length),slot=null,hardOpen=false,done=Boolean(data.submittedAt),error='',busy=false;
  const keep=()=>{try{localStorage.setItem(key,JSON.stringify({wrong:[...wrong],hard:[...hard],all}));}catch{}};
  if(!done)try{const old=JSON.parse(localStorage.getItem(key));if(old){wrong=new Set(old.wrong);hard=new Set(old.hard);all=old.all;}}catch{}
  const booked=()=>upcomingBooking(deps.state(),deps.studentId,data.check?.bookingId);
  const slotOf=b=>deps.state().slots.find(s=>s.id===b.slotId);
  const slots=()=>{const now=kstDateTime(),mine=new Set(deps.state().bookings.filter(b=>b.status!=='cancelled').map(b=>b.slotId));return deps.state().slots.filter(s=>s.date+'T'+s.start>now&&!mine.has(s.id)).sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start));};
  function board(kind){
    const on=kind==='wrong'?wrong:hard;
    const one=(id,label)=>'<button type="button" class="tk-q" data-mark="'+kind+'" data-id="'+id+'" aria-pressed="'+on.has(id)+'" aria-label="'+markName(data,id)+'"'+(kind==='hard'&&wrong.has(id)?' disabled':'')+'>'+label+'</button>';
    const line=(n,i)=>{const no=i+1;return '<div class="tk-line"><b>'+partOf(data,no).no+'번</b><div class="tk-row">'+(n===1?one(String(no),'○'):Array.from({length:n},(_,k)=>one(no+'-'+(k+1),partOf(data,no).part==='연습'?askName(data,no,k+1):k+1)).join(''))+'</div></div>';};
    const block=(from,to)=>data.groups.slice(from,to).every(n=>n===1)?'<div class="tk-row is-flat">'+data.groups.slice(from,to).map((_,i)=>one(String(from+i+1),partOf(data,from+i+1).no)).join('')+'</div>':data.groups.map((n,i)=>i>=from&&i<to?line(n,i):'').join('');
    return !data.review?block(0,data.groups.length):'<h3 class="tk-part">복습 WORKBOOK</h3>'+block(0,data.review)+'<h3 class="tk-part">연습 문항</h3>'+block(data.review,data.groups.length);
  }
  // 날짜마다 시간 단추를 모은다. 가장 가까운 날짜만 펼쳐 두고 나머지는 접는다.
  function times(list){
    const days=new Map();for(const s of list)days.set(s.date,[...(days.get(s.date)||[]),s]);
    const chip=(s,places)=>'<label class="tk-time'+(s.remaining?'':' is-full')+'"><input type="radio" name="tk-slot" value="'+esc(s.id)+'"'+(slot===s.id?' checked':'')+(s.remaining?'':' disabled')+' aria-label="'+esc(slotText(s)+' '+(s.remaining?s.remaining+'자리 남음':'마감'))+'"><strong>'+esc(s.start)+'</strong><small>'+(s.remaining?s.remaining+'자리':'마감')+(places?' · '+esc(s.place):'')+'</small></label>';
    return [...days].map(([date,rows],i)=>{
      const places=new Set(rows.map(s=>s.place)).size>1,open=i===0||rows.some(s=>s.id===slot),lengths=new Set(rows.map(s=>Number(s.end.slice(0,2))*60+Number(s.end.slice(3))-Number(s.start.slice(0,2))*60-Number(s.start.slice(3))));
      return '<details class="tk-day"'+(open?' open':'')+'><summary><b>'+esc(day(date))+'</b><small>'+(lengths.size===1?[...lengths][0]+'분씩':'')+(places?'':' · '+esc(rows[0].place))+'</small></summary><div class="tk-times">'+rows.map(s=>chip(s,places)).join('')+'</div></details>';
    }).join('');
  }
  function clinic(){
    const b=booked(),s=b&&slotOf(b),locked=s&&s.changeUntil<=kstDateTime(),open=locked?[]:slots();
    const option=(id,title,sub)=>'<label class="tk-slot"><input type="radio" name="tk-slot" value="'+esc(id)+'"'+(slot===id?' checked':'')+'><span><strong>'+esc(title)+'</strong><small>'+esc(sub)+'</small></span></label>';
    return '<section class="wb-card"><h2 class="wb-h"><i>3</i>클리닉 시간</h2><p class="wb-from">'+(s?locked?'변경 기한이 지나 지금 예약 그대로 진행돼요. 바꾸려면 선생님께 말씀해 주세요.':'이미 예약이 있어요. 그대로 두거나 다른 시간으로 바꿀 수 있어요.':open.length?'틀린 문항을 다시 볼 시간을 골라 주세요.':'지금 신청할 수 있는 시간이 없어요. 시간이 열리면 클리닉 메뉴에서 신청하세요.')+'</p><div class="tk-slots" role="radiogroup" aria-label="클리닉 시간">'+
      (s?option('keep',slotText(s),(b.status==='confirmed'?'확정된 예약':'신청한 예약 · 선생님 확인 전')+' · '+s.place):'')+times(open)+
      (!s&&open.length?option('none','이번에는 신청하지 않아요','나중에 클리닉 메뉴에서 신청할 수 있어요'):'')+'</div></section>';
  }
  const ready=()=>(all||wrong.size)&&(slot||!el.querySelector('[name="tk-slot"]'));
  const hint=()=>!all&&!wrong.size?'틀린 문항을 누르거나 ‘모두 맞혔어요’를 선택해 주세요.':!ready()?'클리닉 시간을 골라 주세요.':'틀린 문항 '+wrong.size+'개 · 어려운 문항 '+hard.size+'개';
  function foot(){
    const p=el.querySelector('.tk-hint');if(p)p.textContent=hint();
    const b=el.querySelector('[data-do="submit"]');if(b)b.disabled=!ready();
  }
  function draw(){
    if(done){
      const b=booked(),s=b&&slotOf(b),list=(title,ids)=>'<div class="tk-sum"><small>'+title+' '+ids.length+'개</small><p>'+(marksText(data,ids)||'없음')+'</p></div>';
      el.innerHTML=head(data,'제출을 마쳤어요',deps.embedded)+errorHTML(error)+'<div class="wb-result"><section class="wb-card tk-done"><h2>제출했어요</h2><p>'+(wrong.size||hard.size?'추가 문항은 클리닉에서 선생님이 나눠 주세요.':'모두 맞혔어요. 수고했어요!')+'</p></section><section class="wb-card">'+list('틀린 문항',data.check.wrong)+list('맞혔지만 어려운 문항',data.check.hard)+'<div class="tk-sum"><small>클리닉</small><p>'+(s?esc(slotText(s)+' · '+s.place+' · '+(b.status==='confirmed'?'확정':'선생님 확인 전')):'신청하지 않았어요')+'</p></div></section><nav class="wb-foot"><button type="button" class="wb-btn" data-do="edit">고치기</button>'+(deps.embedded?'':'<button type="button" class="wb-btn primary" data-tk="close">과제 목록으로</button>')+'</nav></div>';
      return;
    }
    if(slot===null&&booked())slot='keep';
    if(slot&&!['keep','none'].includes(slot)&&!slots().some(s=>s.id===slot&&s.remaining))slot=null;
    el.innerHTML=head(data,'마감 '+esc(day(data.due.slice(0,10))+' '+data.due.slice(11,16))+(data.description?'<br>'+esc(data.description):''),deps.embedded)+'<div class="wb-result">'+
      '<section class="wb-card"><h2 class="wb-h"><i>1</i>틀린 문항</h2><p class="wb-from">교재에서 채점한 뒤, 틀린 문항을 모두 눌러 주세요.</p>'+'<button type="button" class="wb-pill tk-all" data-do="all" aria-pressed="'+all+'">모두 맞혔어요</button>'+board('wrong')+'</section>'+
      '<details class="wb-card tk-hard"'+(hard.size||hardOpen?' open':'')+'><summary class="wb-h"><i>2</i><span>맞혔지만 어려운 문항<small>이해가 잘 안 되는 문항이 있으면 펼쳐서 눌러 주세요</small></span></summary>'+board('hard')+'</details>'+clinic()+
      errorHTML(error)+'<section class="tk-foot"><p class="tk-hint" role="status"></p><button type="button" class="wb-btn primary" data-do="submit">제출하기</button></section></div>';
    foot();
  }
  async function submit(){
    if(busy||!ready())return;
    busy=true;error='';el.querySelectorAll('button,input').forEach(b=>b.disabled=true);
    try{
      await deps.act({type:'check.submit',assignmentId:data.assignmentId,wrong:[...wrong],hard:[...hard],allCorrect:all,...(slot&&!['keep','none'].includes(slot)?{slotId:slot}:{})});
      try{localStorage.removeItem(key);}catch{}
      data=await deps.call('task/open',{assignmentId:data.assignmentId});done=true;slot=null;window.scrollTo(0,0);
    }catch(e){
      error=e?.message||'제출하지 못했어요. 다시 시도해 주세요.';
      // 그사이 자리가 찼을 수 있어 시간표를 새로 받는다. 표시한 문항은 그대로 둔다.
      if(e?.status===409){slot=null;await deps.reload?.().catch(()=>{});}
    }
    busy=false;draw();if(error)el.querySelector('.wb-error')?.scrollIntoView({block:'center'});
  }
  function clicked(e){
    if(busy)return;
    const q=e.target.closest('[data-mark]'),b=e.target.closest('[data-do]');
    if(q){
      const set=q.dataset.mark==='wrong'?wrong:hard,id=q.dataset.id,on=!set.has(id);
      if(on)set.add(id);else set.delete(id);
      q.setAttribute('aria-pressed',on);
      if(q.dataset.mark==='wrong'){
        if(on){hard.delete(id);all=false;el.querySelector('[data-do="all"]').setAttribute('aria-pressed','false');}
        const twin=el.querySelector('[data-mark="hard"][data-id="'+id+'"]');twin.disabled=on;twin.setAttribute('aria-pressed',hard.has(id));
      }
      keep();foot();
    }
    if(b?.dataset.do==='all'){all=!all;if(all)wrong.clear();keep();draw();}
    if(b?.dataset.do==='submit')submit();
    if(b?.dataset.do==='edit'){done=false;error='';draw();window.scrollTo(0,0);}
  }
  const changed=e=>{if(e.target.name==='tk-slot'){slot=e.target.value;foot();}};
  // toggle은 거품처럼 올라오지 않아 capture로 받는다.
  const toggled=e=>{if(e.target.matches('.tk-hard'))hardOpen=e.target.open;};
  el.addEventListener('toggle',toggled,true);el.addEventListener('click',clicked);el.addEventListener('change',changed);draw();
  return {destroy(){el.removeEventListener('click',clicked);el.removeEventListener('change',changed);el.removeEventListener('toggle',toggled,true);}};
}

// ── 단어시험. 학생은 사진을 올리고 결과를 본다. 선생님은 같은 화면에서 대신 올리고 정정한다(deps.teacher).
export function mountWords(el,data,deps){
  const ids={assignmentId:data.assignmentId,studentId:data.studentId},boxes=wordBoxes(data.total),book=wordBook(data.assignmentId);
  let shots=[],serial=0,reading=0,replacing='',filter='',error='',busy=false,gone=false,photos={},armed=false;
  const say=(student,teacher)=>deps.teacher?teacher:student;
  function shotHTML(s){
    const text={checking:'사진 상태를 확인하는 중이에요…',reading:'글씨를 읽고 채점하는 중이에요… 1분쯤 걸려요',wait:'차례를 기다리는 중이에요',done:s.page+'쪽을 읽었어요'}[s.state]||s.error;
    return '<li'+(s.state==='retake'?' class="is-retake"':'')+'>'+(s.url?'<img src="'+s.url+'" alt="">':'<i></i>')+'<div><b>시험지 사진</b><span role="status">'+esc(text)+'</span></div>'+(s.state==='retake'?'<nav><button type="button" class="wb-btn primary" data-do="retake" data-id="'+s.id+'">다시 찍기</button><button type="button" class="wb-link" data-do="again" data-id="'+s.id+'">그래도 보내기</button></nav>':s.state==='failed'?'<button type="button" class="wb-pickbtn" data-do="again" data-id="'+s.id+'">다시 보내기</button>':'')+'</li>';
  }
  function shootHTML(){
    return '<section class="wb-card wb-scan">'+(data.pages>1?'<div class="wb-pages">'+Array.from({length:data.pages},(_,i)=>'<span class="'+(data.read.includes(i+1)?'is-done':'')+'">'+(i+1)+'쪽'+(data.read.includes(i+1)?' 읽음':'')+'</span>').join('')+'</div>':'')+
      '<ul class="wb-tips"><li>네 모서리의 검은 표시가 모두 보이게, 위에서 똑바로 찍어 주세요.</li>'+(data.pages>1?'<li>한 쪽씩 찍어 주세요. '+data.pages+'쪽을 모두 읽으면 결과가 나와요.</li>':'<li>밝은 곳에서 그림자 없이 찍으면 더 정확해요.</li>')+'</ul>'+
      '<div class="wb-shoot"><button type="button" class="wb-btn primary" data-do="camera">사진 찍기</button><button type="button" class="wb-btn" data-do="album">앨범에서 고르기</button></div>'+
      (shots.length?'<ul class="wb-shots" aria-live="polite">'+shots.map(shotHTML).join('')+'</ul>':'')+'</section>';
  }
  function resultHTML(){
    const r=data.result,miss=data.items.filter(x=>!x.ok),review=data.items.filter(x=>x.review);
    if(!filter)filter=deps.teacher&&review.length?'review':miss.length?'wrong':'all';
    const list=filter==='all'?data.items:filter==='review'?review:miss,tabs=[...(review.length?[['review',say('확인 중인 답 ','확인할 답 ')+review.length]]:[]),['wrong','틀린 단어 '+miss.length],['all','전체 '+r.total]];
    return '<section class="wb-card wb-score"><strong>'+r.correct+'<small> / '+r.total+'단어 정답</small></strong>'+(review.length?'<p>'+say('표시된 답은 선생님이 확인한 뒤 바뀔 수 있어요.','글씨가 흐리거나 정답 목록에 없는 답이 '+review.length+'개 있습니다. 한 답을 정정하면 같은 답을 쓴 학생 모두에게 적용됩니다.')+'</p>':'')+'</section>'+
      (deps.teacher&&data.read.length?'<details class="wb-whybox wb-photos"><summary>학생 시험지 사진 '+data.read.length+'쪽</summary><div>'+data.read.map(p=>typeof photos[p]==='string'?'<button type="button" data-do="zoom" aria-label="'+p+'쪽 크게 보기" aria-pressed="false"><img src="'+photos[p]+'" alt="시험지 '+p+'쪽"></button>':'<p class="wb-from">'+p+'쪽 · '+esc(photos[p]?.error||'불러오는 중입니다…')+'</p>').join('')+'</div></details>':'')+
      '<div class="wb-pills" role="group" aria-label="결과 보기">'+tabs.map(([k,l])=>'<button type="button" class="wb-pill" data-do="filter" data-value="'+k+'" aria-pressed="'+(filter===k)+'">'+l+'</button>').join('')+'</div>'+
      '<section class="wb-card tk-words">'+(list.length?list.map(x=>'<div class="tk-word"><span>'+x.n+'</span><div><b lang="en">'+esc(x.w)+'</b><p>'+esc(x.m)+'</p>'+(filter==='wrong'||!x.ok||x.review?'<small>'+say('내가 쓴 답 ','학생 답 ')+(x.answer?'‘'+esc(x.answer)+'’':'없음')+(x.unsure?' · 글씨가 흐려요':'')+'</small>':'')+'</div>'+
        (deps.teacher?'<span class="wb-judge" role="group" aria-label="'+esc(x.w)+' 정오"><button type="button" data-do="mark" data-id="'+x.n+'" data-value="1" aria-pressed="'+x.ok+'">맞음</button><button type="button" data-do="mark" data-id="'+x.n+'" data-value="" aria-pressed="'+!x.ok+'">틀림</button></span>':'<em class="wb-verdict'+(x.ok?'':' no')+'">'+(x.review?'확인 중':x.ok?'맞음':'틀림')+'</em>')+'</div>').join(''):'<p class="wb-empty">'+(filter==='wrong'?'틀린 단어가 없어요.':'해당하는 단어가 없어요.')+'</p>')+'</section>'+
      (deps.teacher?'<nav class="wb-foot">'+(review.length?'<button type="button" class="wb-btn primary" data-do="accept">지금 채점대로 확인 마치기</button>':'')+'<button type="button" class="wb-btn" data-do="reopen">결과 지우고 다시 받기</button></nav>':'');
  }
  function draw(){
    if(gone)return;
    const sub=data.submittedAt?'채점 결과':say('시험지에 우리말 뜻을 쓴 뒤 사진을 찍으면 바로 채점돼요 · ','아직 제출하지 않았습니다. 학생 시험지를 대신 찍어 올릴 수 있습니다. · ')+data.total+'단어';
    el.innerHTML=(deps.teacher?'':head(data,sub,deps.embedded))+errorHTML(error)+'<div class="wb-result">'+(deps.teacher&&!data.submittedAt?'<p class="wb-from">'+sub+'</p>':'')+(data.submittedAt?resultHTML():shootHTML())+'</div>';
  }
  function add(files){
    shots=shots.filter(s=>s.id!==replacing&&s.state!=='done');replacing='';error='';
    for(const file of files.slice(0,data.pages+2))shots.push({id:String(++serial),file,url:'',state:'wait'});
    draw();pump();
  }
  // 한 쪽씩 차례로 읽는다. 마지막 쪽을 읽으면 서버가 제출을 끝내고 결과를 돌려준다.
  async function pump(){
    const s=shots.find(x=>x.state==='wait');
    if(gone||!s||reading)return;
    reading++;s.state=s.ready?'reading':'checking';draw();
    try{
      if(!s.ready){
        await new Promise(done=>setTimeout(done,30));
        s.ready=await prepare(s.file,book,{pages:data.pages,boxes});s.file=null;s.url=s.ready.url;
        if(gone)return;
        if(s.ready.problems.length){s.state='retake';s.error=s.ready.problems.map(p=>p==='foreign'?'이 시험의 시험지가 아닌 것 같아요. 시험 이름을 확인해 주세요.':RETAKE[p].replace('답안지','시험지')).join(' ');return;}
        s.state='reading';draw();
      }
      const {page,cells}=s.ready,r=await deps.call('words/scan',{...ids,photo:s.url.split(',')[1],...(cells?{page,cells}:{})});
      if(gone)return;
      s.state='done';s.page=r.page;s.ready=null;data=r.task;filter='';
      if(data.submittedAt){shots=[];if(deps.teacher)loadPhotos();}
    }catch(e){s.state='failed';s.error=e?.message||'사진을 읽지 못했어요.';}
    finally{reading--;if(!gone){draw();pump();}}
  }
  async function shoot(){
    if(typeof window.cnScan!=='function'){camera.click();return;}
    try{const list=await window.cnScan();if(!gone&&list?.length)add(list.map(fromBase64));}catch{camera.click();}
  }
  async function loadPhotos(){
    for(const page of data.read)if(!photos[page]){
      try{photos[page]=(await deps.photo({...ids,page})).photo;}catch(e){photos[page]={error:e?.message||'사진을 불러오지 못했습니다.'};}
      if(gone)return;
      const open=el.querySelector('.wb-photos')?.open;draw();const box=el.querySelector('.wb-photos');if(box&&open)box.open=true;
    }
  }
  async function change(action,message){
    if(busy)return;busy=true;error='';el.querySelectorAll('button').forEach(b=>b.disabled=true);
    try{await deps.act({...action,...ids});data=await deps.call('task/open',ids);if(action.type!=='words.mark'){filter='';photos={};}deps.notify?.(message);}catch(e){error=e?.message||'저장하지 못했습니다.';}
    busy=false;draw();
  }
  function clicked(e){
    const b=e.target.closest('[data-do]');if(!b||busy)return;
    const act=b.dataset.do,id=b.dataset.id;
    if(act==='camera'){replacing='';shoot();}
    if(act==='album'){replacing='';album.click();}
    if(act==='retake'){replacing=id;shoot();}
    if(act==='again'){const s=shots.find(x=>x.id===id);if(s){s.state='wait';draw();pump();}}
    if(act==='filter'){filter=b.dataset.value;draw();}
    if(act==='zoom')b.setAttribute('aria-pressed',b.getAttribute('aria-pressed')!=='true');
    if(act==='mark')change({type:'words.mark',n:Number(id),correct:Boolean(b.dataset.value)},'정정했습니다. 같은 답을 쓴 학생에게도 적용했습니다.');
    if(act==='accept')change({type:'words.accept'},'확인을 마쳤습니다.');
    if(act==='reopen'){if(!armed){armed=true;b.textContent='한 번 더 누르면 결과를 지웁니다';return;}armed=false;change({type:'words.reopen'},'결과를 지웠습니다. 사진을 다시 올릴 수 있습니다.');}
  }
  const picker=capture=>{
    const node=document.createElement('input');node.type='file';node.accept='image/*';node.className='wb-file';node.tabIndex=-1;node.multiple=true;node.setAttribute('aria-hidden','true');
    if(capture)node.setAttribute('capture','environment');
    node.addEventListener('change',()=>{const files=[...node.files];node.value='';if(files.length&&!gone)add(files);});
    document.body.append(node);return node;
  };
  const camera=picker(true),album=picker(false);
  el.addEventListener('click',clicked);draw();if(deps.teacher&&data.submittedAt)loadPhotos();
  return {destroy(){gone=true;el.removeEventListener('click',clicked);camera.remove();album.remove();}};
}

// ── 인쇄. 칸 위치는 lib/words.mjs의 wordBoxes(mm)를 그대로 쓴다.
/** tests=[{assignmentId,title,words:[{w,m}],studentName?}]. key=true면 뜻을 채운 정답지. */
export function printWordSheets(tests,name,key=false){
  printHTML(tests.map(t=>{
    const boxes=wordBoxes(t.words.length),pages=boxes.at(-1).page,mm=n=>n.toFixed(2)+'mm';
    return Array.from({length:pages},(_,i)=>'<section class="as-page">'+sheetMarks(wordBook(t.assignmentId),i+1)+'<header><div><h1>'+esc(t.title)+' <span>'+(key?'정답지':t.words.length+'단어')+'</span></h1></div>'+(key?'':'<div class="as-name">이름 <u>'+esc(t.studentName||'')+'</u></div>')+'<strong>'+(i+1)+' / '+pages+'</strong></header>'+
      boxes.filter(b=>b.page===i+1).map(b=>{const x=t.words[b.n-1];return '<div class="ws-row" style="left:'+mm(b.left)+';top:'+mm(b.y)+';height:'+mm(b.h)+'"><span>'+b.n+'</span><b lang="en"'+(x.w.length>18?' class="is-long"':'')+'>'+esc(x.w)+'</b></div><i class="ws-box" style="left:'+mm(b.x)+';top:'+mm(b.y)+';width:'+mm(b.w)+';height:'+mm(b.h)+'">'+(key?esc(x.m):'')+'</i>';}).join('')+'</section>').join('');
  }).join(''),name);
}
