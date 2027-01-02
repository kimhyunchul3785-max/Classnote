// 선생님이 올린 추가문항 PDF. D1 한 칸의 크기 제한 때문에 조각으로 나눠 저장한다. 학생에게는 내려보내지 않는다.
const DAY=86400000,MAX_PART=1400000,MAX_PARTS=40;
const fail=(message,status=400)=>Object.assign(new Error(message),{status});

/** files/put {id?,part,data(base64)} → {id}. files/get {id,part} → {data,parts} */
export async function handleFile(db,actor,api,body){
  if(actor.role!=='teacher')throw fail('선생님만 사용할 수 있습니다.',403);
  const part=Number(body.part);
  if(!Number.isInteger(part)||part<0||part>=MAX_PARTS)throw fail('PDF가 너무 큽니다. 40MB보다 작은 파일로 나눠 주세요.',413);
  if(api==='files/put'){
    const data=body.data;
    if(typeof data!=='string'||!data||data.length>MAX_PART||!/^[A-Za-z0-9+/]+={0,2}$/.test(data)||part===0&&!data.startsWith('JVBERi'))throw fail('PDF 파일을 확인해 주세요.');
    if(part===0){
      const id=crypto.randomUUID().replaceAll('-','');
      // 과제에 연결하지 않고 남은 파일은 하루 뒤에 지운다.
      await db.batch([db.prepare("DELETE FROM class_files WHERE created<? AND NOT EXISTS(SELECT 1 FROM class_entries e WHERE e.kind='assignments' AND instr(e.payload,class_files.id)>0)").bind(Date.now()-DAY),
        db.prepare('INSERT INTO class_files(id,part,data,created) VALUES(?,0,?,?)').bind(id,data,Date.now())]);
      return {id};
    }
    const first=await db.prepare('SELECT created FROM class_files WHERE id=? AND part=0').bind(String(body.id??'')).first();
    if(!first)throw fail('PDF를 처음부터 다시 올려 주세요.',404);
    await db.prepare('INSERT INTO class_files(id,part,data,created) VALUES(?,?,?,?) ON CONFLICT(id,part) DO UPDATE SET data=excluded.data').bind(body.id,part,data,first.created).run();
    return {id:body.id};
  }
  if(api!=='files/get')throw fail('페이지를 찾을 수 없습니다.',404);
  const row=await db.prepare('SELECT data,(SELECT COUNT(*) FROM class_files WHERE id=?) AS parts FROM class_files WHERE id=? AND part=?').bind(String(body.id??''),String(body.id??''),part).first();
  if(!row)throw fail('올린 PDF를 찾을 수 없습니다. 과제 수정에서 다시 올려 주세요.',404);
  return {data:row.data,parts:row.parts};
}
