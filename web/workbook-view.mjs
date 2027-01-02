import {passageOf} from '/workbook.mjs';
import {sheetPages,sheetCode,codeX,MIDS} from '/sheet.mjs';
import {toGray,locateSheet,inspect,flatten} from '/photo.mjs';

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

/** 사진에서 종이를 찾기 위한 검은 표시와 쪽 코드. */
export const sheetMarks=(book,page)=>'<b class="as-corner"></b><b class="as-corner"></b><b class="as-corner"></b><b class="as-corner"></b>'+
  MIDS.map(([x,y])=>'<i class="as-mark" style="left:'+(x-2)+'mm;top:'+(y-2)+'mm"></i>').join('')+
  sheetCode(book,page).map((on,n)=>on?'<i class="as-bit" style="left:'+(codeX(n)-1.5)+'mm"></i>':'').join('');
// 전용 답안지. 학생은 워크북에 푼 답을 이 종이에만 옮겨 적고 사진으로 보낸다. 칸 배치는 lib/sheet.mjs가 정한다.
function answerSheetHTML(data,named){
  const pages=sheetPages(data.book.questions),mm=n=>'height:'+n.toFixed(2)+'mm';
  const cell=c=>'<div class="as-cell'+(c.marks?' is-marks':'')+'" style="'+mm(c.height)+'">'+(c.label?'<small>'+esc(c.label)+'</small>':'')+
    (c.marks?'<p>'+c.marks.map(m=>'<span'+(m.length>1?' lang="en"':'')+'>'+esc(m)+'</span>').join('')+'</p>':c.written?'<i></i><i></i>':'<i></i>')+'</div>';
  return pages.map((columns,i)=>'<section class="as-page">'+sheetMarks(data.book,i+1)+
    '<header><div><h1>'+esc(data.title)+' <span>답안지</span></h1>'+(i?'':'<p>워크북에 푼 답만 옮겨 적고 이 종이를 찍어 제출하세요. 본문 표현이 길면 <b>첫 두 단어 ~ 마지막 두 단어</b>로 줄여 써도 됩니다. 고른 번호나 낱말에는 V 표시를 하세요.</p>')+'</div>'+
    '<div class="as-name">이름 <u>'+esc(named?data.studentName||'':'')+'</u></div><strong>'+(i+1)+' / '+pages.length+'</strong></header>'+
    '<div class="as-cols">'+columns.map(col=>'<div>'+col.map(r=>r.head?'<h2>지문 '+esc(r.head)+'</h2>':'<div class="as-q" style="'+mm(r.height)+'"><b>'+(r.id.includes('-')?'Q'+r.id.split('-')[1]:r.id)+'</b><div>'+r.cells.map(cell).join('')+'</div></div>').join('')+'</div>').join('')+'</div></section>').join('');
}
export function printHTML(html,name){
  document.querySelector('.wb-print')?.remove();
  const box=document.createElement('div');box.className='wb wb-print'+(window.cnApp?.print?' is-app':'');box.innerHTML=html;
  document.body.append(box);
  const title=document.title;document.title=name;
  const done=()=>{document.title=title;box.remove();window.removeEventListener('afterprint',done);};
  window.addEventListener('afterprint',done);
  // 앱 안(WebView)에서는 window.print가 동작하지 않아 앱이 휴대폰 인쇄 창을 연다. 끝나면 앱이 afterprint를 보낸다.
  if(window.cnApp?.print)window.cnApp.print(name);else window.print();
}
/** 답안지만 인쇄한다. 이름 칸을 비워 두면 한 장을 여러 명에게 복사해 나눠 줄 수 있다. */
export function printAnswerSheet(data,named=false){printHTML(answerSheetHTML(data,named),data.title+' 답안지');}

