// 로컬 개발 서버에 학생을 등록하고 가입 초대를 만든다. 출력: "번호 코드 토큰"
// node android/qa/invite-fixture.mjs http://localhost:5173 접속키 (서버는 TEACHER_KEY_HASH를 그 키의 해시로 켠다)
const [base,key]=process.argv.slice(2);
if(!/^http:\/\/localhost(:\d+)?$/.test(base))throw new Error('로컬 서버에서만 사용합니다.');
let cookie='';
async function post(path,body){
  const r=await fetch(base+'/api/'+path,{method:'POST',headers:{'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify(body)});
  const data=await r.json();if(!r.ok)throw new Error(path+': '+data.error);
  for(const c of r.headers.getSetCookie())cookie=c.split(';')[0];
  return data;
}
const phone='01000007001';
await post('auth/teacher',{key});
const {result}=await post('action',{type:'student.save',name:'김초대',phone,className:'시험반',grade:'고3',school:'시험고',parentPhone:''});
const [v]=(await post('auth/invites',{studentId:result.id})).invites;
console.log(phone,v.code,v.token);
