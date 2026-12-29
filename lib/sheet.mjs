// 워크북 답안지: 문항마다 칸을 만들고, 사진에서 읽은 글자를 답안으로 바꾼다. 서버와 웹이 함께 쓰므로 정답은 두지 않는다.
// 여기서 받는 questions는 publicBook()이 내보낸 문항이다.

const letters=text=>String(text??'').normalize('NFKC').toLowerCase().replace(/[^a-z0-9가-힣ㄱ-ㅎ]/g,'');
const CIRCLED='①②③④⑤⑥⑦⑧⑨';
// 낱말 두세 개 중에서 고르는 문항은 워크북에 번호가 없으므로 답안지에도 낱말을 그대로 싣는다.
const wordChoice=q=>q.type==='choice'&&q.choices.length<=3&&q.choices.every(c=>c.length<=16);

/** 답안지의 칸. key는 '문항#칸번호'이고 marks가 있으면 동그라미를 치는 칸이다. */
export function cellsOf(q){
  if(q.type==='choice')return [{key:q.id+'#0',label:'',marks:wordChoice(q)?q.choices:q.choices.map((_,i)=>CIRCLED[i])}];
  if(q.type==='multi')return [{key:q.id+'#0',label:'모두 고르기',marks:q.marks,many:true}];
  return q.fields.flatMap((f,i)=>f.given?[]:[{key:q.id+'#'+i,label:f.label,...(f.options?{marks:f.options}:{}),...(f.written?{written:true}:{})}]);
}

// 높이는 mm. A4 한 쪽을 두 단으로 쓰고, 줄 높이를 조절해 쪽수를 가장 적게 만든다.
const COLUMN=[241,253],HEAD=6;
const cellHeight=(c,scale)=>c.marks?(c.label?10.5:7.5):(c.label?3.6:0)+(c.written?14.5:8)*scale;
function pack(questions,scale){
  const columns=[];let column=null,left=0,passage='';
  const open=()=>{column=[];columns.push(column);left=COLUMN[columns.length>2?1:0];};
  open();
  for(const q of questions){
    const no=q.id.split('-')[0],cells=cellsOf(q).map(c=>({...c,height:cellHeight(c,scale)}));
    const height=cells.reduce((n,c)=>n+c.height,1.6);
    if(height+(no===passage?0:HEAD)>left&&column.length){open();passage='';}
    if(no!==passage){column.push({head:no});left-=HEAD;passage=no;}
    column.push({id:q.id,cells,height});left-=height;
  }
  return Array.from({length:Math.ceil(columns.length/2)},(_,i)=>columns.slice(i*2,i*2+2));
}
export function sheetPages(questions){
  let best=null;
  for(let scale=1.3;scale>=.899;scale-=.02){const pages=pack(questions,scale);if(!best||pages.length<best.length)best=pages;}
  return best;
}

const plain=text=>text.replace(/\{[btu]:([^}]*)\}/g,'$1');
/** '첫 두 단어 ~ 마지막 두 단어'로 줄여 쓴 답을 지문에서 찾아 전체 표현으로 편다. 하나로 정해지지 않으면 null. */
export function expandSpan(text,passage){
  const parts=text.split(/\s*(?:[~∼〜～…⋯]|\.{2,}|-{2,}|—)+\s*/).filter(p=>letters(p));
  if(parts.length!==2||!passage)return null;
  const words=passage.sentences.map(plain).join(' ').split(/\s+/),norm=words.map(letters);
  const [head,tail]=parts.map(p=>p.split(/\s+/).map(letters).filter(Boolean));
  const at=(list,i)=>list.every((w,k)=>norm[i+k]===w);
  const found=new Map();
  for(let i=0;i<words.length;i++){
    if(!at(head,i))continue;
    for(let j=i+head.length;j<Math.min(words.length,i+40);j++)if(at(tail,j)){
      const span=words.slice(i,j+tail.length).join(' ').replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9)’']+$/g,'');
      found.set(letters(span),span);break;
    }
  }
  return found.size===1?[...found.values()][0]:null;
}

