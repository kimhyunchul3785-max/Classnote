// 앱 알림 규칙의 기준 구현. Android NativeReminders.java와 iPhone NativeReminders.swift가 이 결과와 같아야 한다.
import {occurrences,belongsToAssignment,kstDateTime} from '../../lib/domain.mjs';
const addDays=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const hourBefore=(date,start)=>new Date(Date.parse(date+'T'+start+':00Z')-3600000).toISOString().slice(0,16);
export function reminderPlan(state,studentId,now){
  const clock=kstDateTime(now).slice(0,16),today=clock.slice(0,10),last=addDays(today,7),student=state.students.find(s=>s.id===studentId);
  if(!student)return [];
  const rows=[
    ...occurrences(state,today,last,studentId).filter(o=>!o.cancelled).map(o=>({id:'lesson:'+o.lessonId+':'+o.originalDate,at:hourBefore(o.date,o.start),title:'1시간 뒤 수업이 있어요',text:o.start+' '+o.title+' · '+o.place,tab:'schedule'})),
    ...state.bookings.filter(b=>b.studentId===studentId&&b.status!=='cancelled').map(b=>({b,s:state.slots.find(s=>s.id===b.slotId)})).filter(x=>x.s).map(({b,s})=>({id:'clinic:'+b.id,at:hourBefore(s.date,s.start),title:'1시간 뒤 클리닉이 있어요',text:s.start+' '+s.place+(b.status==='confirmed'?'':' · 확정 대기'),tab:'clinic'})),
    ...state.assignments.filter(a=>belongsToAssignment(state,a,student)&&a.kind!=='exam'&&!state.records.some(r=>r.assignmentId===a.id&&r.studentId===studentId&&r.completed)).map(a=>({id:'task:'+a.id,at:(a.due.slice(11)>='20:00'?a.due.slice(0,10):addDays(a.due.slice(0,10),-1))+'T18:00',title:'과제 마감이 가까워요',text:a.title+' · '+Number(a.due.slice(5,7))+'월 '+Number(a.due.slice(8,10))+'일 '+a.due.slice(11,16)+'까지',tab:'tasks'})),
  ];
  const key=r=>r.at+r.id;
  return rows.filter(r=>r.at>clock&&r.at.slice(0,10)<=last).sort((a,b)=>key(a)<key(b)?-1:1).slice(0,50);
}
