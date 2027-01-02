import {mkdir,writeFile,copyFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {assets} from './assets.mjs';
const files=await assets();
for(const route of ['/index.html','/privacy.html','/main.mjs','/teacher.mjs','/teacher-forms.mjs','/student.mjs','/domain.mjs','/demo.mjs','/base.css','/teacher.css','/student.css','/auth.css','/auth.mjs','/mark.svg','/classnote-cover.webp','/chat.mjs','/chat.css','/stream-chat.mjs','/workbook.mjs','/sheet.mjs','/photo.mjs','/demo-workbook.mjs','/workbook-view.mjs','/workbook-stats.mjs','/stats-view.mjs','/xlsx.mjs','/push.mjs','/tasks.mjs','/words.mjs','/demo-tasks.mjs','/tasks-view.mjs','/teacher-tasks.mjs','/pdf-lib.mjs','/tasks.css','/workbook.css']){
  if(!files[route])throw Error('Missing asset '+route);
}
await mkdir('.build',{recursive:true});await mkdir('dist/server',{recursive:true});await mkdir('dist/.openai',{recursive:true});
await writeFile('.build/entry.mjs', "import {serveSite} from '../server/site.mjs';\nconst assets="+JSON.stringify(files)+";\nexport default {fetch(request,env,ctx){return serveSite(request,env,assets,ctx);}};\n");
execFileSync(process.env.ESBUILD_BINARY_PATH || './node_modules/.bin/esbuild',['.build/entry.mjs','--bundle','--platform=browser','--target=es2022','--charset=utf8','--format=esm','--outfile=dist/server/index.js'],{stdio:'inherit'});
await copyFile('.openai/hosting.json','dist/.openai/hosting.json');
