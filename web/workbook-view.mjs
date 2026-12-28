import {passageOf} from '/workbook.mjs';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const circled=n=>'①②③④⑤⑥⑦⑧⑨'[n-1]||n;
/** '01-3' → '01번 Q3', '13' → '13번' */
export const questionName=id=>{const [no,q]=id.split('-');return no+'번'+(q?' Q'+q:'');};
const answered=(q,row)=>(row||[]).some((v,i)=>!q.fields?.[i]?.given&&String(v??'').trim());
const dueText=due=>Number(due.slice(5,7))+'월 '+Number(due.slice(8,10))+'일 '+due.slice(11,16);

// 지문을 단어 단위로 그려서 휴대폰에서도 첫 단어와 마지막 단어를 눌러 답을 옮길 수 있게 한다.
function passageHTML(p){
  let index=0;
  const word=t=>t.split(/(\s+)/).map(w=>!w||/^\s+$/.test(w)?w:'<span data-word="'+(index++)+'">'+esc(w)+'</span>').join('');
  const sentence=s=>s.split(/(\{[btu]:[^}]*\})/).map(part=>{
    const mark=part.match(/^\{([btu]):([^}]*)\}$/);
    return mark?'<span class="wb-mark-'+mark[1]+'">'+word(mark[2])+'</span>':word(part);
  }).join('');
  return '<p class="wb-text" lang="en">'+p.sentences.map((s,i)=>'<sup>'+(i+1)+'</sup>'+sentence(s)).join(' ')+'</p>'+
    (p.notes?'<p class="wb-notes">'+esc(p.notes)+'</p>':'')+
    (p.main?'<p class="wb-main"><small>정답 선지</small>'+esc(p.main)+'</p>':'')+
    (p.vocab?'<details class="wb-vocab"><summary>핵심 어휘 '+p.vocab.length+'개</summary><dl>'+p.vocab.map(([w,m])=>'<div><dt lang="en">'+esc(w)+'</dt><dd>'+esc(m)+'</dd></div>').join('')+'</dl></details>':'');
}
function shownAnswer(q,row){
  if(!answered(q,row))return '<em>답을 쓰지 않았어요</em>';
  if(q.type==='choice')return esc(circled(Number(row[0]))+' '+(q.choices[Number(row[0])-1]||''));
  if(q.type==='multi')return row.map(Number).sort().map(n=>esc(q.marks[n-1]+'. '+q.choices[n-1])).join('<br>');
  return q.fields.map((f,i)=>f.given?'':(f.label?'<small>'+esc(f.label)+'</small> ':'')+esc(f.options?f.options[Number(row[i])-1]||'—':row[i]||'—')).filter(Boolean).join('<br>');
}
function shownSolution(q){
  if(q.type==='choice')return esc(circled(q.answer)+' '+q.solution[0]);
  const pooled=q.type!=='fields'||q.solution.length!==q.fields.length||q.fields.every(f=>/^\d?$/.test(f.label));
  return q.solution.map((s,i)=>!pooled&&q.fields[i].given?'':(pooled||!q.fields[i].label?'':'<small>'+esc(q.fields[i].label)+'</small> ')+esc(s)).filter(Boolean).join('<br>');
}
// 추가문항이 배정된 이유. why = {from, concepts, tips}
const whyLine=w=>w.from.map(questionName).join(', ')+' 오답'+(w.concepts.length?' · '+w.concepts.join(', '):'');
const whyText=(w,polite)=>w.from.map(questionName).join(', ')+'에서 '+(w.concepts.length?'‘'+w.concepts.join('’, ‘')+'’ 개념을 ':'')+(polite?'틀려서 배정된 문항이에요.':'틀려서 배정했습니다.')+(w.tips.length?' '+w.tips.join(', ')+(polite?'을 한 번 더 해 보세요.':'입니다.'):'');
function whyList(extras,polite){
  const rows=extras.flatMap(x=>x.items);
  return rows.length?'<ul class="wb-whylist">'+rows.map(w=>'<li><b>'+questionName(w.q)+'</b><span>'+esc(whyLine(w))+'</span>'+(w.tips.length?'<p>'+esc(w.tips.join(', ')+(polite?'을 한 번 더 해 보세요.':''))+'</p>':'')+'</li>').join('')+'</ul>':'';
}
const conceptTags=q=>q.concepts.map(c=>'<span class="wb-tag">'+esc(c)+'</span>').join('');

