// 체험 화면 전용 짧은 워크북. 공개 파일이므로 실제 교재의 지문과 정답은 넣지 않는다.
import {applyAction} from './domain.mjs';

const field=(label,...accept)=>({label,accept});
const desk={
  heading:'다음 글의 주제로 가장 적절한 것은?',main:'② value of short breaks during long study sessions',notes:'* fade: 서서히 약해지다',
  sentences:['Many students believe that studying without a pause is the fastest way to learn.','However, attention fades after a while, and tired readers miss important details.','Taking short breaks solves this problem by giving the mind time to recover.','A five-minute walk, for example, helps students return to their books with fresh eyes.'],
};
const garden={
  heading:'다음 글의 주제로 가장 적절한 것은?',notes:'* soil: 흙',unnumbered:true,
  sentences:['City gardens do more than decorate empty corners.','Neighbors who rarely spoke begin to share tools and advice.','Over time, the garden turns strangers into a community.'],
};
const choices=['costs of building city parks','how city gardens connect people','ways to grow vegetables quickly','reasons plants die in cities','history of garden design'];
export const sampleBook={
  id:'sample',title:'워크북 체험',concepts:{L11:'같은 방향',L12:'반대 방향',J13:'진술의 연결'},
  main:{passages:{'01':desk,'02':garden},questions:[
    {id:'01-1',type:'fields',concepts:['J13'],prompt:'2번 문장과 3번 문장을 읽고, 문제 상황(P)과 해결책(S)을 본문 표현 그대로 쓰시오.',fields:[field('문제 상황 (P)','attention fades [...after a while]'),field('해결책 (S)','taking short breaks')],explain:'solves this problem이 보이면 앞은 문제, 주어는 해결책이다.'},
    {id:'01-2',type:'fields',concepts:['L11'],prompt:'3번 문장의 “recover”와 같은 방향(=)의 표현을 4번 문장에서 1개 찾아 쓰시오.',fields:[field('','[return to their books] [with] fresh eyes')],explain:'회복한 상태 = 새로운 눈으로 책에 돌아온 상태.'},
    {id:'01-3',type:'choice',concepts:['L12'],prompt:'2번 문장의 “fades”와 반대 방향의 낱말은?',choices:['weakens','grows','ends'],answer:2,explain:'집중이 약해진다 ↔ 집중이 커진다.'},
    {id:'02',type:'choice',concepts:[],prompt:garden.heading,choices,answer:2,explain:'이 지문의 추가문항에서 근거를 한 단계씩 다시 찾아 보세요.'},
  ]},
  extra:{passages:{'02':{...garden,unnumbered:false,main:'② how city gardens connect people',sentences:[garden.sentences[0],garden.sentences[1],'Over time, the garden turns {b:strangers into a community}.']}},questions:[
    {id:'02-1',type:'fields',concepts:['L11'],prompt:'박스 친 표현과 같은 방향(=)의 표현을 2번 문장에서 1개 찾아 쓰시오.',fields:[field('','[begin to] share tools and advice')],explain:'도구와 조언을 나누기 시작한다 = 공동체가 된다.'},
    {id:'02-2',type:'fields',concepts:['L12'],prompt:'“community”와 반대 방향의 낱말을 3번 문장에서 1개 찾아 쓰시오.',fields:[field('','strangers')],explain:'낯선 사람들 ↔ 공동체.'},
    {id:'02-3',type:'fields',concepts:['J13'],prompt:'정원이 가져온 변화를 우리말로 쓰시오.',fields:[{label:'',model:'낯선 이웃들이 공동체가 된다.',ko:[['이웃','사람','낯선'],['공동체','친해','연결']]}],explain:'정원 → 도구와 조언을 나눔 → 공동체로 이어진다.'},
  ]},
};
export const demoLibrary={sample:sampleBook};
export const DEMO_WORKBOOKS=[{id:'sample',title:'워크북 체험',total:sampleBook.main.questions.length}];

/** 체험 반에 워크북 하나를 배정하고, 한 학생이 먼저 제출한 상태로 둔다. */
export function addDemoWorkbook(state,now=Date.now()){
  const clock=new Date(new Date(now).getTime()+2*86400000+9*3600000).toISOString().slice(0,10);
  const teacher={role:'teacher'},className=state.students[0].className;
  const {id}=applyAction(state,teacher,{type:'workbook.assign',workbookId:'sample',title:'워크북 체험',targetType:'class',targetId:className,due:clock+'T23:59',description:'답을 제출하면 바로 채점되고, 틀린 문항에 맞는 추가문항이 배부돼요.'},now,demoLibrary);
  applyAction(state,{role:'student',studentId:state.students[1].id},{type:'workbook.submit',assignmentId:id,answers:{'01-1':['attention fades','taking short breaks'],'01-2':['fresh eye'],'01-3':['2'],'02':['3']}},now,demoLibrary);
  return state;
}
