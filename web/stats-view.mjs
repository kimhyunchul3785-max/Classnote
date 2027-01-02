// 선생님용 워크북 결과 통계 화면: 취약 개념, 많이 틀린 문항, 엑셀 저장. 세는 규칙은 lib/workbook-stats.mjs에 있다.
import {answerText} from '/workbook.mjs';
import {worstFirst,statsSheets} from '/workbook-stats.mjs';
import {makeXlsx} from '/xlsx.mjs';
import {questionName} from '/workbook-view.mjs';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const FEW=5;
/** 앱 안 화면(WebView)은 파일을 저장하지 못한다. */
export const canSaveFile=()=>!window.cnApp;

export function saveWorkbookSheet(data){
  const url=URL.createObjectURL(new Blob([makeXlsx(statsSheets(data,questionName))],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
  const link=document.createElement('a');
  link.href=url;link.download=(data.title+(data.scope==='all'?' 전체':' '+data.target)+' 결과').replace(/[\\/:*?"<>|]/g,' ')+'.xlsx';
  document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}

/** deps = {open(scope), openStudent(assignmentId, studentId), notify} */
export function mountWorkbookStats(el,deps){
  let data=null,stage='main',scope='this',every=false,error='',busy=false;
  const opened=new Set();
  el.className='wb wb-review wb-stats';
  async function load(){
    if(busy)return;busy=true;error='';
    try{data=await deps.open(scope);scope=data.scope;}catch(e){error=e?.message||'결과를 불러오지 못했습니다.';if(data)scope=data.scope;}
    busy=false;draw();
  }
  const bar=rate=>'<i class="wb-rate" aria-hidden="true"><i style="width:'+rate+'%"></i></i>';
  const fold=(key,head,body)=>'<details class="wb-stat" data-key="'+esc(key)+'"'+(opened.has(key)?' open':'')+'><summary>'+head+'</summary><div>'+body+'</div></details>';
  const person=id=>data.students.find(s=>s.id===id);
  const personBtn=(s,text)=>'<button type="button" class="wb-pill" data-wb="person" data-id="'+esc(s.id)+'">'+esc(text)+'</button>';
  function conceptRow(c){
    const weak=c.students.filter(s=>s.wrong).sort((a,b)=>b.wrong/b.tried-a.wrong/a.tried||b.wrong-a.wrong);
    return fold(stage+c.name,'<b>'+esc(c.name)+'</b><span>'+c.tried+'답 중 '+c.wrong+'개 틀림</span>'+bar(c.rate)+'<strong>'+Math.round(c.rate)+'%</strong>',
      '<p class="wb-from">이 개념의 문항: '+esc(c.questions.map(questionName).join(', '))+'</p><div class="wb-pills">'+weak.map(s=>personBtn(person(s.id),person(s.id).name+' '+s.wrong+'/'+s.tried)).join('')+'</div>');
  }
  function questionRow(s,q){
    const wrote=id=>{const p=person(id);return answerText(q,(stage==='main'?p:p.extra).answers[q.id]);};
    return fold(stage+q.id,'<b>'+questionName(q.id)+'</b><span>'+esc(q.concepts.join(', '))+' · '+(s.tried?s.tried+'명 중 '+s.wrong+'명 틀림'+(s.blank?' (빈칸 '+s.blank+')':''):'푼 학생 없음')+'</span>'+bar(s.rate??0)+'<strong>'+(s.rate==null?'—':Math.round(s.rate)+'%')+'</strong>',
      '<p class="wb-prompt">'+esc(q.prompt)+'</p><dl><div><dt>정답</dt><dd>'+esc(q.solution.join(' / '))+(q.draft?' <span class="wb-tag line">정답 초안</span>':'')+'</dd></div></dl>'+
      (s.students.length?'<ul class="wb-wrote">'+s.students.map(id=>'<li>'+personBtn(person(id),person(id).name)+'<span>'+esc(wrote(id)||'답을 쓰지 않음')+'</span></li>').join('')+'</ul>':''));
  }
  function draw(){
    if(!data){el.innerHTML='<p class="wb-empty">'+esc(error||'결과를 불러오는 중입니다…')+'</p>';return;}
    const part=data[stage],byId=new Map(part.questions.map(q=>[q.id,q])),concepts=worstFirst(part.byConcept),wrong=worstFirst(part.byQuestion);
    const rows=every?part.byQuestion.filter(s=>stage==='main'||s.tried):wrong.slice(0,10),solved=data.students.filter(s=>s.extra.answered).length;
    const waiting=data.students.filter(s=>s.status!=='submitted'),review=data.students.reduce((n,s)=>n+(s.review||0),0);
    const pills=(name,list,now)=>'<div class="wb-pills" role="group" aria-label="'+name+'">'+list.map(([k,l])=>'<button type="button" class="wb-pill" data-wb="'+(name==='범위'?'scope':'stage')+'" data-value="'+k+'" aria-pressed="'+(now===k)+'">'+l+'</button>').join('')+'</div>';
    el.innerHTML=(error?'<p class="wb-error" role="alert">'+esc(error)+'</p>':'')+
      (data.assignments>1?pills('범위',[['this',esc(data.target)+' 배정만'],['all','같은 워크북 전체 ('+data.assignments+'건)']],scope):'')+
      '<div class="wb-summary"><strong>'+(data.average??'—')+'<small> / '+data.total+'문항 평균 정답</small></strong><p>'+data.assigned+'명 중 '+data.submitted+'명 제출</p></div>'+
      (waiting.length?'<p class="wb-from">아직 제출하지 않은 학생: '+esc(waiting.map(s=>s.name).join(', '))+'</p>':'')+
      (review?'<p class="wb-from">선생님이 확인할 답이 '+review+'개 남아 있어, 정정하면 이 통계도 바뀝니다.</p>':'')+
      (!data.submitted?'<p class="wb-empty">학생이 제출하면 많이 틀린 문항과 취약 개념이 여기에 나옵니다.</p>':
        pills('구분',[['main','워크북'],['extra','추가문항 ('+solved+'명 제출)']],stage)+
        (stage==='extra'&&!solved?'<p class="wb-empty">추가문항을 제출한 학생이 아직 없습니다.</p>':
        '<h3 class="wb-h">취약 개념 <small>오답률</small></h3>'+(concepts.length?concepts.slice(0,every?99:FEW).map(conceptRow).join(''):'<p class="wb-empty">틀린 개념이 없습니다.</p>')+
        '<h3 class="wb-h">'+(every?'전체 문항':'많이 틀린 문항')+' <small>오답률</small></h3>'+(rows.length?rows.map(s=>questionRow(s,byId.get(s.id))).join(''):'<p class="wb-empty">틀린 문항이 없습니다.</p>')+
        '<nav class="wb-foot"><button type="button" class="wb-btn" data-wb="every">'+(every?'많이 틀린 것만 보기':'전체 문항 차례대로 보기')+'</button></nav>'));
  }
  el.addEventListener('toggle',e=>{const key=e.target.dataset?.key;if(key)opened[e.target.open?'add':'delete'](key);},true);
  el.addEventListener('click',e=>{
    const b=e.target.closest('[data-wb]');if(!b||busy)return;
    const act=b.dataset.wb;
    if(act==='stage'){stage=b.dataset.value;every=false;draw();}
    if(act==='scope'&&b.dataset.value!==scope){scope=b.dataset.value;load();}
    if(act==='every'){every=!every;draw();}
    if(act==='person'){const s=person(b.dataset.id);deps.openStudent(s.assignmentId,s.id,stage);}
  });
  draw();load();
  return {
    save(){
      if(!data)return;
      if(!canSaveFile()){deps.notify('엑셀 파일은 PC 웹에서 저장할 수 있습니다.');return;}
      saveWorkbookSheet(data);deps.notify('엑셀 파일을 저장했습니다.');
    },
  };
}
