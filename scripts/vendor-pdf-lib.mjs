// Rebuilds web/pdf-lib.mjs, the browser copy of pdf-lib (MIT). The teacher page loads it only when a PDF is split or combined.
import {execFileSync} from 'node:child_process';
import {writeFile,mkdir} from 'node:fs/promises';
await mkdir('.build',{recursive:true});
await writeFile('.build/pdf-entry.mjs',"export {PDFDocument} from 'pdf-lib';\n");
execFileSync(process.env.ESBUILD_BINARY_PATH || './node_modules/.bin/esbuild',['.build/pdf-entry.mjs','--bundle','--format=esm','--platform=browser','--target=es2020','--minify','--legal-comments=eof','--outfile=web/pdf-lib.mjs'],{stdio:'inherit'});
