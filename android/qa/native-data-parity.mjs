// Host check: node android/qa/native-data-parity.mjs /absolute/path/to/org-json.jar
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {delimiter,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {createDemoState,DEMO_STUDENT_ID} from '../../lib/demo.mjs';
import {emptyState,projectState,occurrences,nextLesson,report,monthly,kstDateTime} from '../../lib/domain.mjs';

import {reminderPlan} from './reminder-plan.mjs';

const jar=process.argv[2];
if (!jar) throw Error('Pass an org.json runtime jar on the command line.');
const temp=mkdtempSync(join(tmpdir(),'cha-parity-'));
const here=path=>fileURLToPath(new URL(path,import.meta.url));
function check(state,studentId,now,month,from,to) {
  const input=join(temp,'case.json');
  writeFileSync(input,JSON.stringify({state,studentId,now,month,from,to}));
  const java=JSON.parse(execFileSync('java',['-cp',temp+delimiter+jar,'kr.chaenglish.student.NativeDataCheck',input],{encoding:'utf8'}));
  const expected=report(state,studentId,month,now);
  expected.missing=expected.items.filter(i=>!i.completed && i.duePassed && i.assignment.kind!=='exam');
  const booked=new Set(state.bookings.filter(b=>b.studentId===studentId && b.status!=='cancelled').map(b=>b.slotId));
  const clock=kstDateTime(now);
  const slots=state.slots.filter(s=>s.remaining>0 && !booked.has(s.id) && s.date+'T'+s.start>clock)
    .sort((a,b)=>a.date.localeCompare(b.date)||a.start.localeCompare(b.start));
  assert.deepEqual(java,{events:occurrences(state,from,to,studentId),next:nextLesson(state,studentId,now),report:expected,monthly:monthly(state,studentId,month,now),slots,kst:clock,reminders:reminderPlan(state,studentId,now)});
}
try {
  execFileSync('java',['-m','jdk.compiler/com.sun.tools.javac.Main','-cp',jar,'-d',temp,here('../app/src/main/java/kr/chaenglish/student/NativeData.java'),here('../app/src/main/java/kr/chaenglish/student/NativeReminders.java'),here('./NativeDataCheck.java')]);
  const reference='2026-12-02T02:00:00Z';
  const demo=createDemoState(new Date(reference));
  demo.lessons[2].until='';
  demo.lessons[2].overrides={
    '2026-12-09':{date:'2026-12-10',start:'17:10',end:'18:20',place:'변경된 교실',cancelled:false},
    '2026-12-16':{date:'2026-12-16',cancelled:true},
    '2027-01-06':{date:'2026-12-01',start:'09:00',end:'10:00',cancelled:false},
  };
  const transfer=demo.assignments.find(a=>a.targetId!==demo.students[0].className);
  transfer.studentIds=[DEMO_STUDENT_ID];
  for (const student of demo.students) {
    const projected=projectState(demo,{role:'student',studentId:student.id});
    check(projected,student.id,reference,'2026-12','2026-12-01','2026-12-31');
    check(projected,student.id,'2026-12-01T15:00:00.123Z','2026-11','2026-11-01','2027-01-12');
  }
  const own=projectState(demo,{role:'student',studentId:DEMO_STUDENT_ID});
  for (const date of ['2026-12-10T17:10','2026-12-16T18:59','2026-12-20','2032-02-29T07:00:00-08:00']) {
    check(own,DEMO_STUDENT_ID,date,'2032-02','2026-12-07','2026-12-30');
  }
  check(emptyState(),'absent','2026-12-02T00:00:00+09:00','2026-12','2026-12-01','2026-12-31');
  console.log('Native and JS reports, monthly extras, next classes, recurring exceptions and open clinic slots agree across 29 student cases.');
} finally {
  rmSync(temp,{recursive:true,force:true});
}