// 인쇄용 한 부: 학생 이름, 배정 이유, 지문, 문항과 답 쓸 자리. 정답과 해설은 넣지 않는다.
function sheetHTML(data){
  const extra=data.book.stage==='extra';
  const blank=(q)=>q.type==='choice'||q.type==='multi'?'<ol class="wp-choices">'+q.choices.map((c,i)=>'<li><b>'+esc(q.marks?q.marks[i]:circled(i+1))+'</b> <span lang="en">'+esc(c)+'</span></li>').join('')+'</ol>'
    :q.fields.map(f=>'<div class="wp-field">'+(f.label?'<span>'+esc(f.label)+'</span>':'')+(f.given?'<em>'+esc(f.given)+'</em>':f.options?'<em>'+f.options.map(esc).join(' / ')+'</em>':'<i></i>')+'</div>').join('');
  return '<section class="wp-sheet"><header><h1>'+esc(data.title)+'</h1><p><b>'+esc(data.studentName||'')+'</b> · 마감 '+esc(dueText(data.due))+' · '+data.book.questions.length+'문항</p></header>'+
    (extra?'<div class="wp-why"><h2>이 문항들이 배정된 이유</h2><table><thead><tr><th>추가문항</th><th>워크북에서 틀린 문항</th><th>연습할 내용</th></tr></thead><tbody>'+data.book.questions.map(q=>'<tr><td>'+questionName(q.id)+'</td><td>'+esc(q.why.from.map(questionName).join(', '))+'</td><td>'+esc(q.why.concepts.join(', ')+(q.why.tips.length?': '+q.why.tips.join(', '):''))+'</td></tr>').join('')+'</tbody></table></div>':'')+
    data.book.passages.map(p=>'<article class="wp-passage"><h2>'+p.no+' <span>'+esc(p.heading)+'</span></h2>'+passageHTML(p).replace('<details class="wb-vocab">','<details class="wb-vocab" open>')+
      data.book.questions.filter(q=>passageOf(q.id)===p.no).map(q=>'<div class="wp-q"><p><b>'+(q.id.includes('-')?'Q'+q.id.split('-')[1]:q.id)+'</b> '+esc(q.prompt)+'</p>'+(q.box?'<p class="wb-box" lang="en">'+esc(q.box)+'</p>':'')+blank(q)+'</div>').join('')+'</article>').join('')+'</section>';
}
/** 인쇄 창을 연다. 브라우저의 ‘PDF로 저장’으로 학생별 PDF를 만들 수 있다. sheets = workbook/open 응답 배열, 학생마다 새 쪽에서 시작한다. */
export function printWorkbooks(sheets){
  document.querySelector('.wb-print')?.remove();
  const box=document.createElement('div');box.className='wb wb-print';box.innerHTML=sheets.map(sheetHTML).join('');
  document.body.append(box);
  const title=document.title;document.title=sheets.length===1?sheets[0].title+' '+(sheets[0].studentName||''):sheets[0].title+' 학생별';
  const done=()=>{document.title=title;box.remove();window.removeEventListener('afterprint',done);};
  window.addEventListener('afterprint',done);
  window.print();
}