// 인쇄용 한 부: 학생 이름, 배정 이유, 지문, 문항과 답 쓸 자리. 정답과 해설은 넣지 않는다.
function sheetHTML(data){
  const extra=data.book.stage==='extra';
  const blank=(q)=>q.type==='choice'||q.type==='multi'?'<ol class="wp-choices">'+q.choices.map((c,i)=>'<li><b>'+esc(q.marks?q.marks[i]:circled(i+1))+'</b> <span lang="en">'+esc(c)+'</span></li>').join('')+'</ol>'
    :q.fields.map(f=>'<div class="wp-field">'+(f.label?'<span>'+esc(f.label)+'</span>':'')+(f.given?'<em>'+esc(f.given)+'</em>':f.options?'<em>'+f.options.map(esc).join(' / ')+'</em>':'<i></i>')+'</div>').join('');
  return '<section class="wp-sheet"><header><h1>'+esc(data.title)+'</h1><p><b>'+esc(data.studentName||'')+'</b> · '+esc(data.hard?data.className:'마감 '+dueText(data.due))+' · '+data.book.questions.length+'문항</p></header>'+
    (extra?'<div class="wp-why"><h2>이 문항들이 배정된 이유</h2><table><thead><tr><th>추가문항</th><th>'+(data.hard?'틀리거나 어려운 문항':'워크북에서 틀린 문항')+'</th><th>연습할 내용</th></tr></thead><tbody>'+data.book.questions.map(q=>'<tr><td>'+questionName(q.id)+'</td><td>'+esc(q.why.from.map(id=>questionName(id)+(data.hard?.includes(id)?' (어려움)':'')).join(', '))+'</td><td>'+esc(q.why.concepts.join(', ')+(q.why.tips.length?': '+q.why.tips.join(', '):''))+'</td></tr>').join('')+'</tbody></table></div>':'')+
    data.book.passages.map(p=>'<article class="wp-passage"><h2>'+p.no+' <span>'+esc(p.heading)+'</span></h2>'+passageHTML(p).replace('<details class="wb-vocab">','<details class="wb-vocab" open>')+
      data.book.questions.filter(q=>passageOf(q.id)===p.no).map(q=>'<div class="wp-q"><p><b>'+(q.id.includes('-')?'Q'+q.id.split('-')[1]:q.id)+'</b> '+esc(q.prompt)+'</p>'+(q.box?'<p class="wb-box" lang="en">'+esc(q.box)+'</p>':'')+blank(q)+'</div>').join('')+'</article>').join('')+'</section>';
}
// 선생님이 채점할 때 보는 정답표. 학생 한 명 몫이 한 표다.
const keyHTML=data=>'<section class="wp-sheet"><header><h1>'+esc(data.title)+' <span>정답표</span></h1><p><b>'+esc(data.studentName||'')+'</b>'+(data.book.questions.some(q=>q.draft)?' · 선생님 확인 전 초안':'')+'</p></header><table class="wp-key"><tbody>'+data.book.questions.map(q=>'<tr><th>'+questionName(q.id)+'</th><td>'+shownSolution(q)+'</td><td>'+esc(q.explain||'')+'</td></tr>').join('')+'</tbody></table></section>';
/** 클리닉에서 나눠 줄 학생별 추가문항. sheets = check/extras 응답, key=true면 정답표를 맨 뒤에 모아 붙인다. */
export function printExtras(sheets,name,key){printHTML(sheets.map(sheetHTML).join('')+(key?sheets.map(keyHTML).join(''):''),name);}
/** 인쇄 창을 연다. 브라우저의 ‘PDF로 저장’으로 학생별 PDF를 만들 수 있다. sheets = workbook/open 응답 배열, 학생마다 새 쪽에서 시작한다. */
export function printWorkbooks(sheets){
  // 추가문항은 학생마다 문항이 달라서 그 학생의 답안지를 뒤에 붙인다.
  printHTML(sheets.map(s=>sheetHTML(s)+(s.book.stage==='extra'?answerSheetHTML(s,true):'')).join(''),sheets.length===1?sheets[0].title+' '+(sheets[0].studentName||''):sheets[0].title+' 학생별');
}

