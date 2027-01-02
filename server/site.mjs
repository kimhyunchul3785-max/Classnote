import {handleApi} from './api.mjs';
export function serveSite(req,env,assets,ctx) {
  const path=new URL(req.url).pathname;
  if(path.startsWith('/api/'))return handleApi(req,env,ctx);
  if(!['GET','HEAD'].includes(req.method))return new Response(null,{status:405});
  const file=assets[path==='/'?'/index.html':path==='/privacy'?'/privacy.html':path];
  if(!file || !Array.isArray(file))return new Response('페이지를 찾을 수 없습니다.',{status:404});
  const [type,content,attachment]=file;
  const isBinary=type==='image/webp' || Boolean(attachment);
  const headers={
    'Content-Type':isBinary?type:type+'; charset=utf-8','X-Content-Type-Options':'nosniff',
    'Referrer-Policy':'same-origin','Cache-Control':'no-cache',
    'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https://*.stream-io-api.com wss://*.stream-io-api.com; object-src 'none'; base-uri 'none'; form-action 'self'"
  };
  if(attachment)headers['Content-Disposition']='attachment; filename="'+attachment+'"';
  if(req.method==='HEAD')return new Response(null,{headers});
  const body=isBinary?Uint8Array.from(atob(content),c=>c.charCodeAt(0)):content;
  return new Response(body,{headers});
}