/** 학생용: 풀이, 제출, 채점 결과. deps = {open, act, studentId, embedded, onClose, onDone} */
export function mountWorkbook(el,assignmentId,deps){
  let data=null,page=0,view='solve',filter='wrong',answers={},dirty=false,saving=null,saved='',error='',busy=false,showText=true,picking=null,timer=null,gone=false;
  const key=()=>'cn-wb-'+deps.studentId+'-'+assignmentId;
  el.className='wb';
  const passage=()=>data.book.passages[page];
  const questionsOf=no=>data.book.questions.filter(q=>passageOf(q.id)===no);
  const question=id=>data.book.questions.find(q=>q.id===id);
  const count=()=>data.book.questions.filter(q=>answered(q,answers[q.id])).length;

  function remember(){try{localStorage.setItem(key(),JSON.stringify(answers));}catch{}}
  function forget(){try{localStorage.removeItem(key());}catch{}}
  function status(text){saved=text;const node=el.querySelector('.wb-saved');if(node)node.textContent=text;}
  // 답은 입력하는 즉시 이 기기에, 지문을 넘기거나 잠시 멈추면 서버에 저장한다.
  async function save(){
    if(saving)await saving;
    if(!dirty||view!=='solve'||!data||data.submittedAt)return;
    dirty=false;status('저장 중');
    saving=deps.act({type:'workbook.draft',assignmentId,answers}).then(()=>{if(!dirty){forget();status('저장됨');}},()=>{dirty=true;status('이 기기에만 저장됨');}).finally(()=>{saving=null;});
    await saving;
  }
  function changed(id,row){
    answers={...answers,[id]:row};dirty=true;remember();status('');
    clearTimeout(timer);timer=setTimeout(save,8000);
    const chip=el.querySelector('.wb-chip[data-page="'+page+'"]');
    if(chip)chip.classList.toggle('is-done',questionsOf(passage().no).every(q=>answered(q,answers[q.id])));
    const progress=el.querySelector('.wb-count');if(progress)progress.textContent=count()+' / '+data.book.questions.length;
  }
  async function load(id=assignmentId){
    assignmentId=id;data=null;error='';page=0;picking=null;draw();
    try{
      const next=await deps.open({assignmentId});
      if(gone||assignmentId!==id)return;
      data=next;answers={...next.answers};dirty=false;saved='';
      view=data.submittedAt?'result':'solve';filter=data.result&&data.result.correct===data.result.total?'all':'wrong';
      if(view==='solve'){
        // 본 워크북은 답 입력이 먼저 보이게 지문을 접어 둔다. 추가문항은 지문의 박스·밑줄 표시를 봐야 해서 펼쳐 둔다.
        showText=data.book.stage!=='main';try{const kept=localStorage.getItem('cn-wb-text-'+data.book.stage);if(kept)showText=kept==='1';}catch{}
        let local=null;try{local=JSON.parse(localStorage.getItem(key()));}catch{}
        if(local&&typeof local==='object'){answers={...answers,...local};dirty=true;status('이어서 풀기');}
        const first=data.book.passages.findIndex(p=>questionsOf(p.no).some(q=>!answered(q,answers[q.id])));
        page=Math.max(0,first);
      }else forget();
    }catch(e){if(!gone)error=e?.message||'워크북을 열지 못했어요.';}
    if(!gone)draw(true);
  }
  function fieldHTML(q,f,i){
    const row=answers[q.id]||[],label=f.label?'<span class="wb-label">'+esc(f.label)+'</span>':'',name=q.id+':'+i;
    if(f.given)return '<div class="wb-field">'+label+'<p class="wb-given">'+esc(f.given)+'</p></div>';
    if(f.options)return '<div class="wb-field" role="group" aria-label="'+esc(f.label)+'">'+label+'<div class="wb-pills">'+f.options.map((o,n)=>'<button type="button" class="wb-pill" data-wb="option" data-id="'+q.id+'" data-cell="'+i+'" data-value="'+(n+1)+'" aria-pressed="'+(row[i]===String(n+1))+'">'+esc(o)+'</button>').join('')+'</div></div>';
    return '<div class="wb-field"><label>'+(label||'<span class="wb-label">답</span>')+'<textarea rows="1" maxlength="600" data-name="'+name+'" data-id="'+q.id+'" data-cell="'+i+'" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="'+(f.written?'우리말로 쓰기':'본문 표현 쓰기')+'">'+esc(row[i]||'')+'</textarea></label>'+
      (f.written?'':'<button type="button" class="wb-pickbtn" data-wb="pick" data-name="'+name+'" aria-pressed="'+(picking?.name===name)+'">본문에서 고르기</button>')+'</div>';
  }
  function questionHTML(q){
    const row=answers[q.id]||[];
    let body;
    if(q.type==='choice'||q.type==='multi')body='<div class="wb-choices" role="'+(q.type==='choice'?'radiogroup':'group')+'">'+q.choices.map((c,i)=>{
      const on=row.map(String).includes(String(i+1));
      return '<button type="button" class="wb-choice" role="'+(q.type==='choice'?'radio':'checkbox')+'" aria-checked="'+on+'" data-wb="choose" data-id="'+q.id+'" data-value="'+(i+1)+'"><b>'+esc(q.marks?q.marks[i]:circled(i+1))+'</b><span lang="en">'+esc(c)+'</span></button>';}).join('')+'</div>';
    else body='<div class="wb-fields'+(q.fields.length>1?' is-many':'')+'">'+q.fields.map((f,i)=>fieldHTML(q,f,i)).join('')+'</div>';
    return '<section class="wb-card wb-q" id="wb-q-'+q.id+'"><div class="wb-qhead"><b>'+(q.id.includes('-')?'Q'+q.id.split('-')[1]:q.id)+'</b>'+conceptTags(q)+'</div>'+
      (q.why?'<p class="wb-why"><b>배정 이유</b>'+esc(whyText(q.why,true))+'</p>':'')+
      '<p class="wb-prompt">'+esc(q.prompt)+'</p>'+(q.box?'<p class="wb-box" lang="en">'+esc(q.box)+'</p>':'')+body+'</section>';
  }
  function chips(){
    return '<div class="wb-chips" role="group" aria-label="지문 번호">'+data.book.passages.map((p,i)=>'<button type="button" class="wb-chip'+(questionsOf(p.no).every(q=>answered(q,answers[q.id]))?' is-done':'')+'" data-wb="page" data-page="'+i+'"'+(i===page?' aria-current="true"':'')+' aria-label="'+p.no+'번 지문">'+p.no+'</button>').join('')+'</div>';
  }
  const head=sub=>'<header class="wb-head">'+(deps.embedded?'':'<button type="button" class="wb-back" data-wb="close">과제로 돌아가기</button><button type="button" class="wb-back wb-printbtn" data-wb="print">인쇄용 PDF</button>')+'<h1>'+esc(data.title)+'</h1><p>'+sub+'</p></header>';
  function solveHTML(){
    const p=passage(),last=page===data.book.passages.length-1;
    return head((data.book.stage==='main'?'답을 입력해 제출하면 바로 채점돼요 · ':'')+'마감 '+esc(dueText(data.due))+' · 입력한 답 <span class="wb-count">'+count()+' / '+data.book.questions.length+'</span> <span class="wb-saved" role="status">'+esc(saved)+'</span>')+chips()+
      '<div class="wb-cols'+(showText?'':' is-folded')+'"><article class="wb-card wb-passage'+(showText?'':' is-folded')+'"><h2>'+p.no+' <span>'+esc(p.heading)+'</span><button type="button" class="wb-fold" data-wb="text" aria-expanded="'+showText+'">'+(showText?'지문 접기':'지문 보기')+'</button></h2><p class="wb-hint" role="status" hidden></p>'+(showText?passageHTML(p):'')+'</article>'+
      '<div class="wb-qs">'+questionsOf(p.no).map(questionHTML).join('')+
      '<nav class="wb-foot">'+(page?'<button type="button" class="wb-btn" data-wb="page" data-page="'+(page-1)+'">이전 지문</button>':'')+
      (last?'<button type="button" class="wb-btn primary" data-wb="review">제출 전 확인</button>':'<button type="button" class="wb-btn primary" data-wb="page" data-page="'+(page+1)+'">다음 지문</button>')+'</nav></div></div>';
  }
  function confirmHTML(){
    const blank=data.book.questions.filter(q=>!answered(q,answers[q.id]));
    return head('제출하면 바로 채점되고 답을 고칠 수 없어요.')+'<section class="wb-card wb-confirm"><strong>'+count()+'<small> / '+data.book.questions.length+'문항</small></strong><p>'+
      (blank.length?'아직 답을 쓰지 않은 문항이 '+blank.length+'개 있어요. 빈 문항은 오답으로 채점돼요.':'모든 문항에 답을 썼어요.')+'</p>'+
      (blank.length?'<div class="wb-pills">'+blank.map(q=>'<button type="button" class="wb-pill" data-wb="jump" data-id="'+q.id+'">'+questionName(q.id)+'</button>').join('')+'</div>':'')+
      '<nav class="wb-foot"><button type="button" class="wb-btn" data-wb="solve">더 풀기</button><button type="button" class="wb-btn primary" data-wb="submit"'+(count()?'':' disabled')+'>제출하기</button></nav></section>';
  }
  function resultHTML(){
    const r=data.result,main=data.book.stage==='main',next=data.extras.filter(x=>!x.submitted),done=data.extras.filter(x=>x.submitted);
    const count=next.reduce((n,x)=>n+x.items.length,0);
    const extra=!main?'':next.length?'<section class="wb-card wb-next"><h2>채점 결과에 맞춰 추가문항 '+count+'개가 배정됐어요</h2><p>마감 '+esc(dueText(next[0].due))+' · 과제 목록에도 들어 있어요.</p>'+next.map(x=>'<button type="button" class="wb-btn lime" data-wb="open" data-id="'+esc(x.id)+'">추가문항 풀기</button>').join('')+'</section>'
      :done.length?'<section class="wb-card wb-next"><h2>추가문항까지 모두 풀었어요</h2>'+done.map(x=>'<button type="button" class="wb-btn" data-wb="open" data-id="'+esc(x.id)+'">추가문항 결과 보기</button>').join('')+'</section>'
      :r.correct===r.total?'<section class="wb-card wb-next light"><h2>모두 맞혔어요</h2><p>추가문항 없이 이번 워크북을 마쳤어요.</p></section>':'';
    const list=data.book.questions.filter(q=>filter==='all'||!data.results[q.id].ok);
    const groups=data.book.passages.map(p=>({p,qs:list.filter(q=>passageOf(q.id)===p.no)})).filter(g=>g.qs.length);
    return head(main?'채점 결과':'추가문항 채점 결과')+'<div class="wb-result"><section class="wb-card wb-score"><strong>'+r.correct+'<small> / '+r.total+'문항 정답</small></strong>'+(r.review?'<p>우리말로 쓴 답 등 '+r.review+'문항은 선생님이 확인한 뒤 결과가 바뀔 수 있어요.</p>':'')+'</section>'+extra+
      (main&&data.extras.length?'<section class="wb-card"><h2 class="wb-h">추가문항이 배정된 이유</h2>'+whyList(data.extras,true)+'</section>':'')+
      '<div class="wb-pills" role="group" aria-label="결과 보기">'+[['wrong','틀린 문항 '+(r.total-r.correct)],['all','전체 '+r.total]].map(([k,l])=>'<button type="button" class="wb-pill" data-wb="filter" data-value="'+k+'" aria-pressed="'+(filter===k)+'">'+l+'</button>').join('')+'</div>'+
      groups.map(({p,qs})=>'<section class="wb-card"><details class="wb-reread"><summary>'+p.no+' 지문 다시 보기</summary>'+passageHTML(p)+'</details>'+qs.map(q=>{const v=data.results[q.id];
        return '<div class="wb-rq"><div class="wb-qhead"><b>'+questionName(q.id)+'</b><span class="wb-verdict '+(v.ok?'ok':'no')+'">'+(v.ok?'정답':'오답')+'</span>'+conceptTags(q)+(v.review?'<span class="wb-tag line">선생님 확인 중</span>':'')+'</div><p class="wb-prompt">'+esc(q.prompt)+'</p><dl><div><dt>내 답</dt><dd>'+shownAnswer(q,data.answers[q.id])+'</dd></div><div><dt>정답</dt><dd>'+shownSolution(q)+'</dd></div></dl><p class="wb-explain">'+esc(q.explain)+'</p></div>';}).join('')+'</section>').join('')+
      (list.length?'':'<p class="wb-empty">틀린 문항이 없어요.</p>')+'</div>';
  }
  function draw(top=false){
    if(gone)return;
    el.innerHTML=(error?'<p class="wb-error" role="alert">'+esc(error)+'</p>':'')+(data?({solve:solveHTML,confirm:confirmHTML,result:resultHTML}[view])():error?'<nav class="wb-foot"><button type="button" class="wb-btn" data-wb="retry">다시 열기</button></nav>':'<p class="wb-empty">워크북을 여는 중이에요…</p>');
    el.querySelectorAll('textarea').forEach(grow);
    el.querySelector('.wb-chip[aria-current]')?.scrollIntoView({block:'nearest',inline:'center'});
    if(top)window.scrollTo(0,0);
  }
  function grow(t){t.style.height='auto';t.style.height=Math.max(46,t.scrollHeight+2)+'px';}
  function hint(text){const h=el.querySelector('.wb-hint');if(h){h.hidden=!text;h.textContent=text;}}
  function stopPicking(){
    picking=null;hint('');el.querySelector('.wb-passage')?.classList.remove('is-picking');
    el.querySelectorAll('.wb-pickbtn').forEach(b=>b.setAttribute('aria-pressed','false'));
  }
  function startPicking(name){
    const same=picking?.name===name;stopPicking();el.querySelectorAll('[data-word].on').forEach(w=>w.classList.remove('on'));
    if(same)return;
    if(!showText){showText=true;draw();}
    picking={name,start:null};document.activeElement?.blur?.();
    el.querySelector('.wb-pickbtn[data-name="'+name+'"]').setAttribute('aria-pressed','true');
    const box=el.querySelector('.wb-passage');box.classList.add('is-picking');box.scrollTop=0;
    hint('답의 첫 단어를 누르세요.');
    if(box.getBoundingClientRect().top<0||box.getBoundingClientRect().top>window.innerHeight/2)box.scrollIntoView({block:'start',behavior:'smooth'});
  }
  function pickWord(node){
    const at=Number(node.dataset.word),area=el.querySelector('textarea[data-name="'+picking.name+'"]');
    const first=picking.start===null,from=first?at:Math.min(picking.start,at),to=first?at:Math.max(picking.start,at);
    const list=[...el.querySelectorAll('.wb-passage [data-word]')];
    list.forEach((w,i)=>w.classList.toggle('on',i>=from&&i<=to));
    area.value=list.slice(from,to+1).map(w=>w.textContent).join(' ').replace(/^[“”‘"(]+|[.,;:!?”“’")]+$/g,'');
    grow(area);typed(area);
    if(first){picking.start=at;hint('마지막 단어를 누르세요. 한 단어면 그대로 두세요.');}
    else{stopPicking();area.closest('.wb-q').scrollIntoView({block:'nearest',behavior:'smooth'});}
  }
  function typed(area){
    const row=[...(answers[area.dataset.id]||[])];
    for(let i=0;i<=Number(area.dataset.cell);i++)row[i]??='';
    row[Number(area.dataset.cell)]=area.value;changed(area.dataset.id,row);
  }
  async function turn(to){page=to;stopPicking();view='solve';draw(true);await save();}
  async function submit(){
    if(busy)return;busy=true;error='';
    el.querySelectorAll('button').forEach(b=>b.disabled=true);
    try{
      clearTimeout(timer);if(saving)await saving;
      await deps.act({type:'workbook.submit',assignmentId,answers});
      dirty=false;forget();deps.onDone?.();await load();
    }catch(e){error=e?.message||'제출하지 못했어요. 다시 시도해 주세요.';draw(true);}
    finally{busy=false;}
  }
  function clicked(e){
    const word=picking&&e.target.closest('.wb-passage [data-word]');
    if(word){pickWord(word);return;}
    const b=e.target.closest('[data-wb]');if(!b||busy)return;
    const act=b.dataset.wb,id=b.dataset.id;
    if(act==='retry')load();
    if(act==='print')printWorkbooks([data]);
    if(act==='close')save().finally(()=>deps.onClose?.());
    if(act==='page')turn(Number(b.dataset.page));
    if(act==='review'){stopPicking();save().then(()=>{view='confirm';draw(true);});}
    if(act==='solve'){view='solve';draw(true);}
    if(act==='jump'){view='solve';page=data.book.passages.findIndex(p=>p.no===passageOf(id));draw(true);document.getElementById('wb-q-'+id)?.scrollIntoView({block:'center'});}
    if(act==='submit')submit();
    if(act==='open')load(id);
    if(act==='filter'){filter=b.dataset.value;draw();}
    if(act==='text'){stopPicking();showText=!showText;try{localStorage.setItem('cn-wb-text-'+data.book.stage,showText?'1':'0');}catch{}draw();}
    if(act==='pick')startPicking(b.dataset.name);
    if(act==='option'){
      const row=[...(answers[id]||[])],cell=Number(b.dataset.cell);
      for(let i=0;i<cell;i++)row[i]??='';
      row[cell]=b.dataset.value;changed(id,row);
      b.parentElement.querySelectorAll('.wb-pill').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));
    }
    if(act==='choose'){
      const q=question(id),value=b.dataset.value,old=(answers[id]||[]).map(String);
      const row=q.type==='choice'?[value]:old.includes(value)?old.filter(v=>v!==value):[...old,value];
      changed(id,row);
      b.parentElement.querySelectorAll('.wb-choice').forEach(x=>x.setAttribute('aria-checked',String(row.includes(x.dataset.value))));
    }
  }
  const input=e=>{if(e.target.matches('textarea[data-name]')){grow(e.target);typed(e.target);}};
  const hidden=()=>{if(document.hidden)save();};
  el.addEventListener('click',clicked);el.addEventListener('input',input);document.addEventListener('visibilitychange',hidden);
  // iPhone 앱은 화면을 닫기 직전에 이 함수로 마지막 답까지 저장한다.
  if(deps.embedded)window.cnSaveWorkbook=save;
  load();
  return {el,save,destroy(){gone=true;clearTimeout(timer);el.removeEventListener('click',clicked);el.removeEventListener('input',input);document.removeEventListener('visibilitychange',hidden);}};
}

