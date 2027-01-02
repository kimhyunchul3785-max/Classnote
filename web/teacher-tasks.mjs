// 선생님 화면의 과제(틀린 문항 모으기, 학생별 추가 문항 PDF)와 단어시험. teacher.mjs가 화면 도구를 넘겨준다.
import {belongsToAssignment} from '/domain.mjs';
import {BOOKS,checkTally,extraNumbers,isTask,markName,marksText,missedBook,pagesFor,sheetTitle,upcomingBooking} from '/tasks.mjs';
import {MAX_TEST,parseWords} from '/words.mjs';
import {makeXlsx} from '/xlsx.mjs';
import {canSaveFile} from '/stats-view.mjs';
import {mountWords,printWordSheets} from '/tasks-view.mjs';
import {esc,today,addDays,dateLabel,studentName,targetLabel,pill,makeEmpty,target,convertTarget,formFields} from './teacher-forms.mjs';

const {field,input,select,two,area}=formFields;
const byName=(a,b)=>a.name.localeCompare(b.name,'ko');
const PART=1050000;   // 3의 배수라 조각마다 따로 바꿔도 base64가 이어진다.
const toBase64=bytes=>{let s='';for(let i=0;i<bytes.length;i+=32768)s+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(s);};
const fromBase64=text=>Uint8Array.from(atob(text),c=>c.charCodeAt(0));
const fileName=text=>text.replace(/[\\/:*?"<>|]/g,' ').trim();
const marksHTML=(v,check)=>'<b>틀림</b> '+(marksText(v,check.wrong)||'없음')+(check.hard.length?'<br><b>어려움</b> '+marksText(v,check.hard):'');
const pagesText=list=>{const out=[];for(const p of list){const last=out.at(-1);if(last&&last[1]===p-1)last[1]=p;else out.push([p,p]);}return out.map(([a,b])=>a===b?a:a+'-'+b).join(', ');};
function parsePages(text,total,no){
  const out=[];
  for(const part of String(text||'').split(/[,\s]+/).filter(Boolean)){
    const m=/^(\d+)(?:[-~](\d+))?$/.exec(part),a=Number(m?.[1]),b=Number(m?.[2]||a);
    if(!m||a<1||b<a||b>total)throw new Error(no+'번의 PDF 쪽을 확인해 주세요. 1쪽부터 '+total+'쪽까지 ‘3-4, 7’처럼 적습니다.');
    for(let p=a;p<=b;p++)out.push(p);
  }
  return out;
}
async function saveFile(blob,name){
  if(!canSaveFile()){
    const file=new File([blob],name,{type:blob.type});
    if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file]});}catch(e){if(e.name!=='AbortError')throw e;}return;}
    throw new Error('앱에서는 파일을 저장할 수 없습니다. PC 웹에서 같은 화면을 열어 받아 주세요.');
  }
  const url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download=name;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
const pdfTools=()=>import('/pdf-lib.mjs');
async function openPdf(bytes){
  const {PDFDocument}=await pdfTools();
  try{return await PDFDocument.load(bytes);}catch(e){throw new Error(/encrypt/i.test(e?.message)?'암호가 걸린 PDF입니다. 암호를 풀어 다시 저장한 파일을 올려 주세요.':'PDF를 열지 못했습니다. 다른 파일로 다시 시도해 주세요.');}
}
// PDF 기본 글꼴에는 한글이 없어 이름표와 머리글은 그림으로 만들어 붙인다.
const FONT='Pretendard,"Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif';
async function nameTag(text){
  const canvas=document.createElement('canvas'),pen=canvas.getContext('2d'),font='600 44px '+FONT;
  pen.font=font;canvas.width=Math.ceil(pen.measureText(text).width)+24;canvas.height=60;
  pen.fillStyle='#fff';pen.fillRect(0,0,canvas.width,60);pen.font=font;pen.fillStyle='#000';pen.textBaseline='middle';pen.fillText(text,12,31);
  return {url:canvas.toDataURL('image/png'),ratio:canvas.width/60};
}
const HEAD=66;   // 첫 쪽 머리글 높이(pt)
// 첫 쪽 맨 위: 왼쪽에 제목과 번호, 오른쪽에 학생 정보.
function headBand(width,{title,numbers,name,info}){
  const k=4,canvas=document.createElement('canvas'),pen=canvas.getContext('2d');canvas.width=Math.round(width*k);canvas.height=HEAD*k;
  const put=(text,size,weight,y,right)=>{pen.font=weight+' '+size*k+'px '+FONT;pen.textAlign=right?'right':'left';pen.fillText(text,right?canvas.width-28*k:28*k,y*k,(width/2-34)*k*(right?.95:1.05));};
  pen.fillStyle='#fff';pen.fillRect(0,0,canvas.width,canvas.height);pen.fillStyle='#000';
  put(title,19,700,32);put(numbers,10.5,500,49);put(name,15,700,31,true);put(info,10,400,48,true);
  pen.fillRect(28*k,58*k,canvas.width-56*k,1.2*k);
  return canvas.toDataURL('image/png');
}
/**
 * sheets=[{name,title,numbers,info,pages,keyPages}] → 학생마다 추가 문항 뒤에 답지를 이어 붙인 PDF. 첫 쪽은 머리글 자리만큼 줄여 넣는다.
 * even이면 홀수 쪽인 학생 뒤에 빈 쪽을 넣어 양면 인쇄에서 새 종이로 시작한다.
 */
export async function buildExtraPdf(bytes,keyBytes,sheets,{even=false}={}){
  const {PDFDocument}=await pdfTools(),out=await PDFDocument.create(),source={main:await openPdf(bytes)},drawn=new Map();
  source.key=keyBytes===bytes?source.main:keyBytes?await openPdf(keyBytes):null;
  // 같은 쪽을 여러 학생이 받아도 한 번만 담아 파일이 커지지 않게 한다.
  async function art(kind,no){
    const id=(source[kind]===source.main?'main':kind)+no;
    if(!drawn.has(id)){const page=source[kind].getPage(no-1),box=page.getCropBox();drawn.set(id,{box,turn:page.getRotation(),art:page.node.Contents()?await out.embedPage(page,{left:box.x,bottom:box.y,right:box.x+box.width,top:box.y+box.height}):null});}
    return drawn.get(id);
  }
  for(const s of sheets){
    const list=[...s.pages.map(no=>['main',no]),...(source.key?s.keyPages.map(no=>['key',no]):[])];let last;
    for(const [i,[kind,no]] of list.entries()){
      const {box,turn,art:drawing}=last=await art(kind,no),page=out.addPage([box.width,box.height]),scale=i?1:(box.height-HEAD)/box.height;
      page.setRotation(turn);if(drawing)page.drawPage(drawing,{x:box.width*(1-scale)/2,y:0,width:box.width*scale,height:box.height*scale});
      if(!i)page.drawImage(await out.embedPng(headBand(box.width,s)),{x:0,y:box.height-HEAD,width:box.width,height:HEAD});
      else{
        const tag=await nameTag(s.name+' · '+s.title+(kind==='key'?' 답지':'')+'  '+(i+1)+' / '+list.length),image=await out.embedPng(tag.url),h=13,w=Math.min(h*tag.ratio,box.width-40);
        page.drawImage(image,{x:box.width-w-20,y:box.height-h-7,width:w,height:h});
      }
    }
    if(even&&list.length%2)out.addPage([last.box.width,last.box.height]);
  }
  return out.save();
}

