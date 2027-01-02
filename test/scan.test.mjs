import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {library} from '../server/workbooks/index.mjs';
import {publicBook} from '../lib/workbook.mjs';
import {cellBoxes,cellsOf,sheetPages,expandSpan,answersFromReads,sameAnswer} from '../lib/sheet.mjs';
import {fixture,learnerRecord,enroll,send,denied,ok} from './http-fixture.mjs';

const book=publicBook(library.week1,{workbook:{stage:'main'}}),passage=no=>book.passages.find(p=>p.no===no);
const PHOTO='/9j/'+'A'.repeat(400);

// Stands in for the Claude API. reply(request body) returns {page,cells} or a full message override.
async function reader(t,reply){
  const seen=[];
  const server=createServer(async (req,res)=>{
    let raw='';for await(const c of req)raw+=c;
    const body=JSON.parse(raw);seen.push({url:req.url,headers:req.headers,body});
    const out=reply(body,seen.length);
    res.writeHead(out.status||200,{'Content-Type':'application/json'});
    res.end(JSON.stringify(out.status?{type:'error',error:{type:'api_error',message:'x'}}:{id:'msg_1',type:'message',role:'assistant',model:body.model,stop_reason:'end_turn',stop_sequence:null,usage:{input_tokens:1,output_tokens:1},content:[{type:'text',text:JSON.stringify(out)}],...(out.message||{})}));
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>server.close());
  return {seen,env:{ANTHROPIC_API_KEY:'test-key',SCAN_BASE_URL:'http://127.0.0.1:'+server.address().port}};
}
async function room(t,reply){
  const {env,teacher}=await fixture(t),api=await reader(t,reply);
  Object.assign(env,api.env);
  const a=await learnerRecord(teacher,'사진 가','01000008001','A반'),b=await learnerRecord(teacher,'사진 나','01000008002','A반');
  const {result}=ok(await send(teacher,{type:'workbook.assign',workbookId:'week1',targetType:'class',targetId:'A반',due:'2030-01-01T23:59'}));
  return {env,teacher,a,b,id:result.id,seen:api.seen,pupil:await enroll(env,teacher,a),other:await enroll(env,teacher,b)};
}

test('the week 1 answer sheet fits two pages and holds every cell exactly once',()=>{
  const pages=sheetPages(book.questions);
  assert.equal(pages.length,2);
  const placed=pages.flat(2).filter(r=>r.cells).flatMap(r=>r.cells.map(c=>c.key));
  assert.deepEqual(placed,book.questions.flatMap(q=>cellsOf(q).map(c=>c.key)));
  for(const [i,page] of pages.entries())for(const col of page)assert.ok(col.reduce((n,r)=>n+(r.height||6),0)<=(i?253:241)+.01);
  assert.equal(placed.includes('04-4#0'),false); // 이미 주어진 칸은 답안지에 없다.
  assert.deepEqual(cellsOf(book.questions.find(q=>q.id==='01-3'))[0].marks,['permanently','temporarily']);
});
test('shortened answers are expanded from the passage, and only when there is one match',()=>{
  assert.equal(expandSpan('importation and ~ natural enemies',passage('01')),'importation and successful establishment of natural enemies');
  assert.equal(expandSpan('nothing here ~ natural enemies',passage('01')),null);
  assert.equal(expandSpan('natural enemies',passage('01')),null);
  const read=(cell,text,sure=true)=>answersFromReads(book.questions,book.passages,[{cell,text,sure}]);
  assert.deepEqual(read('01-2#1','importation and … natural enemies').answers,{'01-2':['','importation and successful establishment of natural enemies']});
  assert.deepEqual(read('01-2#1','foo ~ bar'),{answers:{'01-2':['','foo ~ bar']},unsure:['01-2']});
  assert.deepEqual(read('02-6#0','self-reinforceing').answers,{'02-6':['self-reinforceing']}); // 철자를 고치지 않는다.
  assert.deepEqual(read('02-6#0','self-reinforcing',false).unsure,['02-6']);
  assert.deepEqual(read('02-4#0','2, 1').answers,{'02-4':['1','2']});
  assert.deepEqual(read('01-5#0','2,3'),{answers:{},unsure:['01-5']}); // 두 개를 고르면 학생이 정한다.
  assert.deepEqual(read('01-5#0','9'),{answers:{},unsure:['01-5']});
  assert.ok(sameAnswer(['Natural enemies.',''],['natural enemies']));assert.ok(!sameAnswer(['pest'],['pests']));
});
test('a photo becomes a draft, the student submits, and grading and review follow',async t=>{
  const r=await room(t,()=>({page:1,cells:[
    {cell:'01-1#0',text:'natural enemies',sure:true},{cell:'01-1#1',text:'pests',sure:true},{cell:'01-2#0',text:'pest problems',sure:true},
    {cell:'01-2#1',text:'importation and ~ natural enemies',sure:true},{cell:'01-3#0',text:'1',sure:true},{cell:'02-6#0',text:'self reinforcing',sure:false},{cell:'99-9#0',text:'x',sure:true}]}));
  const scan=ok(await r.pupil('/api/workbook/scan',{assignmentId:r.id,photo:PHOTO}));
  assert.deepEqual([scan.page,scan.pages,scan.unsure],[1,[1],['02-6']]);
  // The model gets the cell list but never the answer key.
  const asked=r.seen[0].body,text=JSON.stringify(asked);
  assert.equal(asked.model,'claude-opus-5-6');assert.equal(asked.messages[0].content[0].source.data,PHOTO);assert.ok(text.includes('01-2#1'));
  for(const secret of ['natural enemies','사진 가','self-reinforcing','pest problems'])assert.equal(text.includes(secret),false,secret);
  const open=ok(await r.pupil('/api/workbook/open',{assignmentId:r.id}));
  assert.equal(open.photo,true);assert.deepEqual(open.scan,{pages:[1],unsure:['02-6']});assert.equal(open.submittedAt,null);
  assert.equal(JSON.stringify(ok(await r.pupil('/api/state')).state.records).includes('scan'),false);
  // The student corrects one answer before submitting.
  const sent=ok(await send(r.pupil,{type:'workbook.submit',assignmentId:r.id,answers:{...open.answers,'01-3':['2']}}));
  assert.equal(sent.state.records[0].result.correct,3);
  assert.ok(sent.state.assignments.some(a=>a.workbook.stage==='extra'));
  const seen=ok(await r.teacher('/api/workbook/open',{assignmentId:r.id,studentId:r.a.id}));
  assert.equal(seen.results['02-6'].review,true);assert.equal(seen.results['02-6'].ok,true);assert.equal(seen.results['01-1'].review,false);
  assert.deepEqual(seen.scan.read,{'01-3':['1']});
  assert.ok(ok(await r.teacher('/api/workbook/photo',{assignmentId:r.id,studentId:r.a.id,page:1})).photo.endsWith(PHOTO));
  // Another student asking for this photo only ever reaches their own.
  denied(await r.other('/api/workbook/photo',{assignmentId:r.id,studentId:r.a.id,page:1}));
  denied(await r.pupil('/api/workbook/scan',{assignmentId:r.id,photo:PHOTO}));
  assert.equal(r.seen.length,1);
});
test('a second page adds to the first and a retake replaces only its own questions',async t=>{
  const replies=[{page:2,cells:[{cell:'09-3#0',text:'functional fixedness',sure:true}]},{page:1,cells:[{cell:'02-6#0',text:'self',sure:false}]},{page:1,cells:[{cell:'02-6#0',text:'self-reinforcing',sure:true}]}];
  const r=await room(t,(_,n)=>replies[n-1]);
  for(let i=0;i<3;i++)ok(await r.pupil('/api/workbook/scan',{assignmentId:r.id,photo:PHOTO}));
  const open=ok(await r.pupil('/api/workbook/open',{assignmentId:r.id}));
  assert.deepEqual(open.answers,{'09-3':['functional fixedness'],'02-6':['self-reinforcing']});assert.deepEqual(open.scan,{pages:[1,2],unsure:[]});
});
test('bad photos, foreign sheets, provider failures and missing setup leave the draft alone',async t=>{
  let out={page:0,cells:[{cell:'01-1#0',text:'x',sure:true}]};
  const r=await room(t,()=>out),scan=(client,photo=PHOTO)=>client('/api/workbook/scan',{assignmentId:r.id,photo});
  assert.equal((await scan(r.pupil)).status,422);
  out={message:{stop_reason:'refusal',content:[]}};assert.equal((await scan(r.pupil)).status,502);
  out={status:401};assert.equal((await scan(r.pupil)).status,503);
  for(const photo of ['iVBORw0KGgo=','/9j/<svg>',7,null,'/9j/'+'A'.repeat(1500000)])denied(await scan(r.pupil,photo));
  denied(await scan(r.teacher));
  // Reads can only come from the server, never from a client action.
  denied(await send(r.pupil,{type:'workbook.scan',assignmentId:r.id,page:1,reads:[]}));
  assert.deepEqual(ok(await r.pupil('/api/workbook/open',{assignmentId:r.id})).answers,{});
  delete r.env.ANTHROPIC_API_KEY;
  assert.equal(ok(await r.pupil('/api/workbook/open',{assignmentId:r.id})).photo,false);assert.equal((await scan(r.pupil)).status,503);
  // 운영 사이트에 등록된 이름의 키도 읽는다.
  r.env['차현종T 관리어플 클로드 API']='test-key';
  assert.equal(ok(await r.pupil('/api/workbook/open',{assignmentId:r.id})).photo,true);assert.notEqual((await scan(r.pupil)).status,503);
});
test('each student has a daily photo limit',async t=>{
  const r=await room(t,()=>({page:1,cells:[]}));
  await r.env.DB.prepare('INSERT INTO class_scan_usage(student_id,day,count) VALUES(?,?,40)').bind(r.a.id,new Date(Date.now()+9*3600000).toISOString().slice(0,10)).run();
  assert.equal((await r.pupil('/api/workbook/scan',{assignmentId:r.id,photo:PHOTO})).status,429);
  assert.equal(r.seen.length,0);
  ok(await r.other('/api/workbook/scan',{assignmentId:r.id,photo:PHOTO}));
});
test('cropped cells are sent next to their own descriptions, still without answers',async t=>{
  const r=await room(t,()=>({page:0,cells:[{cell:'09-3#0',text:'functional fixedness',sure:true},{cell:'01-1#0',text:'other page',sure:true}]}));
  const keys=cellBoxes(book.questions).filter(b=>b.page===2).map(b=>b.key),cells=Object.fromEntries(keys.map((k,i)=>[k,'/9j/'+'B'.repeat(4+4*i)]));
  const scan=body=>r.pupil('/api/workbook/scan',{assignmentId:r.id,photo:PHOTO,page:2,cells,...body});
  // Cells must be exactly the printed cells of that page.
  for(const bad of [{page:1},{page:3},{page:'2'},{cells:{}},{cells:'x'},{cells:{...cells,'99-9#0':PHOTO}},{cells:{...cells,[keys[0]]:'<svg>'}},{cells:{...cells,[keys[0]]:'/9j/'+'A'.repeat(200000)}}])denied(await scan(bad));
  assert.equal(r.seen.length,0);
  const got=ok(await scan({}));
  assert.deepEqual([got.page,got.answers],[2,{'09-3':['functional fixedness']}]); // 쪽은 인쇄 코드로 정하고, 다른 쪽 칸은 버린다.
  const content=r.seen[0].body.messages[0].content,images=content.filter(c=>c.type==='image');
  assert.equal(images.length,keys.length+1);assert.equal(images[0].source.data,PHOTO);
  for(const k of keys){const at=content.findIndex(c=>c.text?.startsWith(k+' |'));assert.equal(content[at+1].source.data,cells[k]);}
  for(const secret of ['functional fixedness','사진 가','self-reinforcing'])assert.equal(JSON.stringify(r.seen[0].body).includes(secret),false,secret);
});
