// 체험용 과제와 단어시험. 서버에 보내지 않고 브라우저 안에서만 움직인다. 지문·단어는 직접 만든 예시다.
import {applyAction} from './domain.mjs';
import {demoLibrary} from './demo-workbook.mjs';
import {applyWordScan,openExtras,openTask} from './tasks.mjs';
import {gradeWord,wordBoxes} from './words.mjs';

const WORDS=[['abandon','버리다, 포기하다'],['abundant','풍부한'],['accurate','정확한'],['adapt','적응하다, 조정하다'],['benefit','이익, 혜택'],['collapse','무너지다, 붕괴하다'],['constant','끊임없는, 일정한'],['decline','감소하다, 거절하다'],['emerge','나타나다, 드러나다'],['fragile','깨지기 쉬운, 취약한'],['generate','만들어 내다, 발생시키다'],['hesitate','망설이다, 주저하다']].map(([w,m])=>({w,m}));
// 체험에서 사진을 읽은 것처럼 보여 줄 답. 빠진 번호는 맞게 쓴 것으로 본다.
const WROTE={3:'적당한',6:'접히다',10:'깨지기 쉬운',12:''};
const teacher={role:'teacher'},day=(now,n)=>new Date(new Date(now).getTime()+9*3600000+n*86400000).toISOString().slice(0,10);
export const DEMO_BOOKS=[{id:'sample',title:'독해 1주차 워크북',total:3,groups:[3]}];
let lists=[{id:'demo-list',title:'1주차 단어장',words:WORDS}];

const reads=assignment=>Object.fromEntries(assignment.workbook.words.map((x,i)=>[i+1,{text:WROTE[i+1]??x.m.split(',')[0],sure:i!==6}]).filter(([,r])=>r.text));
function scan(state,actor,assignmentId,studentId,now){
  const a=state.assignments.find(x=>x.id===assignmentId),page=(state.records.find(r=>r.assignmentId===assignmentId&&r.studentId===studentId)?.words?.pages.length||0)+1,got=reads(a);
  const keys=wordBoxes(a.workbook.words.length).filter(b=>b.page===page).map(b=>b.n);
  applyWordScan(state,actor,{assignmentId,studentId,page,keys,reads:got,verdicts:Object.fromEntries(keys.filter(n=>got[n]&&gradeWord(a.workbook.words[n-1],got[n].text)===null).map(n=>[n,'wrong']))},now);
  return page;
}
/** 체험 학생에게는 아직 내지 않은 과제와 단어시험을, 다른 두 학생에게는 낸 기록을 준다. */
export function addDemoTasks(state,now=Date.now()){
  const className=state.students[0].className,mates=state.students.filter(s=>s.className===className).slice(1,3);
  state.assignments=[];state.records=[];for(const b of state.bookings)delete b.followupAssignmentId;
  const check=applyAction(state,teacher,{type:'check.save',title:'독해 1주차 워크북',targetType:'class',targetId:className,due:day(now,2)+'T23:59',description:'교재를 풀고 채점한 뒤 표시해 주세요.',groups:[3],extra:{source:'sample'}},now,demoLibrary);
  const test=applyAction(state,teacher,{type:'words.assign',title:'1주차 단어시험',targetType:'class',targetId:className,due:day(now,0)+'T23:59',words:WORDS},now);
  for(const [i,s] of mates.entries())applyAction(state,{role:'student',studentId:s.id},{type:'check.submit',assignmentId:check.id,wrong:i?['1-2']:['1-1','1-3'],hard:i?['1-1']:[]},now);
  if(mates[0])scan(state,{role:'student',studentId:mates[0].id},test.id,mates[0].id,now);
  return state;
}
/** 체험에서 서버 주소를 대신한다. → {data, changed} */
export async function demoCall(state,actor,path,body,photos,now=Date.now()){
  const wait=ms=>new Promise(done=>setTimeout(done,ms));
  switch(path){
    case 'task/open':return {data:{photo:true,...openTask(state,actor,body)}};
    case 'check/extras':return {data:{sheets:openExtras(state,actor,body,demoLibrary)}};
    case 'words/lists':return {data:{ready:true,lists:lists.map(l=>({id:l.id,title:l.title,total:l.words.length}))}};
    case 'words/list':return {data:lists.find(l=>l.id===body.id)};
    case 'words/save':{const row={id:body.id||crypto.randomUUID(),title:body.title,words:body.words};lists=[row,...lists.filter(l=>l.id!==row.id)];return {data:row};}
    case 'words/remove':lists=lists.filter(l=>l.id!==body.id);return {data:{ok:true}};
    case 'words/scan':{
      await wait(1500);
      const studentId=actor.role==='student'?actor.studentId:body.studentId,page=scan(state,actor,body.assignmentId,studentId,now);
      photos?.set(body.assignmentId+'/'+studentId,'data:image/jpeg;base64,'+body.photo);
      return {changed:true,data:{page,task:openTask(state,actor,{assignmentId:body.assignmentId,studentId})}};
    }
    case 'files/put':{const id=body.id||crypto.randomUUID().replaceAll('-','');files.set(id+'/'+body.part,body.data);return {data:{id}};}
    case 'files/get':return {data:{data:files.get(body.id+'/'+body.part),parts:[...files.keys()].filter(k=>k.startsWith(body.id+'/')).length}};
  }
  throw new Error('체험에서는 쓸 수 없는 기능입니다. 실제 수업 관리에서 이용해 주세요.');
}
const files=new Map();