/** 선생님용: 문항별 답안 확인, 정오 정정. deps = {open, act, notify, openExtra, onChange} */
export function mountWorkbookReview(el,ids,deps){
  let data=null,filter='',busy=false,error='',gone=false,whyOpen=true;
  el.className='wb wb-review';
  async function load(){
    try{data=await deps.open(ids);if(!filter)filter=!data.results?'all':data.result.review?'review':'wrong';}catch(e){error=e?.message||'답안을 불러오지 못했습니다.';}
    draw();
  }
  function draw(){
    if(gone)return;
    if(!data){el.innerHTML='<p class="wb-empty">'+esc(error||'답안을 불러오는 중입니다…')+'</p>';return;}
    const r=data.result,results=data.results,linked=new Map();
    for(const x of data.extras)for(const item of x.items)for(const from of item.from)linked.set(from,[...(linked.get(from)||[]),item.q]);
    const list=data.book.questions.filter(q=>filter==='all'||!results||(filter==='review'?results[q.id].review:!results[q.id].ok));
    const totals=results?[['review','확인할 답 '+r.review],['wrong','틀린 문항 '+(r.total-r.correct)],['all','전체 '+r.total]]:[];
    el.innerHTML=(error?'<p class="wb-error" role="alert">'+esc(error)+'</p>':'')+
      (results?'<div class="wb-summary"><strong>'+r.correct+'<small> / '+r.total+'문항 정답</small></strong>'+data.extras.map(x=>'<button type="button" class="wb-btn" data-wb="extra" data-id="'+esc(x.id)+'">추가문항 '+x.items.length+'개 · '+(x.submitted?'제출 완료':'제출 전')+'</button>').join('')+'</div>'+(data.extras.length?'<details class="wb-whybox"'+(whyOpen?' open':'')+'><summary>추가문항 배정 이유 '+data.extras.reduce((n,x)=>n+x.items.length,0)+'개</summary>'+whyList(data.extras,false)+'</details>':'')+'<div class="wb-pills">'+totals.map(([k,l])=>'<button type="button" class="wb-pill" data-wb="filter" data-value="'+k+'" aria-pressed="'+(filter===k)+'">'+l+'</button>').join('')+'</div>'
        :'<p class="wb-from">아직 제출하지 않았습니다. 아래에서 문항과 정답을 미리 볼 수 있습니다.</p>')+
      list.map(q=>{const v=results?.[q.id],extras=linked.get(q.id);
        return '<div class="wb-rq" id="wb-r-'+q.id+'"><div class="wb-qhead"><b>'+questionName(q.id)+'</b>'+conceptTags(q)+(v?.review?'<span class="wb-tag line">확인 필요</span>':'')+(q.draft?'<span class="wb-tag line">정답 초안</span>':'')+
          (v?'<span class="wb-judge" role="group" aria-label="정오 정정"><button type="button" data-wb="mark" data-id="'+q.id+'" data-value="1" aria-pressed="'+v.ok+'">맞음</button><button type="button" data-wb="mark" data-id="'+q.id+'" data-value="" aria-pressed="'+!v.ok+'">틀림</button></span>':'')+'</div>'+
          (q.why?'<p class="wb-why"><b>배정 이유</b>'+esc(whyText(q.why,false))+'</p>':'')+
          '<p class="wb-prompt">'+esc(q.prompt)+'</p><dl>'+(v?'<div><dt>학생 답</dt><dd>'+shownAnswer(q,data.answers[q.id])+'</dd></div>':'')+'<div><dt>정답</dt><dd>'+shownSolution(q)+'</dd></div></dl>'+
          (extras?'<p class="wb-from">이 오답으로 배정된 추가문항 '+esc(extras.map(questionName).join(', '))+'</p>':'')+'</div>';}).join('')+
      (list.length?'':'<p class="wb-empty">'+(filter==='review'?'확인할 답이 없습니다.':'해당 문항이 없습니다.')+'</p>')+
      '<nav class="wb-foot"><button type="button" class="wb-btn" data-wb="print">인쇄용 PDF</button>'+(results?'<button type="button" class="wb-btn" data-wb="reopen">제출 되돌리기</button>':'')+'</nav>';
  }
  async function change(action,message){
    if(busy)return;busy=true;error='';
    el.querySelectorAll('button').forEach(b=>b.disabled=true);
    try{await deps.act({...action,...ids});await load();deps.notify?.(message);}catch(e){error=e?.message||'저장하지 못했습니다.';draw();}
    finally{busy=false;}
  }
  let armed=false;
  function clicked(e){
    const b=e.target.closest('[data-wb]');if(!b||busy)return;
    const act=b.dataset.wb;
    if(act==='filter'){filter=b.dataset.value;draw();}
    if(act==='extra')deps.openExtra?.(b.dataset.id);
    if(act==='print')printWorkbooks([data]);
    if(act==='mark')change({type:'workbook.mark',questionId:b.dataset.id,correct:Boolean(b.dataset.value)},'정정했습니다. 점수와 추가문항도 맞췄습니다.');
    if(act==='reopen'){
      if(!armed){armed=true;b.textContent='한 번 더 누르면 학생이 다시 풀 수 있습니다';return;}
      armed=false;filter='';change({type:'workbook.reopen'},'학생이 이어서 고쳐 다시 제출할 수 있습니다.');
    }
  }
  el.addEventListener('toggle',e=>{if(e.target.matches?.('.wb-whybox'))whyOpen=e.target.open;},true);
  el.addEventListener('click',clicked);draw();load();
  return {destroy(){gone=true;el.removeEventListener('click',clicked);}};
}
