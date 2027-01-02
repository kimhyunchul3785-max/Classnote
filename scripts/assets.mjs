import {readFile,readdir} from 'node:fs/promises';
const root=new URL('../',import.meta.url);
export async function assets() {
  const entries={};
  const types={html:'text/html',mjs:'application/javascript',svg:'image/svg+xml',css:'text/css',webp:'image/webp'};
  for(const name of await readdir(new URL('web/',root))){
    const type=types[name.split('.').pop()];
    if(!type)continue;
    const bytes=await readFile(new URL('web/'+name,root));
    entries['/'+name]=[type,bytes.toString(type==='image/webp'?'base64':'utf8')];
  }
  for(const name of ['domain','demo','workbook','sheet','photo','demo-workbook','workbook-stats','xlsx','tasks','words','demo-tasks'])entries['/'+name+'.mjs']=['application/javascript',await readFile(new URL('lib/'+name+'.mjs',root),'utf8')];
  const apkName='Classnote-Native-2.0.0.apk';
  const apk=await readFile(new URL('web/'+apkName,root));
  entries['/'+apkName]=['application/vnd.android.package-archive',apk.toString('base64'),apkName];
  return entries;
}
