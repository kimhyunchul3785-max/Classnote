// node android/qa/native-demo-parity.mjs /path/to/org-json.jar /path/to/android.jar
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {delimiter,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {createDemoState,DEMO_STUDENT_ID} from '../../lib/demo.mjs';
import {projectState,applyAction} from '../../lib/domain.mjs';
const [json,android]=process.argv.slice(2);
if(!json || !android) throw Error('Pass paths to org.json runtime and Android SDK platform jars.');
const temp=mkdtempSync(join(tmpdir(),'cha-demo-'));
const source=path=>fileURLToPath(new URL(path,import.meta.url));
const cp=[json,android].join(delimiter);
const commands=[
  {type:'record.submit',assignmentId:'demo-assignment-05',text:'직접 적은 근거 문장'},
  {type:'record.submit',assignmentId:'demo-assignment-04',text:'잘못된 방식'},
  {type:'booking.move',bookingId:'demo-booking-01',slotId:'demo-slot-03'},
  {type:'booking.create',slotId:'demo-slot-02'},
  {type:'booking.move',bookingId:'demo-booking-01',slotId:'demo-slot-04'},
  {type:'booking.cancel',bookingId:'demo-booking-01'},
  {type:'booking.cancel',bookingId:'demo-booking-05'}
];
function normalized(state) {
  for(const rows of [state.records,state.bookings]) for(const row of rows) if(!row.id.startsWith('demo-')) row.id='<new>';
  return state;
}
try {
  execFileSync('java',['-m','jdk.compiler/com.sun.tools.javac.Main','-cp',cp,'-d',temp,...['NativeData','NativeDemo'].map(name=>source('../app/src/main/java/kr/chaenglish/student/'+name+'.java')),source('NativeDemoCheck.java')]);
  const actor={role:'student',studentId:DEMO_STUDENT_ID};
  for(const date of ['2026-01-01','2026-02-28','2028-02-29','2026-12-15','2026-12-31']){
    const param=join(temp,'input.json'),at=date+'T12:00:00+09:00';
    writeFileSync(param,JSON.stringify({date,commands}));
    const java=JSON.parse(execFileSync('java',['-cp',[temp,json,android].join(delimiter),'kr.chaenglish.student.NativeDemoCheck',source('../app/src/main/assets/native_demo.json'),param],{encoding:'utf8'}));
    const state=createDemoState(new Date(at));
    assert.deepEqual(java.initial,projectState(state,actor));
    for(const [i,id] of ['demo-student-02','demo-student-03'].entries()) {
      state.bookings.push({id:'qa-fill-'+i,studentId:id,slotId:'demo-slot-03',status:'confirmed'});
    }
    const success=commands.map(cmd=>{
      try {applyAction(state,actor,cmd,new Date(at));return true;} catch {return false;}
    });
    assert.deepEqual(java.success,success);
    assert.deepEqual(normalized(java.final),normalized(projectState(state,actor)));
  }
  console.log('Native offline demo and shared API agree on five first-open dates, 35 submissions and booking actions, and all seat counts.');
} finally {rmSync(temp,{recursive:true,force:true});}