/** 사진에서 읽은 칸을 문항별 답으로 바꾼다. reads=[{cell,text,sure}] → {answers:{문항:[칸…]}, unsure:[문항…]} */
export function answersFromReads(questions,passages,reads){
  const answers={},unsure=new Set(),byNo=new Map(passages.map(p=>[p.no,p]));
  const seen=new Map(reads.map(r=>[String(r.cell),r]));
  for(const q of questions){
    const cells=cellsOf(q).filter(c=>seen.has(c.key));
    if(!cells.length)continue;
    const row=[];let doubt=false;
    for(const c of cells){
      const read=seen.get(c.key),index=Number(c.key.split('#')[1]);
      let text=String(read.text??'').replace(/\s+/g,' ').trim().slice(0,600);
      if(read.sure!==true)doubt=true;
      if(c.marks){
        const picked=[...new Set((text.match(/\d+/g)||[]).map(Number))].filter(n=>n>=1&&n<=c.marks.length).sort((a,b)=>a-b);
        if(c.many){picked.forEach((n,i)=>{row[i]=String(n);});if(!picked.length)doubt=true;}
        else if(picked.length===1)row[index]=String(picked[0]);
        else doubt=true;
        continue;
      }
      if(!c.written&&/[~∼〜～…⋯—]|\.{2,}|-{2,}/.test(text)){
        const whole=expandSpan(text,byNo.get(q.id.split('-')[0]));
        if(whole)text=whole;else doubt=true;
      }
      row[index]=text;
    }
    for(let i=0;i<row.length;i++)row[i]??='';
    if(row.some(Boolean))answers[q.id]=row;
    if(doubt)unsure.add(q.id);
  }
  return {answers,unsure:[...unsure]};
}
/** 사진에서 읽은 답과 제출한 답이 다른지. 띄어쓰기와 문장부호는 보지 않는다. */
export const sameAnswer=(a,b)=>{
  const list=v=>(v||[]).map(letters).join('|').replace(/\|+$/,'');
  return list(a)===list(b);
};

// ── 사진 정렬용 표시. 좌표는 mm, 인쇄 쪽은 210×296. web/workbook.css의 .as-* 치수와 같아야 한다(test/photo.test.mjs와 화면 검사가 비교한다).
export const PAGE={w:210,h:296};
export const CORNERS=[[7.5,7.5],[202.5,7.5],[202.5,288.5],[7.5,288.5]]; // 5mm 정사각형의 중심, 왼쪽 위부터 시계 방향
export const MIDS=[[105,7.5],[202.5,148],[105,288.5],[7.5,148]];        // 4mm 정사각형의 중심, 위부터 시계 방향. 휜 종이를 편다.
// 위쪽 가운데의 24칸 코드: 쪽 번호와 어느 답안지인지. 칸은 3mm.
export const CODE_Y=7.5;
export const codeX=i=>i<12?66.5+3*i:110.5+3*(i-12);
const bits=(value,n)=>Array.from({length:n},(_,i)=>value>>(n-1-i)&1);
const check=list=>list.reduce((n,b,i)=>(n+b*(i%15+1))%16,0);
/** book={id,stage,questions}. 문항 구성이 다르면 코드도 달라서 다른 주차나 다른 학생의 추가문항 답안지를 가려낸다. */
export function sheetCode(book,page){
  let hash=2166136261;
  for(const c of book.id+'/'+book.stage+'/'+book.questions.flatMap(cellsOf).map(x=>x.key).join())hash=Math.imul(hash^c.charCodeAt(0),16777619)>>>0;
  const body=[...bits(page&15,4),...bits((hash^hash>>>12)&4095,12)];
  return [1,0,...body,...bits(check(body),4),0,1];
}
export const validCode=code=>code[0]===1&&code[1]===0&&code[22]===0&&code[23]===1&&check(code.slice(2,18))===parseInt(code.slice(18,22).join(''),2);

/** 칸마다 인쇄된 자리: [{page,key,x,y,w,h}] */
export function cellBoxes(questions){
  return sheetPages(questions).flatMap((columns,i)=>columns.flatMap((rows,c)=>{
    let y=i?23:35;const out=[];
    for(const r of rows){
      if(r.head){y+=HEAD;continue;}
      let top=y;
      for(const cell of r.cells){out.push({page:i+1,key:cell.key,x:12+c*96+8,y:top,w:82,h:cell.height});top+=cell.height;}
      y+=r.height;
    }
    return out;
  }));
}
