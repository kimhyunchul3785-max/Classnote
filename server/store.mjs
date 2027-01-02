import { emptyState, projectState, applyAction, openWorkbook } from '../lib/domain.mjs';
import { openExtras, openTask } from '../lib/tasks.mjs';
import { workbookStats } from '../lib/workbook-stats.mjs';
import { library } from './workbooks/index.mjs';

export async function snapshot(db) {
  // One SQL statement reads the revision and every entity at the same SQLite snapshot.
  const {results} = await db.prepare("SELECT kind, payload FROM class_entries UNION ALL SELECT '_version', CAST(rev AS TEXT) FROM class_clock").all();
  const state = emptyState();
  let version = 0;
  for (const row of results) {
    if (row.kind === '_version') version = Number(row.payload);
    else state[row.kind].push(JSON.parse(row.payload));
  }
  return {state,version};
}
export async function view(db, actor) {
  const {state,version} = await snapshot(db);
  return {actor,version,state:projectState(state,actor)};
}
// 운영 사이트에는 Claude 키가 '차현종t 관리어플 클로드 api'라는 이름으로 등록되어 있다(2027-01-02). 띄어쓰기와 대소문자는 가리지 않는다.
const plain = name => name.normalize('NFC').toLowerCase().replace(/[\s_-]/g,'');
/** 답안지 사진을 읽는 Claude API 키. 없으면 빈 값. */
export function photoKey(env) {
  return env.ANTHROPIC_API_KEY || env[Object.keys(env).find(name => plain(name) === '차현종t관리어플클로드api')] || '';
}
export async function workbook(db, actor, body, env = {}) {
  const {state,version} = await snapshot(db);
  // photo: 답안지 사진을 읽을 수 있게 설정된 서버인지 알려 준다.
  return {version,photo:Boolean(photoKey(env)),...openWorkbook(state,actor,body,library)};
}
/** 과제 제출 화면과 단어시험 결과. */
export async function task(db, actor, body, env = {}) {
  const {state,version} = await snapshot(db);
  return {version,photo:Boolean(photoKey(env)),...openTask(state,actor,body)};
}
/** 선생님용: 미리 넣어 둔 추가문항을 학생별로 고른 인쇄 내용. */
export async function extras(db, actor, body) {
  return {sheets:openExtras((await snapshot(db)).state,actor,body,library)};
}
/** 선생님용 워크북 결과 통계. */
export async function statistics(db, actor, body) {
  return workbookStats((await snapshot(db)).state,actor,body,library);
}
const invalid = (message,status) => Object.assign(new Error(message),{status});

export async function mutate(db, actor, action, auth, apply = applyAction) {
  for (let attempt=0;attempt<7;attempt++) {
    const {state,version} = await snapshot(db);
    const oldPhone = action.type === 'student.save' && state.students.find(s=>s.id===action.id)?.phone;
    const before = new Map();
    for (const [kind,list] of Object.entries(state)) {
      for (const row of list) before.set(kind+':'+row.id,JSON.stringify(row));
    }
    const result = apply(state,actor,action,Date.now(),library);
    // NOT NULL aborts the whole batch if a concurrent writer already committed this revision.
    const statements = [db.prepare('INSERT INTO class_clock(id,rev) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET rev=CASE WHEN rev=? THEN excluded.rev ELSE NULL END').bind(version+1,version)];
    if (actor.role === 'student') {
      // Revocation and the write share the same transaction.
      statements.push(db.prepare('UPDATE class_clock SET rev=CASE WHEN EXISTS(SELECT 1 FROM class_sessions s JOIN student_identity i ON i.student_id=s.student_id AND i.epoch=s.epoch JOIN trusted_devices d ON d.token=s.device AND d.epoch=i.epoch AND d.student_id=i.student_id WHERE s.token=? AND s.expires>? AND d.expires>?) THEN rev ELSE NULL END WHERE id=1').bind(auth.token,Date.now(),Date.now()));
    }
    const edits = [];
    for (const [kind,list] of Object.entries(state)) {
      for (const row of list) {
        const payload = JSON.stringify(row);
        if (before.get(kind+':'+row.id)!==payload) edits.push({kind,id:row.id,payload});
        before.delete(kind+':'+row.id);
      }
    }
    // Whatever the action dropped from the state is removed in the same transaction.
    for (const key of before.keys()) {
      const at = key.indexOf(':');
      statements.push(db.prepare('DELETE FROM class_entries WHERE kind=? AND id=?').bind(key.slice(0,at),key.slice(at+1)));
    }
    for(let i=0;i<edits.length;i+=30){
      statements.push(db.prepare("INSERT INTO class_entries(kind,id,payload) SELECT json_extract(value,'$.kind'),json_extract(value,'$.id'),json_extract(value,'$.payload') FROM json_each(?) WHERE 1 ON CONFLICT(kind,id) DO UPDATE SET payload=excluded.payload").bind(JSON.stringify(edits.slice(i,i+30))));
    }
    if (action.type==='student.save' && result.phone!==oldPhone) {
      statements.push(db.prepare('INSERT INTO student_identity(student_id,phone,epoch) VALUES(?,?,?) ON CONFLICT(student_id) DO UPDATE SET phone=excluded.phone,epoch=excluded.epoch').bind(result.id,result.phone,crypto.randomUUID()));
      statements.push(db.prepare("UPDATE device_enrollments SET student_id=?,epoch=(SELECT epoch FROM student_identity WHERE student_id=?) WHERE phone=? AND student_id IS NULL AND status IN ('pending','approved','verified','sms','sending') AND expires>?").bind(result.id,result.id,result.phone,Date.now()));
      for(const table of ['trusted_devices','class_sessions']){
        statements.push(db.prepare('DELETE FROM '+table+' WHERE student_id=?').bind(result.id));
      }
    }
    if (action.type==='student.remove') {
      // 잘못 가입한 학생: 로그인과 번호를 함께 지워 같은 번호로 다시 가입할 수 있게 한다.
      for(const table of ['class_sessions','trusted_devices','device_enrollments','class_invites','class_messages','class_message_reads','student_identity']){
        statements.push(db.prepare('DELETE FROM '+table+' WHERE student_id=?').bind(result.id));
      }
    }
    try { await db.batch(statements); }
    catch(error) {
      const head = await db.prepare('SELECT rev FROM class_clock WHERE id=1').first();
      if ((head?.rev??0)!==version) continue;
      if(actor.role==='student' && !await db.prepare('SELECT 1 FROM class_sessions WHERE token=? AND expires>?').bind(auth.token,Date.now()).first()) throw invalid('인증이 만료되었습니다. 다시 로그인해 주세요.',401);
      throw error;
    }
    return {actor,state:projectState(state,actor),version:version+1,result:{id:result.id},...(apply===applyAction ? {} : {row:result})};
  }
  throw invalid('다른 변경 사항이 먼저 저장되었습니다. 다시 시도해 주세요.',409);
}
