import {chromium} from 'playwright-core';
const steps=JSON.parse(process.env.STEPS||'[]');
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
const ctx=await b.newContext({viewport:{width:1920,height:1080},userAgent:'Mozilla/5.0 (SMART-TV; LINUX; Tizen 4.0) AppleWebKit/537.36 (KHTML, like Gecko) 56.0.2924.0/4.0 TV Safari/537.36',
 ...(process.env.VIDEO?{recordVideo:{dir:process.env.VIDEO,size:{width:1920,height:1080}}}:{})});
await ctx.route(/api\.github\.com/,r=>r.abort());
const pg=await ctx.newPage(); pg.on('console',m=>{if(m.type()==='error'&&!/ERR_CONN|WebSocket|404/.test(m.text()))console.log('C',m.text().slice(0,160))});
const seed=JSON.parse(process.env.SEED||'{}');
await pg.addInitScript(s=>{for(const[k,v]of Object.entries(s))localStorage.setItem(k,typeof v==='string'?v:JSON.stringify(v))},seed);
await pg.goto('http://localhost:8080/'); await pg.waitForTimeout(9000);
let n=0;
for(const st of steps){
 if(st.key){await pg.keyboard.press(st.key)}
 if(st.type){await pg.keyboard.type(st.type,{delay:80})} 
 if(st.wait)await pg.waitForTimeout(st.wait);
 if(st.shot){await pg.screenshot({path:st.shot});console.log('shot',st.shot)}
 if(st.eval)console.log('E',JSON.stringify(await pg.evaluate(st.eval)).slice(0,400));
}
await ctx.close(); await b.close();