// 휴대폰 사진을 서버가 받을 크기의 JPEG로 줄인다. 글씨가 읽히도록 긴 변은 2000px 안팎을 유지한다.
async function shrink(file){
  let image;
  try{image=await createImageBitmap(file,{imageOrientation:'from-image'});}catch{throw new Error('사진을 열지 못했어요. 다른 사진으로 다시 시도해 주세요.');}
  for(const [side,quality] of [[2100,.75],[2000,.6],[1700,.55]]){
    const scale=Math.min(1,side/Math.max(image.width,image.height)),canvas=document.createElement('canvas');
    canvas.width=Math.round(image.width*scale);canvas.height=Math.round(image.height*scale);
    const pen=canvas.getContext('2d');pen.fillStyle='#fff';pen.fillRect(0,0,canvas.width,canvas.height);pen.drawImage(image,0,0,canvas.width,canvas.height);
    const url=canvas.toDataURL('image/jpeg',quality);
    if(url.length<1450000)return url;
  }
  throw new Error('사진이 너무 커요. 다시 찍어 주세요.');
}

const jpeg=(image,quality)=>{
  const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
  const pen=canvas.getContext('2d'),out=pen.createImageData(image.width,image.height);
  for(let i=0,j=0;i<image.data.length;i++,j+=4){out.data[j]=out.data[j+1]=out.data[j+2]=image.data[i];out.data[j+3]=255;}
  pen.putImageData(out,0,0);return canvas.toDataURL('image/jpeg',quality);
};
export const RETAKE={
  none:'네 모서리의 검은 표시를 찾지 못했어요. 답안지 한 쪽이 모두 보이게 찍어 주세요.',
  foreign:'이 워크북의 답안지가 아닌 것 같아요. 제목과 주차를 확인해 주세요.',
  far:'답안지가 작게 찍혔어요. 조금 더 가까이에서 찍어 주세요.',
  blur:'사진이 흔들렸거나 초점이 맞지 않아요. 휴대폰을 잠깐 멈추고 찍어 주세요.',
  dark:'사진이 너무 어두워요. 밝은 곳에서 찍어 주세요.',
  shadow:'답안지에 그림자가 짙어요. 그림자가 비켜난 곳에서 찍어 주세요.',
};
/** 사진을 펴서 칸별로 자르고, 읽기 어려운 사진이면 이유를 함께 돌려준다. → {problems, page?, url, cells?} */
export async function prepare(file,book,{pages=sheetPages(book.questions).length,boxes}={}){
  let image;
  try{image=await createImageBitmap(file,{imageOrientation:'from-image'});}catch{throw new Error('사진을 열지 못했어요. 다른 사진으로 다시 시도해 주세요.');}
  const scale=Math.min(1,3600/Math.max(image.width,image.height)),canvas=document.createElement('canvas');
  canvas.width=Math.round(image.width*scale);canvas.height=Math.round(image.height*scale);
  const pen=canvas.getContext('2d',{willReadFrequently:true});pen.fillStyle='#fff';pen.fillRect(0,0,canvas.width,canvas.height);pen.drawImage(image,0,0,canvas.width,canvas.height);
  image.close?.();
  const gray=toGray(pen.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height);
  canvas.width=canvas.height=0;
  const found=locateSheet(gray,book,pages);
  if(!found.map)return {problems:[found.status],url:await shrink(file)};
  const {page,cells}=flatten(gray,found,book,boxes),{problems}=inspect(gray,found);
  return {problems,page:found.page,url:jpeg(page,.75),cells:cells.length?Object.fromEntries(cells.map(c=>[c.key,jpeg(c,.8).split(',')[1]])):undefined};
}
export const fromBase64=text=>new Blob([Uint8Array.from(atob(text),c=>c.charCodeAt(0))],{type:'image/jpeg'});

