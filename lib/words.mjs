// 단어시험: 단어 목록 읽기, 시험지 칸 배치, 우리말 뜻 채점. 서버와 웹이 함께 쓴다.

export const MAX_TEST=100,MAX_LIST=2000;
const HANGUL=/[가-힣]/,LATIN=/[A-Za-z]/;
const tidy=text=>String(text??'').replace(/\s+/g,' ').trim();
// 낱말 뒤에 붙은 품사와 발음 기호는 뺀다.
const wordOnly=text=>tidy(text).replace(/\[[^\]]*\]|\/[^/]*\//g,' ').replace(/^[\s\d.)(\-–—□☐✓*·•]+/,'').replace(/[\s:=\-–—|,(~]+$/,'').replace(/\s+(?:n|v|vt|vi|a|ad|adj|adv|prep|conj|phr)\.?$/i,'').replace(/[\s:=\-–—|,]+$/,'').trim();

/** 붙여 넣은 글을 단어와 뜻으로 나눈다. 엑셀 표(탭), 'word 뜻', 단어와 뜻이 두 줄에 나뉜 글을 모두 받는다. → {words:[{w,m}], skipped:[줄]} */
export function parseWords(text){
  const words=[],skipped=[];let waiting='';
  const drop=()=>{if(waiting)skipped.push(waiting);waiting='';};
  for(const raw of String(text??'').split(/\r?\n/)){
    if(!raw.trim())continue;
    const cells=raw.split('\t').map(tidy).filter(c=>c&&!/^\d+[.)]?$/.test(c));
    let w='',m='';
    if(cells.length>1){
      w=wordOnly(cells.find(c=>LATIN.test(c)&&!HANGUL.test(c))||'');
      m=cells.find(c=>HANGUL.test(c))||'';
    }else{
      const line=cells[0]||'',at=line.search(HANGUL);
      if(at<0){if(LATIN.test(line)){drop();waiting=line;}continue;}
      // 뜻 앞의 '~', '(', 품사 표시는 뜻에 속한다.
      const start=at-(/(?:[~(（[\s.…]|\b(?:n|v|vt|vi|a|ad|adj|adv)\.)*$/.exec(line.slice(0,at))?.[0].length||0);
      w=wordOnly(line.slice(0,start));m=tidy(line.slice(start)).replace(/^[\s:=\-–—|,.]+/,'');
      if(!LATIN.test(w)&&waiting){w=wordOnly(waiting);m=line;waiting='';}
    }
    drop();
    if(LATIN.test(w)&&HANGUL.test(m)&&w.length<=80)words.push({w,m:m.slice(0,200)});
    else skipped.push(tidy(raw));
  }
  drop();
  return {words,skipped};
}

// ── 채점. 정답 목록에 그대로 있으면 바로 맞음, 아니면 서버가 뜻이 같은지 한 번 더 확인한다.
const PARTICLE=/~\s*(?:에게서|에게|에서|으로부터|로부터|으로|부터|까지|을|를|에|로|의|와|과|이|가|은|는|한)?\s*/g;
const plain=text=>String(text).normalize('NFKC').toLowerCase()
  .replace(/[①-⑳]|\b(?:n|v|vt|vi|a|ad|adj|adv)\./g,' ').replace(/^\s*(?:명|동|형|부|전|접)\s*[.)]\s*/,'')
  .replace(PARTICLE,' ').replace(/[^a-z0-9가-힣]/g,'');
const pieces=text=>String(text??'').replace(/[①-⑳]/g,',').split(/[,;/·|、\n]+/).map(s=>s.trim()).filter(Boolean);
// 괄호 안의 말은 써도 안 써도 맞다.
const answers=text=>pieces(String(text).replace(/\(([^)]*)\)/g,(_,x)=>'('+x.replace(/[,;/·]/g,' ')+')'));
const forms=text=>answers(text).flatMap(p=>[plain(p.replace(/\([^)]*\)/g,' ')),plain(p)]).filter(Boolean);
export const sameKey=text=>pieces(text).map(plain).filter(Boolean).sort().join('|');
/** word={w,m,also?,not?}. → true 맞음, false 틀림, null 뜻을 더 따져 봐야 함 */
export function gradeWord(word,text){
  const key=sameKey(text);
  if(!key)return false;
  if(word.not?.includes(key))return false;
  if(word.also?.includes(key))return true;
  const ok=new Set(forms(word.m)),list=answers(text).flatMap(p=>plain(p)?[[plain(p),plain(p.replace(/\([^)]*\)/g,' '))]]:[]);
  return list.every(v=>v.some(x=>ok.has(x)))?true:null;
}

// ── 시험지. 한 쪽에 두 단, 단마다 25단어까지. 좌표는 mm이며 정렬 표시는 답안지(lib/sheet.mjs)와 같다.
export const PER_PAGE=50;
export const wordPages=total=>Math.ceil(total/PER_PAGE);
/** 단어마다 인쇄할 자리: [{page,key:'1',n,left,x,y,w,h}]. left는 번호가 시작하는 곳, x·w는 뜻을 쓰는 칸. */
export function wordBoxes(total){
  const pages=wordPages(total);
  return Array.from({length:total},(_,i)=>{
    const page=Math.floor(i/PER_PAGE),here=page<pages-1?PER_PAGE:total-page*PER_PAGE,rows=Math.max(Math.ceil(here/2),15),at=i%PER_PAGE;
    const column=Math.floor(at/rows),h=Math.min(12,242/rows),left=12+column*96;
    return {page:page+1,key:String(i+1),n:i+1,left,x:left+43,y:38+(at%rows)*h,w:46,h};
  });
}
/** 사진에서 시험지를 찾을 때 쓰는 이름표. 시험마다 코드가 달라 다른 시험지를 올리면 알아챈다. */
export const wordBook=assignmentId=>({id:assignmentId,stage:'words',questions:[]});
