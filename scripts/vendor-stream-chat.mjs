// Rebuilds web/stream-chat.mjs, the browser copy of Stream's official JS client (stream-chat on npm).
// The site serves plain modules without a bundler, so the client is bundled once and checked in.
import {execFileSync} from 'node:child_process';
import {writeFile,mkdir} from 'node:fs/promises';
await mkdir('.build',{recursive:true});
await writeFile('.build/stream-entry.mjs',"export {StreamChat} from 'stream-chat';\n");
execFileSync(process.env.ESBUILD_BINARY_PATH || './node_modules/.bin/esbuild',['.build/stream-entry.mjs','--bundle','--format=esm','--platform=browser','--target=es2020','--minify','--legal-comments=eof','--outfile=web/stream-chat.mjs'],{stdio:'inherit'});
