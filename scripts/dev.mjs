import {createServer} from 'node:http';
import {randomBytes,createHash} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {createTestDatabase} from '../test/d1-fixture.mjs';
import {assets} from './assets.mjs';
import {serveSite} from '../server/site.mjs';
const db=createTestDatabase();
for(const file of (await readdir('drizzle')).filter(f=>f.endsWith('.sql')).sort())await db.exec(await readFile('drizzle/'+file,'utf8'));
const env={DB:db,TEACHER_KEY_HASH:process.env.TEACHER_KEY_HASH||createHash('sha256').update(randomBytes(32)).digest('hex')};
// Optional messenger, answer-photo and push settings for local testing (see server/chat.mjs, server/scan.mjs, server/push.mjs).
for(const k of ['STREAM_API_KEY','STREAM_API_SECRET','STREAM_BASE_URL','ANTHROPIC_API_KEY','SCAN_MODEL','SCAN_BASE_URL','FCM_SERVICE_ACCOUNT','FCM_TOKEN_URL','FCM_BASE_URL','APNS_KEY','APNS_KEY_ID','APNS_TEAM_ID','APNS_BASE_URL'])if(process.env[k])env[k]=process.env[k];
const portIndex=process.argv.indexOf('--port');
const port=Number(process.env.PORT || (portIndex>=0&&process.argv[portIndex+1]) || 5173);
createServer(async (request,response)=>{
  try {
    const chunks=[];for await(const c of request)chunks.push(c);
    const scheme=request.headers['x-forwarded-proto'] || 'http';
    const origin=scheme+'://'+(request.headers['x-forwarded-host'] || request.headers.host);
    const req=new Request(new URL(request.url,origin),{method:request.method,headers:request.headers,body:chunks.length?Buffer.concat(chunks):undefined,duplex:'half'});
    const result=await serveSite(req,env,await assets());
    const headers=Object.fromEntries(result.headers);if(result.headers.getSetCookie().length)headers['set-cookie']=result.headers.getSetCookie();
    response.writeHead(result.status,headers);response.end(Buffer.from(await result.arrayBuffer()));
  }catch{response.writeHead(500);response.end('미리보기를 열지 못했습니다.');}
}).listen(port,'0.0.0.0',()=>console.log('Classnote preview ready on port',port));