/** 학생용: 풀이, 답안지 사진 제출, 채점 결과. deps = {open, act, scan, studentId, embedded, onClose, onDone} */
export function mountWorkbook(el,assignmentId,deps){
  let data=null,page=0,view='solve',filter='wrong',answers={},dirty=false,saving=null,saved='',error='',busy=false,showText=true,picking=null,timer=null,gone=false,shots=[],shotNo=0,reading=0,replacing='';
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
    if(!dirty||view==='result'||!data||data.submittedAt)return;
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
    if(id!==assignmentId)shots=[];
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
  function fieldHTML(q,f,i,compact=false){
    const row=answers[q.id]||[],label=f.label?'<span class="wb-label">'+esc(f.label)+'</span>':'',name=q.id+':'+i;
    if(f.given)return '<div class="wb-field">'+label+'<p class="wb-given">'+esc(f.given)+'</p></div>';
    if(f.options)return '<div class="wb-field" role="group" aria-label="'+esc(f.label)+'">'+label+'<div class="wb-pills">'+f.options.map((o,n)=>'<button type="button" class="wb-pill" data-wb="option" data-id="'+q.id+'" data-cell="'+i+'" data-value="'+(n+1)+'" aria-pressed="'+(row[i]===String(n+1))+'">'+esc(o)+'</button>').join('')+'</div></div>';
    return '<div class="wb-field"><label>'+(label||'<span class="wb-label">답</span>')+'<textarea rows="1" maxlength="600" data-name="'+name+'" data-id="'+q.id+'" data-cell="'+i+'" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="'+(f.written?'우리말로 쓰기':'본문 표현 쓰기')+'">'+esc(row[i]||'')+'</textarea></label>'+
      (f.written||compact?'':'<button type="button" class="wb-pickbtn" data-wb="pick" data-name="'+name+'" aria-pressed="'+(picking?.name===name)+'">본문에서 고르기</button>')+'</div>';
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
  // 답안지 사진 제출: 찍기 → 읽은 답 확인 → 제출
  const pageCount=()=>sheetPages(data.book.questions).length;
  const readPages=()=>data.scan?.pages||[];
  const canScan=()=>Boolean(data.photo&&deps.scan);
  function scanCard(){
    if(!canScan())return '';
    const done=readPages();
    return '<section class="wb-card wb-scancard"><div><h2>종이 답안지에 풀었나요?</h2><p>'+(done.length?'답안지 '+done.join(', ')+'쪽을 읽었어요. 읽은 답을 확인하고 제출하세요.':'답안지 '+pageCount()+'쪽만 찍으면 답이 자동으로 입력돼요.')+'</p></div><button type="button" class="wb-btn lime" data-wb="'+(done.length?'check':'scan')+'">'+(done.length?'읽은 답 확인':'답안지 사진으로 제출')+'</button></section>';
  }
  function shotHTML(s){
    return '<li'+(s.state==='retake'?' class="is-retake"':'')+'>'+(s.url?'<img src="'+s.url+'" alt="">':'<i></i>')+'<div><b>'+(s.state==='done'?'답안지 '+s.page+'쪽':'답안지 사진')+'</b><span role="status">'+(s.state==='checking'?'사진 상태를 확인하는 중이에요…':s.state==='reading'?'글씨를 읽는 중이에요…':s.state==='wait'?'차례를 기다리는 중이에요':s.state==='done'?s.count+'문항을 읽었어요':esc(s.error))+'</span></div>'+(s.state==='retake'?'<nav><button type="button" class="wb-btn primary" data-wb="retake" data-id="'+s.id+'">다시 찍기</button><button type="button" class="wb-link" data-wb="sendanyway" data-id="'+s.id+'">그래도 보내기</button></nav>':'')+(s.state==='failed'?'<button type="button" class="wb-pickbtn" data-wb="reshoot" data-id="'+s.id+'">다시 보내기</button>':'')+'</li>';
  }
  function scanHTML(){
    const total=pageCount(),done=readPages(),busyShots=shots.some(s=>['wait','checking','reading'].includes(s.state));
    return head('답안지만 찍으면 돼요. 워크북은 찍지 않아도 돼요.')+'<section class="wb-card wb-scan"><div class="wb-pages">'+Array.from({length:total},(_,i)=>'<span class="'+(done.includes(i+1)?'is-done':'')+'">'+(i+1)+'쪽'+(done.includes(i+1)?' 읽음':'')+'</span>').join('')+'</div>'+
      '<ul class="wb-tips"><li>한 쪽씩, 네 모서리의 검은 표시가 모두 보이게 찍어 주세요.</li><li>밝은 곳에서 그림자 없이 위에서 똑바로 찍어 주세요.</li></ul>'+
      '<div class="wb-shoot"><button type="button" class="wb-btn primary" data-wb="camera">사진 찍기</button><button type="button" class="wb-btn" data-wb="album">앨범에서 고르기</button></div>'+
      (shots.length?'<ul class="wb-shots" aria-live="polite">'+shots.map(shotHTML).join('')+'</ul>':'')+
      '<nav class="wb-foot"><button type="button" class="wb-btn" data-wb="solve">직접 입력하기</button><button type="button" class="wb-btn primary" data-wb="check"'+(done.length&&!busyShots?'':' disabled')+'>'+(done.length&&done.length<total&&!busyShots?done.length+'쪽만 읽음 · 답 확인':'읽은 답 확인')+'</button></nav></section>';
  }
  function addShots(files){
    shots=shots.filter(s=>s.id!==replacing);replacing='';
    for(const file of files.slice(0,8))shots.push({id:String(++shotNo),file,url:'',state:'wait'});
    error='';if(view!=='scan')view='scan';draw();pump();
  }
  // 앱에서는 휴대폰의 문서 스캔 화면을, 웹에서는 카메라를 연다. iPhone 앱은 window.cnScan으로, Android 앱은 파일 선택 요청을 받아서 연결한다.
  async function shoot(){
    if(typeof window.cnScan!=='function'){camera.click();return;}
    try{const list=await window.cnScan();if(!gone&&Array.isArray(list)&&list.length)addShots(list.map(fromBase64));}
    catch{camera.click();}
  }
  // 두 장까지 함께 읽는다. 쪽 번호는 서버가 사진에서 알아내므로 찍는 순서는 상관없다.
  async function pump(){
    const s=shots.find(x=>x.state==='wait');
    if(gone||!s||reading>=2)return;
    const forId=assignmentId;
    reading++;s.state=s.ready?'reading':'checking';if(view==='scan')draw();pump();
    try{
      if(!s.ready){
        await new Promise(done=>setTimeout(done,30));   // 계산이 화면을 잠깐 멈추므로 진행 표시를 먼저 그린다.
        s.ready=await prepare(s.file,data.book);s.file=null;s.url=s.ready.url;
        if(gone||assignmentId!==forId)return;
        if(s.ready.problems.length){s.state='retake';s.error=s.ready.problems.map(p=>RETAKE[p]).join(' ');return;}
        s.state='reading';if(view==='scan')draw();
      }
      const {page,cells}=s.ready,r=await deps.scan({assignmentId:forId,photo:s.url.split(',')[1],...(cells?{page,cells}:{})});
      if(gone||assignmentId!==forId)return;
      Object.assign(s,{state:'done',page:r.page,count:Object.keys(r.answers).length,ready:null});
      shots=shots.filter(x=>x===s||!(x.state==='done'&&x.page===r.page||x.state==='retake'&&x.ready.page===r.page));
      answers={...answers,...r.answers};data.scan={pages:r.pages,unsure:r.unsure};dirty=true;remember();
    }catch(e){s.state='failed';s.error=e?.message||'사진을 읽지 못했어요.';}
    finally{reading--;if(!gone){if(view==='scan')draw();pump();}}
  }
  function checkRow(q){
    const row=answers[q.id]||[];
    const body=q.type==='choice'||q.type==='multi'?'<div class="wb-pills" role="'+(q.type==='choice'?'radiogroup':'group')+'">'+q.choices.map((c,i)=>'<button type="button" class="wb-choice is-mini" role="'+(q.type==='choice'?'radio':'checkbox')+'" aria-checked="'+row.map(String).includes(String(i+1))+'" data-wb="choose" data-id="'+q.id+'" data-value="'+(i+1)+'" aria-label="'+esc(c)+'">'+esc(q.marks?q.marks[i]:q.choices.length<=3&&c.length<=16?c:circled(i+1))+'</button>').join('')+'</div>'
      :'<div class="wb-fields">'+q.fields.map((f,i)=>f.given?'':fieldHTML(q,f,i,true)).join('')+'</div>';
    return '<div class="wb-rq"><details><summary><b>'+questionName(q.id)+'</b></summary><p class="wb-prompt">'+esc(q.prompt)+'</p></details>'+body+'</div>';
  }
  function checkHTML(){
    const qs=data.book.questions,unsure=new Set(data.scan?.unsure||[]),blank=qs.filter(q=>!unsure.has(q.id)&&!answered(q,answers[q.id]));
    const first=qs.filter(q=>unsure.has(q.id)),rest=qs.filter(q=>!first.includes(q)&&!blank.includes(q)),missing=pageCount()-readPages().length;
    const group=(title,note,list)=>list.length?'<section class="wb-card"><h2 class="wb-h">'+title+' <small>'+list.length+'문항</small></h2>'+(note?'<p class="wb-from">'+note+'</p>':'')+list.map(checkRow).join('')+'</section>':'';
    return head('답안지에 쓴 것과 다르게 읽힌 곳만 고치면 돼요. <span class="wb-saved" role="status">'+esc(saved)+'</span>')+
      (missing>0?'<p class="wb-error">답안지 '+pageCount()+'쪽 가운데 '+missing+'쪽을 아직 읽지 않았어요. <button type="button" class="wb-link" data-wb="scan">나머지 찍기</button></p>':'')+
      '<div class="wb-result">'+group('한 번 더 확인해 주세요','글씨가 흐리거나 여러 가지로 읽혔어요. 선생님도 사진과 함께 확인해요.',first)+group('답이 없는 문항','답안지가 비어 있었어요. 비워 두면 오답으로 채점돼요.',blank)+group('읽은 답','',rest)+
      '<section class="wb-card wb-confirm"><strong><span class="wb-count">'+count()+' / '+qs.length+'</span></strong><p>제출하면 바로 채점되고 답을 고칠 수 없어요.</p><nav class="wb-foot"><button type="button" class="wb-btn" data-wb="scan">사진 더 찍기</button><button type="button" class="wb-btn primary" data-wb="submit"'+(count()?'':' disabled')+'>제출하기</button></nav></section></div>';
  }
  const head=sub=>'<header class="wb-head">'+(deps.embedded?'':'<button type="button" class="wb-back" data-wb="close">과제로 돌아가기</button>')+(deps.embedded&&!window.cnApp?.print?'':'<button type="button" class="wb-back wb-printbtn" data-wb="print">인쇄용 PDF</button><button type="button" class="wb-back wb-printbtn" data-wb="sheet">답안지 PDF</button>')+'<h1>'+esc(data.title)+'</h1><p>'+sub+'</p></header>';
  function solveHTML(){
    const p=passage(),last=page===data.book.passages.length-1;
    return head((data.book.stage==='main'?'답을 입력해 제출하면 바로 채점돼요 · ':'')+'마감 '+esc(dueText(data.due))+' · 입력한 답 <span class="wb-count">'+count()+' / '+data.book.questions.length+'</span> <span class="wb-saved" role="status">'+esc(saved)+'</span>')+scanCard()+chips()+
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
    el.innerHTML=(error?'<p class="wb-error" role="alert">'+esc(error)+'</p>':'')+(data?({solve:solveHTML,scan:scanHTML,check:checkHTML,confirm:confirmHTML,result:resultHTML}[view])():error?'<nav class="wb-foot"><button type="button" class="wb-btn" data-wb="retry">다시 열기</button></nav>':'<p class="wb-empty">워크북을 여는 중이에요…</p>');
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
    if(act==='sheet')printAnswerSheet(data,true);
    if(act==='camera'){replacing='';shoot();}
    if(act==='retake'){replacing=id;shoot();}
    if(act==='sendanyway'){const s=shots.find(x=>x.id===id);if(s){s.state='wait';draw();pump();}}
    if(act==='album'){replacing='';album.click();}
    if(act==='scan'){stopPicking();save();view='scan';draw(true);}
    if(act==='check'){save();view='check';draw(true);}
    if(act==='reshoot'){const s=shots.find(x=>x.id===id);if(s){s.state='wait';draw();pump();}}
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
  // 앞 장을 읽는 동안 다음 장을 찍어도 화면이 새로 그려지며 사진을 잃지 않게, 파일 입력은 화면 밖에 하나씩만 둔다.
  const picker=camera=>{
    const node=document.createElement('input');node.type='file';node.accept='image/*';node.className='wb-file';node.tabIndex=-1;node.setAttribute('aria-hidden','true');
    node.multiple=true;if(camera)node.setAttribute('capture','environment');
    node.addEventListener('change',()=>{const files=[...node.files];node.value='';if(files.length&&!gone)addShots(files);});
    document.body.append(node);return node;
  };
  const camera=picker(true),album=picker(false);
  const hidden=()=>{if(document.hidden)save();};
  el.addEventListener('click',clicked);el.addEventListener('input',input);document.addEventListener('visibilitychange',hidden);
  // iPhone 앱은 화면을 닫기 직전에 이 함수로 마지막 답까지 저장한다.
  if(deps.embedded)window.cnSaveWorkbook=save;
  load();
  return {el,save,destroy(){gone=true;clearTimeout(timer);el.removeEventListener('click',clicked);el.removeEventListener('input',input);camera.remove();album.remove();document.removeEventListener('visibilitychange',hidden);}};
}

/** 선생님용: 문항별 답안 확인, 정오 정정. deps = {open, act, notify, openExtra, onChange} */
export function mountWorkbookReview(el,ids,deps){
  let data=null,filter='',busy=false,error='',gone=false,whyOpen=true,photosOpen=true,zoom=0;
  let photos={};
  el.className='wb wb-review';
  // 학생이 보낸 답안지 사진. 누르면 크게 본다.
  async function loadPhotos(){
    for(const page of data?.scan?.pages||[])if(!photos[page]){
      try{photos[page]=(await deps.photo({...ids,page})).photo;}catch(e){photos[page]={error:e?.message||'사진을 불러오지 못했습니다.'};}
      if(!gone)draw();
    }
  }
  const photosHTML=()=>data.scan?.pages.length?'<details class="wb-whybox wb-photos"'+(photosOpen?' open':'')+'><summary>학생이 찍은 답안지 '+data.scan.pages.length+'쪽</summary><div>'+data.scan.pages.map(p=>{const v=photos[p];return typeof v==='string'?'<button type="button" data-wb="zoom" data-page="'+p+'" aria-label="답안지 '+p+'쪽 크게 보기" aria-pressed="'+(zoom===p)+'"><img src="'+v+'" alt="답안지 '+p+'쪽"></button>':'<p class="wb-from">'+p+'쪽 · '+esc(v?.error||'불러오는 중입니다…')+'</p>';}).join('')+'</div></details>':'';
  async function load(){
    try{const first=!data;data=await deps.open(ids);if(first&&data.scan)whyOpen=false;if(!filter)filter=!data.results?'all':data.result.review?'review':'wrong';}catch(e){error=e?.message||'답안을 불러오지 못했습니다.';}
    draw();if(deps.photo)loadPhotos();
  }
  function draw(){
    if(gone)return;
    if(!data){el.innerHTML='<p class="wb-empty">'+esc(error||'답안을 불러오는 중입니다…')+'</p>';return;}
    const r=data.result,results=data.results,linked=new Map();
    for(const x of data.extras)for(const item of x.items)for(const from of item.from)linked.set(from,[...(linked.get(from)||[]),item.q]);
    const list=data.book.questions.filter(q=>filter==='all'||!results||(filter==='review'?results[q.id].review:!results[q.id].ok));
    const totals=results?[['review','확인할 답 '+r.review],['wrong','틀린 문항 '+(r.total-r.correct)],['all','전체 '+r.total]]:[];
    el.innerHTML=(error?'<p class="wb-error" role="alert">'+esc(error)+'</p>':'')+
      (results?'<div class="wb-summary"><strong>'+r.correct+'<small> / '+r.total+'문항 정답</small></strong>'+data.extras.map(x=>'<button type="button" class="wb-btn" data-wb="extra" data-id="'+esc(x.id)+'">추가문항 '+x.items.length+'개 · '+(x.submitted?'제출 완료':'제출 전')+'</button>').join('')+'</div>'+photosHTML()+(data.extras.length?'<details class="wb-whybox"'+(whyOpen?' open':'')+'><summary>추가문항 배정 이유 '+data.extras.reduce((n,x)=>n+x.items.length,0)+'개</summary>'+whyList(data.extras,false)+'</details>':'')+'<div class="wb-pills">'+totals.map(([k,l])=>'<button type="button" class="wb-pill" data-wb="filter" data-value="'+k+'" aria-pressed="'+(filter===k)+'">'+l+'</button>').join('')+'</div>'
        :'<p class="wb-from">아직 제출하지 않았습니다. 아래에서 문항과 정답을 미리 볼 수 있습니다.</p>')+
      list.map(q=>{const v=results?.[q.id],extras=linked.get(q.id);
        return '<div class="wb-rq" id="wb-r-'+q.id+'"><div class="wb-qhead"><b>'+questionName(q.id)+'</b>'+conceptTags(q)+(v?.review?'<span class="wb-tag line">확인 필요</span>':'')+(v&&data.scan?.unsure.includes(q.id)?'<span class="wb-tag line">글씨 불확실</span>':'')+(data.scan?.read?.[q.id]?'<span class="wb-tag line">학생이 고침</span>':'')+(q.draft?'<span class="wb-tag line">정답 초안</span>':'')+
          (v?'<span class="wb-judge" role="group" aria-label="정오 정정"><button type="button" data-wb="mark" data-id="'+q.id+'" data-value="1" aria-pressed="'+v.ok+'">맞음</button><button type="button" data-wb="mark" data-id="'+q.id+'" data-value="" aria-pressed="'+!v.ok+'">틀림</button></span>':'')+'</div>'+
          (q.why?'<p class="wb-why"><b>배정 이유</b>'+esc(whyText(q.why,false))+'</p>':'')+
          '<p class="wb-prompt">'+esc(q.prompt)+'</p><dl>'+(v?'<div><dt>학생 답</dt><dd>'+shownAnswer(q,data.answers[q.id])+'</dd></div>':'')+(data.scan?.read?.[q.id]?'<div><dt>사진</dt><dd>'+shownAnswer(q,data.scan.read[q.id])+'</dd></div>':'')+'<div><dt>정답</dt><dd>'+shownSolution(q)+'</dd></div></dl>'+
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
    if(act==='zoom'){zoom=zoom===Number(b.dataset.page)?0:Number(b.dataset.page);draw();}
    if(act==='extra')deps.openExtra?.(b.dataset.id);
    if(act==='print')printWorkbooks([data]);
    if(act==='mark')change({type:'workbook.mark',questionId:b.dataset.id,correct:Boolean(b.dataset.value)},'정정했습니다. 점수와 추가문항도 맞췄습니다.');
    if(act==='reopen'){
      if(!armed){armed=true;b.textContent='한 번 더 누르면 학생이 다시 풀 수 있습니다';return;}
      armed=false;filter='';change({type:'workbook.reopen'},'학생이 이어서 고쳐 다시 제출할 수 있습니다.');
    }
  }
  el.addEventListener('toggle',e=>{if(e.target.matches?.('.wb-photos'))photosOpen=e.target.open;else if(e.target.matches?.('.wb-whybox'))whyOpen=e.target.open;},true);
  el.addEventListener('click',clicked);draw();load();
  return {destroy(){gone=true;el.removeEventListener('click',clicked);}};
}