export function createTasks(h){
  const {ctx,state,find,btn,panelHead,headline,icon,avatar}=h,call=ctx.call,files=new Map();
  let lists=null,ready=false,loading=false,words=null,options={hard:true,even:true},slotPick='';
  const live=stage=>state().assignments.filter(a=>a.workbook?.stage===stage);
  const people=a=>state().students.filter(st=>belongsToAssignment(state(),a,st)).sort(byName);
  const recordOf=(a,sid)=>state().records.find(r=>r.assignmentId===a.id&&r.studentId===sid);
  const slotFor=r=>{const s=state(),own=s.bookings.find(b=>b.id===r.check.bookingId&&b.status!=='cancelled')||upcomingBooking(s,r.studentId,'');return own&&s.slots.find(x=>x.id===own.slotId)||null;};
  const slotName=s=>dateLabel(s.date)+' '+s.start;
  const modal=()=>h.dialog();

  // ── 목록
  function table(rows,unit,empty){
    const s=state();
    return rows.length?'<div class="ct-table-wrap"><table class="ct-table"><thead><tr><th>이름</th><th>대상</th><th>마감 (한국 시간)</th><th>제출</th><th></th></tr></thead><tbody>'+rows.map(a=>{
      const mine=s.records.filter(r=>r.assignmentId===a.id),done=mine.filter(r=>r.submittedAt).length,news=mine.filter(r=>r.fresh).length,review=mine.filter(r=>r.result?.review).length;
      return '<tr data-action="assignment" data-id="'+esc(a.id)+'"><td><button type="button" class="ct-name-btn" data-action="assignment" data-id="'+esc(a.id)+'"><span><b>'+esc(a.title)+'</b><small>'+esc(unit(a))+'</small></span></button></td><td>'+esc(targetLabel(s,a))+'</td><td class="ct-num" data-label="마감">'+esc(a.due.replace('T',' '))+'</td><td data-label="제출">'+done+' / '+people(a).length+'명'+(news?' '+pill('새 제출 '+news,'green'):'')+(review?' '+pill('확인할 답','amber'):'')+'</td><td>'+icon('chevron',16)+'</td></tr>';}).join('')+'</tbody></table></div>':empty;
  }
  const newest=(a,b)=>b.due.localeCompare(a.due);
  const trash=()=>state().trash?.length?'<div class="ct-trash">'+btn('삭제한 과제 '+state().trash.length+'개','trash',{},'ct-link')+'</div>':'';
  const extraName=a=>{const x=a.workbook.extra;return !x?'추가 문항 PDF 없음':x.key?'추가 문항과 답지 준비됨':'추가 문항 준비됨(답지 없음)';};
  function work(old){
    return headline('과제','학생이 틀린 연습 문항과 같은 번호의 추가 문항을 모아 학생별 파일로 만듭니다.',btn('과제 내기','check-new',{},'ct-btn ct-primary','plus'))+h.freshPanel(20)+
      '<section class="ct-panel">'+panelHead('과제 목록','<div class="ct-inline">'+(ctx.demo?'':btn('제출 알림 설정','alerts',{},'ct-link'))+btn('틀린 기록 엑셀','marks-save',{},'ct-link')+'</div>')+table(live('check').sort(newest),a=>a.workbook.groups.reduce((n,x)=>n+x,0)+'문항 · '+extraName(a),makeEmpty('아직 낸 과제가 없습니다.','과제를 내면 학생이 틀린 문항과 클리닉 시간을 한 번에 제출합니다.'))+trash()+'</section>'+old;
  }
  function loadLists(){
    if(lists||loading)return;loading=true;
    call('words/lists',{}).then(r=>{lists=r.lists;ready=r.ready;},e=>{lists=[];h.notify(e?.message||'단어장을 불러오지 못했습니다.');}).finally(()=>{loading=false;if(h.route()==='words')h.render(true);});
  }
  function wordsPage(){
    loadLists();
    const tests=live('words').filter(a=>!a.workbook.parentId).sort(newest);
    return headline('단어시험','단어장에서 시험지를 뽑아 인쇄하고, 학생이 찍어 올리면 바로 채점합니다.',btn('단어장 추가','list-new',{},'ct-btn','book')+btn('시험 만들기','test-new',{},'ct-btn ct-primary','plus'))+
      '<section class="ct-panel">'+panelHead('단어시험 목록')+table(tests,a=>{const n=state().assignments.filter(x=>x.workbook?.parentId===a.id).length;return a.workbook.words.length+'단어'+(n?' · 재시험 '+n+'명':'');},makeEmpty('아직 만든 단어시험이 없습니다.',lists?.length?'':'먼저 단어장을 추가해 주세요.'))+trash()+'</section>'+
      '<section class="ct-panel" style="margin-top:17px">'+panelHead('단어장')+(!lists?makeEmpty('불러오는 중입니다.'):lists.length?lists.map(l=>'<div class="ct-detail-item"><div><strong>'+esc(l.title)+'</strong><small>'+l.total+'단어</small></div>'+btn('보기·수정','list-edit',{id:l.id},'ct-btn ct-small')+btn('시험 만들기','test-new',{list:l.id},'ct-btn ct-small')+'</div>').join(''):makeEmpty('단어장이 없습니다.','엑셀에서 단어와 뜻을 복사해 붙이거나 PDF를 올리면 됩니다.'))+'</section>';
  }

  // ── 과제 내기. 워크북은 복습 번호와 연습 번호로 이뤄지고, 추가 문항은 연습 번호와 같은 번호로 연결한다.
  function checkForm(studentId,a){
    const v=a?.workbook,extra=v?.extra,book=BOOKS[0],start=v||book,old=Boolean(a)&&!v.review;
    const reviews=old?[]:start.groups.slice(0,start.review),drills=old?v.groups:start.groups.slice(start.review);
    const pdf={main:extra?{file:extra.file,name:extra.name,pages:extra.pages}:null,key:extra?.key?{file:extra.key.file,name:extra.key.name,pages:extra.key.pages}:null};
    const map={main:extra?.map||[],key:extra?.key?.map||[]};let uploading=false;
    const box=(kind,title,help,each)=>'<div class="ct-pdfbox" data-box="'+kind+'"><label class="ct-field"><span>'+title+'</span><input type="file" name="'+kind+'" accept="application/pdf,.pdf"></label><p class="ct-help" data-info role="status" data-help="'+esc(help)+'"></p><div class="ct-inline" data-fill>'+field('1번의 시작 쪽',input(kind+'From',1,'number','min="1"'))+field('쪽 배치',select(kind+'Each',[['1','한 번호에 1쪽'],['2','한 번호에 2쪽'],['3','한 번호에 3쪽'],['0.5','한 쪽에 번호 2개']],each))+btn('쪽 채우기','check-fill',{kind},'ct-btn ct-small')+btn('PDF 열어 보기','check-view',{kind},'ct-btn ct-small')+'</div></div>';
    h.openModal(a?'과제 수정':'과제 내기',
      field('과제 이름',input('title',a?.title??book.title,'text','required maxlength="150" placeholder="예: WEEK 2 워크북"'))+
      target(state(),studentId,a||{})+two(field('마감',input('due',a?.due||addDays(today(),7)+'T23:59','datetime-local','required')),field('안내 <small>선택</small>',input('description',a?.description,'text','maxlength="1000"')))+
      '<h4 class="ct-part">문항 구성</h4>'+(old?input('reviewCount',0,'hidden'):field('복습 문항 수',input('reviewCount',reviews.length,'number','required min="0" max="40"'))+'<p class="ct-help">번호마다 질문(Q)이 몇 개인지 적어 주세요. 처음 값은 1주차 최종본과 같습니다.</p><div class="ct-counts" data-counts></div>')+
      two(field(old?'번호 수':'연습 문항 수',input('drillCount',drills.length,'number','required min="1" max="40"')),old?field('번호마다 문항 수',input('drillAsk',Math.max(...drills),'number','required min="1" max="20" disabled')):field('문제 아래 질문 수',input('drillAsk',Math.max(...drills)-1,'number','required min="0" max="10"')))+
      '<h4 class="ct-part">추가 문항</h4><p class="ct-help">학생이 연습 문항 1, 4, 9번을 틀리면 추가 문항 1, 4, 9번과 그 답지만 모아 한 파일로 만듭니다. PDF는 과제를 낸 뒤에 올려도 됩니다.</p>'+
      box('main','추가 문항 PDF','추가 문항이 들어 있는 PDF를 골라 주세요.','1')+box('key','답지 PDF','답지가 추가 문항 PDF 안에 함께 있으면 비워 두고 아래에 쪽만 적어 주세요.','0.5')+
      '<div class="ct-groups" data-pages-list></div>',
      btn('닫기','close')+'<button type="submit" class="ct-btn ct-primary">'+(a?'변경 저장':'과제 내기')+'</button>',{build(f){
        if(uploading)throw new Error('PDF를 올리는 중입니다. 잠시만 기다려 주세요.');
        const groups=[...counts(),...drillGroups()];let out=null;
        if(pdf.main){
          const key=pdf.key||pdf.main,read=(kind,total)=>rows().map((r,i)=>parsePages(r.querySelector('[data-page="'+kind+'"]').value,total,i+1)),main=read('main',pdf.main.pages),keys=read('key',key.pages);
          if(!main.some(p=>p.length))throw new Error('번호마다 추가 문항이 있는 PDF 쪽을 적어 주세요.');
          if(pdf.key&&!keys.some(p=>p.length))throw new Error('번호마다 답지가 있는 PDF 쪽을 적어 주세요.');
          out={...pdf.main,map:main,key:keys.some(p=>p.length)?{...key,map:keys}:null};
        }else if(pdf.key)throw new Error('답지와 함께 추가 문항 PDF도 골라 주세요.');
        return {type:'check.save',...(a?{id:a.id}:{}),...convertTarget(f),title:f.title,due:f.due,description:f.description,groups,review:groups.length-drillGroups().length,extra:out};
      },after:()=>{const made=find('assignments',ctx.lastResult?.id||a?.id);if(made)checkModal(made);}});
    const form=modal().querySelector('form'),el=form.elements,list=form.querySelector('[data-pages-list]'),countBox=form.querySelector('[data-counts]'),rows=()=>[...list.querySelectorAll('.ct-group:not(.is-head)')];
    const clamp=(x,max,min=1)=>Math.min(max,Math.max(min,Math.floor(Number(x))||min));
    const counts=()=>countBox?[...countBox.querySelectorAll('input')].map(x=>Number(x.value)):[];
    const drillGroups=()=>old?drills:Array(clamp(el.drillCount.value,40)).fill(clamp(el.drillAsk.value,10,0)+1);
    const drawCounts=values=>{if(countBox)countBox.innerHTML=values.map((n,i)=>'<label>'+(i+1)+'번 <input type="number" min="1" max="20" required value="'+n+'" aria-label="복습 '+(i+1)+'번 질문 수"></label>').join('');};
    const keepMap=()=>{for(const kind of ['main','key'])map[kind]=rows().map((r,i)=>{const p=r.querySelector('[data-page="'+kind+'"]');try{return parsePages(p.value,600,i+1);}catch{return map[kind][i]||[];}});};
    function refresh(){
      for(const kind of ['main','key']){
        const b=form.querySelector('[data-box="'+kind+'"]'),info=b.querySelector('[data-info]'),file=pdf[kind];
        info.textContent=uploading===kind?'PDF를 올리는 중입니다…':file?file.name+' · '+file.pages+'쪽':info.dataset.help;
        b.querySelector('[data-fill]').hidden=!(file||kind==='key'&&pdf.main);
      }
      form.querySelector('[data-box="key"]').hidden=!pdf.main&&!pdf.key;list.hidden=!pdf.main;
      if(!list.hidden)list.innerHTML='<div class="ct-group has-key is-head"><span>번호</span><span>추가 문항 쪽 (예: 3-4)</span><span>답지 쪽'+(pdf.key?'':' (같은 PDF)')+'</span></div>'+drillGroups().map((_,i)=>'<div class="ct-group has-key"><b>'+(i+1)+'번</b>'+['main','key'].map(kind=>'<input type="text" data-page="'+kind+'" value="'+esc(pagesText(map[kind][i]||[]))+'" aria-label="'+(i+1)+'번 '+(kind==='main'?'추가 문항':'답지')+' 쪽">').join('')+'</div>').join('');
    }
    function fill(kind){
      const file=pdf[kind]||pdf.main,from=clamp(el[kind+'From'].value,file.pages),each=Number(el[kind+'Each'].value);
      map[kind]=drillGroups().map((_,i)=>(each<1?[from+Math.floor(i*each)]:Array.from({length:each},(_,k)=>from+i*each+k)).filter(p=>p<=file.pages));
    }
    form.addEventListener('change',async e=>{
      const t=e.target,kind=t.name;
      if(t===el.reviewCount&&countBox){const now=counts();drawCounts(Array.from({length:clamp(t.value,40,0)},(_,i)=>now[i]||4));}
      if(t===el.drillCount||t===el.drillAsk){if(!list.hidden)keepMap();refresh();}
      if((kind==='main'||kind==='key')&&t.files?.[0]){
        const pick=t.files[0];if(!list.hidden)keepMap();uploading=kind;refresh();
        try{
          const bytes=new Uint8Array(await pick.arrayBuffer()),pages=(await openPdf(bytes)).getPageCount();
          let id='';
          for(let i=0;i*PART<bytes.length;i++){
            id=(await call('files/put',{id,part:i,data:toBase64(bytes.subarray(i*PART,(i+1)*PART))})).id;
            const info=form.querySelector('[data-box="'+kind+'"] [data-info]');if(info)info.textContent='PDF를 올리는 중입니다… '+Math.min(100,Math.round((i+1)*PART/bytes.length*100))+'%';
          }
          pdf[kind]={file:id,name:pick.name.slice(0,150),pages};files.set(id,bytes);
          // 번호 수와 쪽수가 맞으면 바로 채우고, 아니면 시작 쪽을 물어본다.
          const n=drillGroups().length;
          if(pages===n||pages===n*2||pages===n*3)el[kind+'Each'].value=String(pages/n);
          else if(pages===Math.ceil(n/2))el[kind+'Each'].value='0.5';
          if([n,n*2,n*3,Math.ceil(n/2)].includes(pages)&&!map[kind].some(p=>p.length))fill(kind);
        }catch(err){h.modalErr(err?.message||'PDF를 올리지 못했습니다.');t.value='';}
        uploading=false;refresh();
      }
    });
    form.addEventListener('click',e=>{
      const b=e.target.closest('[data-action]'),act=b?.dataset.action,kind=b?.dataset.kind;
      if(act==='check-fill'){keepMap();fill(kind);refresh();}
      if(act==='check-view')viewPdf((pdf[kind]||pdf.main).file);
    });
    drawCounts(reviews);refresh();
  }
  async function pdfBytes(id){
    if(files.has(id))return files.get(id);
    const first=await call('files/get',{id,part:0}),parts=[fromBase64(first.data)];
    for(let i=1;i<first.parts;i++)parts.push(fromBase64((await call('files/get',{id,part:i})).data));
    const bytes=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let at=0;for(const p of parts){bytes.set(p,at);at+=p.length;}
    files.set(id,bytes);return bytes;
  }
  async function viewPdf(id){
    const tab=window.open('','_blank');
    try{const url=URL.createObjectURL(new Blob([await pdfBytes(id)],{type:'application/pdf'}));if(tab)tab.location=url;else location.assign(url);}
    catch(e){tab?.close();h.modalErr(e?.message||'PDF를 열지 못했습니다.');}
  }

  // ── 제출 현황과 추가 문항
  function checkModal(a,slotId=slotPick){
    if(!a)return;
    const s=state(),sts=people(a),rows=sts.map(st=>({st,r:recordOf(a,st.id)})),done=rows.filter(x=>x.r?.check).map(x=>({...x,slot:slotFor(x.r)}));
    const slots=[...new Map(done.filter(x=>x.slot).map(x=>[x.slot.id,x.slot])).values()].sort((x,y)=>(x.date+x.start).localeCompare(y.date+y.start));
    slotPick=slots.some(x=>x.id===slotId)?slotId:slotId==='none'?'none':'';
    const shown=done.filter(x=>!slotPick||(slotPick==='none'?!x.slot:x.slot?.id===slotPick)),extra=a.workbook.extra,tally=checkTally(a,s.records),top=Math.max(1,...tally.map(t=>t.wrong.length+t.hard.length));
    const numbersOf=x=>extraNumbers(a.workbook,x.r.check,options.hard),todo=x=>numbersOf(x).length>0;
    h.openModal('과제 결과','<div class="ct-wide"><div class="ct-modal-title"><h3>'+esc(a.title)+'</h3><p>'+esc(targetLabel(s,a)+' · '+a.due.replace('T',' ')+' 마감 · 제출 '+done.length+' / '+sts.length+'명')+'</p></div>'+
      (extra?'<div class="ct-toolbar">'+(slots.length?'<label class="ct-check">클리닉 시간 <select data-slot>'+[['','제출한 학생 모두'],...slots.map(x=>[x.id,slotName(x)]),['none','신청하지 않은 학생']].map(([k,l])=>'<option value="'+esc(k)+'"'+(k===slotPick?' selected':'')+'>'+esc(l)+'</option>').join('')+'</select></label>':'')+
        '<label class="ct-check"><input type="checkbox" data-opt="hard"'+(options.hard?' checked':'')+'>맞혔지만 어려운 번호도 넣기</label><label class="ct-check"><input type="checkbox" data-opt="even"'+(options.even?' checked':'')+'>양면 인쇄용으로 학생마다 새 종이</label>'+
        '<button type="button" class="ct-btn ct-primary" data-make'+(shown.some(todo)?'':' disabled')+'>선택한 학생 추가 문항 PDF</button></div><p class="ct-help" data-making role="status"></p>'
        :'<div class="ct-toolbar"><span class="ct-help">추가 문항과 답지 PDF를 올리면 학생별 파일을 만들 수 있습니다.</span>'+btn('추가 문항 PDF 올리기','check-edit',{id:a.id},'ct-btn ct-primary')+'</div>')+
      '<h4 class="ct-subhead">제출한 학생</h4>'+(shown.length?shown.map((x,i)=>'<div class="ct-person-record">'+(extra?'<input type="checkbox" class="ct-pick" data-pick="'+esc(x.st.id)+'" aria-label="'+esc(x.st.name)+' 선택"'+(todo(x)?' checked':' disabled')+'>':'')+avatar(x.st.name,i)+'<div><b>'+esc(x.st.name)+'</b><small>'+esc('틀림 '+x.r.check.wrong.length+' · 어려움 '+x.r.check.hard.length+' · '+(x.slot?slotName(x.slot)+' 클리닉':'클리닉 신청 없음'))+'</small></div>'+(x.r.fresh?pill('새 제출','green'):'')+(extra&&todo(x)?'<button type="button" class="ct-btn ct-small" data-one="'+esc(x.st.id)+'">PDF</button>':'')+'<p class="ct-marks">'+marksHTML(a.workbook,x.r.check)+(numbersOf(x).length?'<br><b>추가 문항</b> '+numbersOf(x).join(', ')+'번':'')+'</p></div>').join(''):makeEmpty(done.length?'이 시간에 해당하는 학생이 없습니다.':'아직 제출한 학생이 없습니다.'))+
      (done.length<sts.length?'<h4 class="ct-subhead">아직 제출하지 않은 학생 '+(sts.length-done.length)+'명</h4><p class="ct-help">'+esc(rows.filter(x=>!x.r?.check).map(x=>x.st.name).join(', '))+'</p>':'')+
      (tally.length?'<h4 class="ct-subhead">많이 틀린 문항</h4><div class="ct-tally">'+tally.slice(0,12).map(t=>'<div><b>'+markName(a.workbook,t.id)+'</b><i><u style="width:'+Math.round((t.wrong.length+t.hard.length)/top*100)+'%"></u></i><small>틀림 '+t.wrong.length+'명'+(t.hard.length?' · 어려움 '+t.hard.length+'명':'')+'</small></div>').join('')+'</div>':'')+'</div>',
      btn('삭제','task-delete',{id:a.id},'ct-btn ct-danger')+btn('과제 수정','check-edit',{id:a.id},'ct-btn','pencil'));
    const d=modal();
    d.addEventListener('change',e=>{
      if(e.target.matches('[data-slot]'))checkModal(a,e.target.value||'all');
      if(e.target.dataset.opt){options={...options,[e.target.dataset.opt]:e.target.checked};if(e.target.dataset.opt==='hard')checkModal(a,slotPick||'all');}
    });
    d.addEventListener('click',e=>{
      const one=e.target.closest('[data-one]'),all=e.target.closest('[data-make]');
      if(one)make(a,[one.dataset.one],d);
      if(all)make(a,[...d.querySelectorAll('[data-pick]:checked')].map(x=>x.dataset.pick),d);
    });
    h.markSeen(s.records.filter(r=>r.fresh&&r.assignmentId===a.id).map(r=>r.id));
  }
  async function make(a,ids,d){
    const extra=a.workbook.extra,info=d.querySelector('[data-making]'),buttons=[...d.querySelectorAll('[data-make],[data-one]')],say=text=>{info.textContent=text;};
    if(!ids.length){say('추가 문항을 만들 학생을 골라 주세요.');return;}
    const off=buttons.map(b=>b.disabled);buttons.forEach(b=>b.disabled=true);say('추가 문항을 만드는 중입니다…');
    try{
      const gaps=new Set(),noKey=new Set(),sheets=[],title=sheetTitle(a.title);
      for(const id of ids){
        const st=find('students',id),check=recordOf(a,id).check,numbers=extraNumbers(a.workbook,check,options.hard),slot=slotFor({studentId:id,check});
        const have=numbers.filter(no=>extra.map[no-1]?.length);
        for(const no of numbers)if(!have.includes(no))gaps.add(no);else if(!extra.key?.map[no-1]?.length)noKey.add(no);
        if(have.length)sheets.push({name:st.name,title,numbers:'추가 문항 '+have.join(', ')+'번',info:[st.className,st.school,slot&&slotName(slot)+' 클리닉'].filter(Boolean).join(' · '),pages:pagesFor(extra.map,have),keyPages:extra.key?pagesFor(extra.key.map,have):[]});
      }
      if(!sheets.length)throw new Error('틀린 번호에 연결된 PDF 쪽이 없습니다. 과제 수정에서 쪽을 적어 주세요.');
      sheets.sort(byName);
      const main=await pdfBytes(extra.file),key=extra.key?await pdfBytes(extra.key.file):null,list=set=>[...set].sort((x,y)=>x-y).join(', ');
      await saveFile(new Blob([await buildExtraPdf(main,key,sheets,options)],{type:'application/pdf'}),fileName(title+(sheets.length===1?' '+sheets[0].name:' '+sheets.length+'명'))+'.pdf');
      say(sheets.length+'명의 추가 문항 파일을 저장했습니다.'+(gaps.size?' PDF 쪽을 적지 않은 '+list(gaps)+'번은 빠졌습니다.':'')+(noKey.size?' '+list(noKey)+'번은 답지 쪽이 없어 문항만 넣었습니다.':''));
    }catch(e){say(e?.message||'추가 문항을 만들지 못했습니다.');}
    buttons.forEach((b,i)=>b.disabled=off[i]);
  }
  /** 클리닉 시간대 창에서: 그 시간에 오는 학생이 제출한 과제마다 단추 하나. */
  function slotButtons(slotId){
    const ids=new Set(state().bookings.filter(b=>b.slotId===slotId&&b.status!=='cancelled').map(b=>b.studentId));
    const list=live('check').filter(a=>a.workbook.extra&&state().records.some(r=>r.assignmentId===a.id&&r.check&&ids.has(r.studentId))).sort(newest).slice(0,3);
    return list.length?'<h4 class="ct-subhead">나눠 줄 추가 문항</h4>'+list.map(a=>'<div class="ct-person-record"><div><b>'+esc(a.title)+'</b><small>이 시간 학생 가운데 제출 '+state().records.filter(r=>r.assignmentId===a.id&&r.check&&ids.has(r.studentId)).length+'명</small></div>'+btn('추가 문항 만들기','check-slot',{id:a.id,slot:slotId},'ct-btn ct-small')+'</div>').join(''):'';
  }

  // ── 단어장
  function listForm(row){
    let working=false;
    h.openModal(row?'단어장 수정':'단어장 추가',field('단어장 이름',input('title',row?.title,'text','required maxlength="100" placeholder="예: 수능 필수 어휘 1–30"'))+
      field('단어와 뜻','<textarea name="text" class="ct-wordtext" required spellcheck="false" placeholder="'+'abandon	버리다, 포기하다&#10;abundant	풍부한'+'">'+esc(row?.words.map(x=>x.w+'\t'+x.m).join('\n'))+'</textarea>')+
      '<p class="ct-help" data-count role="status"></p>'+(ready||ctx.demo?'<label class="ct-field"><span>PDF나 사진에서 가져오기 <small>AI가 옮겨 적습니다. 저장 전에 확인해 주세요</small></span><input type="file" name="file" accept="application/pdf,image/*" multiple></label>':''),
      (row?btn('단어장 삭제','list-delete',{id:row.id},'ct-btn ct-danger'):btn('닫기','close'))+'<button type="submit" class="ct-btn ct-primary">저장</button>',{async run(f){
        if(working)throw new Error('파일을 읽는 중입니다. 잠시만 기다려 주세요.');
        const {words:list}=parseWords(f.text);if(!list.length)throw new Error('한 줄에 단어와 뜻을 하나씩 적어 주세요.');
        await call('words/save',{...(row?{id:row.id}:{}),title:f.title,words:list});lists=null;words=null;
      }});
    const form=modal().querySelector('form'),area=form.elements.text,info=form.querySelector('[data-count]');
    const count=()=>{const r=parseWords(area.value);info.textContent='읽은 단어 '+r.words.length+'개'+(r.skipped.length?' · 단어나 뜻이 빠져 넣지 않는 줄 '+r.skipped.length+'개 (예: '+r.skipped.slice(0,3).join(' / ')+')':'')+'. 엑셀에서 두 열을 복사해 그대로 붙여 넣어도 됩니다.';};
    area.addEventListener('input',count);count();
    form.elements.file?.addEventListener('change',async e=>{
      const picked=[...e.target.files];if(!picked.length)return;
      working=true;const got=[];
      try{
        const jobs=(await Promise.all(picked.map(importJobs))).flat();
        for(const [i,job] of jobs.entries()){info.textContent='단어를 옮겨 적는 중입니다… '+(i+1)+' / '+jobs.length;got.push(...(await call('words/import',job)).words);}
        if(!got.length)throw new Error('파일에서 단어와 뜻을 찾지 못했습니다.');
      }catch(err){h.modalErr(err?.message||'파일을 읽지 못했습니다.');}
      working=false;e.target.value='';
      if(got.length)area.value=(area.value.trim()?area.value.trimEnd()+'\n':'')+got.map(x=>x.w+'\t'+x.m).join('\n');
      if(form.isConnected)count();
    });
  }
  // 긴 단어장은 네 쪽씩 나눠 읽는다.
  async function importJobs(file){
    if(file.type.startsWith('image/')){
      const image=await createImageBitmap(file),scale=Math.min(1,2200/Math.max(image.width,image.height)),canvas=document.createElement('canvas');
      canvas.width=image.width*scale;canvas.height=image.height*scale;canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
      return [{image:canvas.toDataURL('image/jpeg',.85).split(',')[1]}];
    }
    const source=await openPdf(new Uint8Array(await file.arrayBuffer())),{PDFDocument}=await pdfTools(),jobs=[],total=source.getPageCount();
    if(total>80)throw new Error('PDF가 '+total+'쪽입니다. 단어 목록이 있는 80쪽 이하로 나눠 올려 주세요.');
    for(let at=0;at<total;at+=4){
      const part=await PDFDocument.create();
      for(const p of await part.copyPages(source,Array.from({length:Math.min(4,total-at)},(_,i)=>at+i)))part.addPage(p);
      const pdf=toBase64(await part.save());if(pdf.length>8800000)throw new Error('PDF의 그림이 너무 큽니다. 용량을 줄이거나 필요한 쪽만 올려 주세요.');
      jobs.push({pdf});
    }
    return jobs;
  }
  async function loadWords(id){if(words?.id!==id)words=await call('words/list',{id});return words;}

  // ── 단어시험
  async function testForm(listId,studentId,given){
    if(!given&&!lists)try{const r=await call('words/lists',{});lists=r.lists;ready=r.ready;}catch(e){h.notify(e.message);return;}
    if(!given&&!lists.length){h.notify('먼저 단어장을 추가해 주세요.');listForm();return;}
    let pool=given||[],picked=[];
    h.openModal('단어시험 만들기',(given?'':field('단어장',select('list',lists.map(l=>[l.id,l.title+' · '+l.total+'단어']),listId||lists[0].id))+'<div class="ct-parts" data-parts hidden></div>')+
      field('시험 이름',input('title',given?'누적 오답 단어 시험':'','text','required maxlength="150" placeholder="예: 1주차 단어시험"'))+target(state(),studentId)+
      two(field('시작 번호',input('from',1,'number','required min="1"')),field('끝 번호',input('to',1,'number','required min="1"')))+two(field('출제할 단어 수 <small>최대 '+MAX_TEST+'</small>',input('count',1,'number','required min="1" max="'+MAX_TEST+'"')),field('제출 마감',input('due',today()+'T23:59','datetime-local','required')))+
      '<label class="ct-check"><input type="checkbox" name="mix" checked>순서 섞기</label><p class="ct-help ct-space" data-preview></p>',
      btn('닫기','close')+'<button type="submit" class="ct-btn ct-primary">시험 만들기</button>',{build(f){
        if(!picked.length)throw new Error('출제할 단어를 확인해 주세요.');
        return {type:'words.assign',...convertTarget(f),title:f.title,due:f.due,words:picked};
      },after:()=>{const made=find('assignments',ctx.lastResult?.id);if(made)testModal(made);}});
    const form=modal().querySelector('form'),el=form.elements;
    const shuffle=list=>{const out=[...list];for(let i=out.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[out[i],out[j]]=[out[j],out[i]];}return out;};
    function pick(){
      const range=pool.slice(Number(el.from.value)-1,Number(el.to.value)),n=Math.min(Number(el.count.value)||0,range.length,MAX_TEST);
      // 일부만 낼 때는 범위 전체에서 고르게 뽑고, 섞지 않으면 단어장 순서대로 놓는다.
      const chosen=n<range.length?new Set(shuffle(range).slice(0,n)):new Set(range);
      picked=range.filter(x=>chosen.has(x));if(el.mix.checked)picked=shuffle(picked);
      form.querySelector('[data-preview]').textContent=picked.length?picked.length+'단어 · '+picked.slice(0,6).map(x=>x.w).join(', ')+(picked.length>6?' …':''):'범위를 확인해 주세요.';
    }
    async function load(){
      let parts=[];
      if(!given)try{const list=await loadWords(el.list.value);pool=list.words;parts=list.parts||[];}catch(e){h.modalErr(e.message);return;}
      if(!form.isConnected)return;
      const box=form.querySelector('[data-parts]');
      if(box){box.hidden=!parts.length;box.innerHTML=parts.length?field('단원',select('part',[['','전체'],...parts.map(p=>[p.from+'-'+p.to,p.name+' · '+p.from+'–'+p.to+'번'])],'')):'';}
      el.from.value=1;el.to.value=pool.length;el.from.max=el.to.max=pool.length;el.count.value=Math.min(pool.length,given?MAX_TEST:50);pick();
    }
    form.addEventListener('change',e=>{if(e.target===el.list)load();
      else if(e.target===el.part){const [from,to]=(el.part.value||'1-'+pool.length).split('-').map(Number);el.from.value=from;el.to.value=to;el.count.value=Math.min(50,to-from+1);pick();}
      else if([el.from,el.to,el.count,el.mix].includes(e.target)){if(e.target!==el.count&&e.target!==el.mix)el.count.value=Math.min(Number(el.count.value),Math.max(1,Number(el.to.value)-Number(el.from.value)+1));pick();}});
    load();
  }
  const resultText=r=>r?.submittedAt?r.result.correct+' / '+r.result.total+(r.result.review?' · 확인할 답 '+r.result.review+'개':''):r?.started?'일부 쪽만 올림':'제출 전';
  function testModal(a){
    if(!a)return;
    const s=state(),sts=people(a),all=s.records.filter(r=>r.assignmentId===a.id&&r.submittedAt),kids=s.assignments.filter(x=>x.workbook?.parentId===a.id).sort((x,y)=>studentName(s,x.targetId).localeCompare(studentName(s,y.targetId),'ko'));
    const miss=a.workbook.words.map((x,i)=>({x,n:all.filter(r=>r.missed.includes(i+1)).length})).filter(m=>m.n).sort((x,y)=>y.n-x.n);
    const waiting=all.filter(r=>r.missed.length&&!kids.some(k=>k.targetId===r.studentId)).length;
    h.openModal('단어시험 결과','<div class="ct-wide"><div class="ct-modal-title"><h3>'+esc(a.title)+'</h3><p>'+esc(targetLabel(s,a)+' · '+a.workbook.words.length+'단어 · 제출 '+all.length+' / '+sts.length+'명')+'</p></div>'+
      '<div class="ct-wb-actions">'+btn('시험지 인쇄','test-print',{id:a.id},'ct-btn ct-primary','book')+btn('정답지 인쇄','test-key',{id:a.id},'ct-btn')+'</div><p class="ct-help">시험지 한 벌을 뽑아 반 인원만큼 복사하면 됩니다. 모서리의 검은 표시가 잘리지 않게 실제 크기로 인쇄해 주세요.</p>'+
      '<h4 class="ct-subhead">학생별 결과</h4>'+(sts.length?sts.map((st,i)=>{const r=recordOf(a,st.id);return '<div class="ct-person-record">'+avatar(st.name,i)+'<div><b>'+esc(st.name)+'</b><small>'+esc(resultText(r))+'</small></div>'+(r?.result?.review?pill('확인 필요','amber'):'')+btn(r?.submittedAt?'답안 보기':'대신 올리기','record',{id:a.id,student:st.id},'ct-btn ct-small')+(r?.missed?.length?'<p class="ct-marks"><b>틀린 단어</b> '+esc(r.missed.map(n=>a.workbook.words[n-1].w).join(', '))+'</p>':'')+'</div>';}).join(''):makeEmpty('배정된 학생이 없습니다.'))+
      (all.length?'<h4 class="ct-subhead">틀린 단어 재시험</h4>'+(kids.length?kids.map((k,i)=>'<div class="ct-person-record">'+avatar(studentName(s,k.targetId),i)+'<div><b>'+esc(studentName(s,k.targetId))+'</b><small>'+esc(k.workbook.words.length+'단어 · '+resultText(recordOf(k,k.targetId)))+'</small></div>'+btn(recordOf(k,k.targetId)?.submittedAt?'답안 보기':'대신 올리기','record',{id:k.id,student:k.targetId},'ct-btn ct-small')+'</div>').join(''):'<p class="ct-help">학생마다 자기가 틀린 단어만 모은 시험지를 만듭니다.</p>')+'<div class="ct-wb-actions">'+(waiting?btn('재시험 만들기 '+waiting+'명','test-retest',{id:a.id},'ct-btn'):'')+(kids.length?btn('재시험지 모두 인쇄','test-kids',{id:a.id},'ct-btn','book'):'')+'</div>':'')+
      (miss.length?'<h4 class="ct-subhead">많이 틀린 단어</h4><div class="ct-tally">'+miss.slice(0,12).map(m=>'<div><b lang="en">'+esc(m.x.w)+'</b><i><u style="width:'+Math.round(m.n/all.length*100)+'%"></u></i><small>'+esc(m.x.m.slice(0,24))+' · '+m.n+'명</small></div>').join('')+'</div>':'')+'</div>',
      btn('삭제','task-delete',{id:a.id},'ct-btn ct-danger')+btn('닫기','close'));
  }
  async function wordModal(a,sid){
    if(!find('students',sid))return;
    h.openModal('단어시험 답안','<div class="ct-wide"><div class="ct-modal-title"><h3>'+esc(studentName(state(),sid))+'</h3><p>'+esc(a.title)+'</p></div><div data-words class="wb tk wb-review"><p class="wb-empty">불러오는 중입니다…</p></div></div>',btn('학생 목록으로','assignment',{id:a.workbook.parentId||a.id}));
    const d=modal(),box=d.querySelector('[data-words]');
    try{
      const data=await call('task/open',{assignmentId:a.id,studentId:sid});if(!d.isConnected)return;
      const view=mountWords(box,data,{teacher:true,call,act:ctx.act,photo:ctx.workbookPhoto,notify:h.notify});h.onClose(view.destroy);
    }catch(e){h.modalErr(e?.message||'답안을 불러오지 못했습니다.');}
  }
  const sheetOf=(a,named)=>({assignmentId:a.id,title:a.title,words:a.workbook.words,studentName:named?studentName(state(),a.targetId):''});

  // ── 학생별 누적 기록
  function history(st){
    const s=state(),checks=s.records.filter(r=>r.studentId===st.id&&r.check).map(r=>({r,a:find('assignments',r.assignmentId)})).filter(x=>x.a).sort((x,y)=>y.r.submittedAt.localeCompare(x.r.submittedAt)),missed=missedBook(s,st.id),left=missed.filter(w=>!w.fixed);
    return '<section class="ct-panel">'+panelHead('틀린 문항',btn('개인 과제 내기','check-new',{student:st.id},'ct-btn ct-small','plus'))+(checks.length?checks.map(({r,a})=>'<div class="ct-detail-item" style="flex-wrap:wrap"><div><strong>'+esc(a.title)+'</strong><small>'+esc(h.submittedLabel(r.submittedAt)+' 제출')+'</small></div>'+btn('결과 보기','assignment',{id:a.id},'ct-btn ct-small')+'<p class="ct-marks" style="margin-left:0">'+marksHTML(a.workbook,r.check)+'</p></div>').join(''):makeEmpty('아직 제출한 과제가 없습니다.'))+'</section>'+
      '<section class="ct-panel">'+panelHead('틀린 단어 '+left.length+'개',left.length?btn('이 단어로 시험 만들기','test-missed',{student:st.id},'ct-btn ct-small','plus'):'')+(missed.length?'<div class="ct-chips">'+missed.slice(0,120).map(w=>'<span'+(w.fixed?' class="is-fixed" title="다시 맞힘"':'')+'><b lang="en">'+esc(w.w)+'</b><small>'+esc(w.m)+(w.times>1?' · '+w.times+'번':'')+'</small></span>').join('')+'</div>':makeEmpty('아직 틀린 단어가 없습니다.'))+'</section>';
  }
  function saveMarks(){
    const s=state(),kst=iso=>new Date(Date.parse(iso)+32400000).toISOString().slice(0,16).replace('T',' '),marks=[['학생','반','과제','문항','구분','제출 시각']],missed=[['학생','반','단어','뜻','틀린 횟수','마지막으로 틀린 시각','다시 맞힘']];
    for(const st of [...s.students].sort(byName)){
      for(const a of live('check')){const r=recordOf(a,st.id);if(r?.check)for(const [ids,label] of [[r.check.wrong,'틀림'],[r.check.hard,'맞혔지만 어려움']])for(const id of ids)marks.push([st.name,st.className,a.title,markName(a.workbook,id),label,kst(r.submittedAt)]);}
      for(const w of missedBook(s,st.id))missed.push([st.name,st.className,w.w,w.m,w.times,kst(w.last),w.fixed?'예':'']);
    }
    if(marks.length+missed.length===2){h.notify('아직 모인 기록이 없습니다.');return;}
    saveFile(new Blob([makeXlsx([{name:'틀린 문항',rows:marks,widths:[12,20,30,12,16,18]},{name:'틀린 단어',rows:missed,widths:[12,20,20,36,10,20,10]}])],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),'틀린 기록 '+today()+'.xlsx').catch(e=>h.notify(e.message));
  }

  /** 이 파일이 맡은 단추면 처리하고 true를 돌려준다. */
  function dispatch(d){
    const {action:act,id,student}=d,a=id&&find('assignments',id),stage=a?.workbook?.stage;
    if(act==='assignment'&&isTask(a)){if(stage==='check')checkModal(a,'all');else testModal(a);return true;}
    if(act==='record'&&isTask(a)){
      h.markSeen(state().records.filter(r=>r.fresh&&r.assignmentId===id&&r.studentId===student).map(r=>r.id));
      if(stage==='check')checkModal(a,'all');else wordModal(a,student);
      return true;
    }
    switch(act){
      case 'check-new':checkForm(student);return true;
      case 'check-edit':checkForm(null,a);return true;
      case 'check-slot':checkModal(a,d.slot);return true;
      case 'check-fill':case 'check-view':return true;
      case 'list-new':listForm();return true;
      case 'list-edit':loadWords(id).then(listForm,e=>h.notify(e.message));return true;
      case 'list-delete':h.openModal('단어장 삭제','<p class="ct-confirm-text">이 단어장을 지울까요? 이미 만든 시험과 결과는 그대로 남습니다.</p>',btn('돌아가기','close')+'<button type="submit" class="ct-btn ct-primary">단어장 삭제</button>',{async run(){await call('words/remove',{id});lists=null;words=null;}});return true;
      case 'test-new':testForm(d.list,student);return true;
      case 'test-missed':testForm('',student,missedBook(state(),student).filter(w=>!w.fixed).map(({w,m})=>({w,m})));return true;
      case 'test-print':printWordSheets([sheetOf(a,a.targetType==='student')],fileName(a.title+' 시험지'));return true;
      case 'test-key':printWordSheets([sheetOf(a)],fileName(a.title+' 정답지'),true);return true;
      case 'test-kids':printWordSheets(state().assignments.filter(x=>x.workbook?.parentId===id).sort((x,y)=>studentName(state(),x.targetId).localeCompare(studentName(state(),y.targetId),'ko')).map(x=>sheetOf(x,true)),fileName(a.title+' 재시험지'));return true;
      case 'test-retest':h.openModal('재시험 만들기',field('제출 마감',input('due',addDays(today(),7)+'T23:59','datetime-local','required')),btn('돌아가기','assignment',{id})+'<button type="submit" class="ct-btn ct-primary">재시험 만들기</button>',{build:f=>({type:'words.retest',assignmentId:id,due:f.due}),after:()=>testModal(find('assignments',id))});return true;
      case 'task-delete':{const n=state().records.filter(r=>r.assignmentId===id&&r.submittedAt).length;h.confirmAction('과제 삭제',a.title+'\n'+(n?'제출한 학생 '+n+'명의 기록도 함께 숨겨집니다.':'아직 제출한 학생이 없습니다.')+'\n30일 안에는 목록 아래의 ‘삭제한 과제’에서 되돌릴 수 있습니다.',{type:'workbook.delete',assignmentId:id});return true;}
      case 'marks-save':saveMarks();return true;
    }
    return false;
  }
  return {work,wordsPage,history,slotButtons,dispatch};
}
