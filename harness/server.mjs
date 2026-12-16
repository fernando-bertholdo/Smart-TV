import http from 'http'; import fs from 'fs'; import path from 'path';
const DIST=process.env.DIST||'/tmp/mf-dist', FX='/home/claude/h/fx', LOG='/home/claude/h/req.log';
const mime={'.js':'application/javascript','.css':'text/css','.html':'text/html','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2','.wasm':'application/wasm','.ttf':'font/ttf','.otf':'font/otf'};
import crypto from 'crypto';
const key=(m,p)=>{const s=(m+' '+p).replace(/[^A-Za-z0-9]+/g,'_');return s.length<=120?s:s.slice(0,100)+'_'+crypto.createHash('md5').update(s).digest('hex').slice(0,12)};
export function start(port, staticDir, extra){
 http.createServer((q,s)=>{
  const u=new URL(q.url,'http://x'); const p=decodeURIComponent(u.pathname);
  s.setHeader('Access-Control-Allow-Origin','*');s.setHeader('Access-Control-Allow-Headers','*');s.setHeader('Access-Control-Allow-Methods','*');
  if(q.method==='OPTIONS'){s.end();return}
  if(extra&&extra(q,s,u))return;
  if(staticDir){let f=path.join(staticDir,p==='/'?'index.html':p); if(fs.existsSync(f)&&fs.statSync(f).isFile()){s.setHeader('Content-Type',mime[path.extname(f)]||'application/octet-stream');fs.createReadStream(f).pipe(s);return}}
  // fixtures: exact path+query, then path
  const k1=key(q.method,p+u.search), k2=key(q.method,p);
  for(const k of [k1,k2]){ for(const ext of ['.json','.jpg','.png','.webp']){const f=path.join(FX,k+ext); if(fs.existsSync(f)){s.setHeader('Content-Type',mime[ext]);fs.createReadStream(f).pipe(s);fs.appendFileSync(LOG,'HIT '+q.method+' '+q.url+'\n');return}}}
  fs.appendFileSync(LOG,'MISS '+q.method+' '+q.url+'\n');
  if(/\/Images\//.test(p)){s.statusCode=404;s.end();return}
  s.setHeader('Content-Type','application/json'); s.end(JSON.stringify({Items:[],TotalRecordCount:0}));
 }).listen(port);
}
if(process.argv[1].endsWith('server.mjs')){start(8080,DIST);start(8096,null);console.log('up')}
