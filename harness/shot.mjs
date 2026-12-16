import {chromium} from 'playwright-core';
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
const ctx=await b.newContext({viewport:{width:1920,height:1080},userAgent:'Mozilla/5.0 (SMART-TV; LINUX; Tizen 4.0) AppleWebKit/537.36 (KHTML, like Gecko) 56.0.2924.0/4.0 TV Safari/537.36'});
const pg=await ctx.newPage(); pg.on('console',m=>{if(['error','warning'].includes(m.type()))console.log('C',m.type(),m.text().slice(0,200))});
const seed=JSON.parse(process.env.SEED||'{}');
await pg.addInitScript(s=>{if(!localStorage.getItem('__seeded')){for(const[k,v]of Object.entries(s))localStorage.setItem(k,typeof v==='string'?v:JSON.stringify(v));localStorage.setItem('__seeded','1')}},seed);
await pg.goto('http://localhost:8080/'); await pg.waitForTimeout(+process.env.WAIT||8000);
await pg.screenshot({path:process.env.OUT||'/tmp/s.png'}); await b.close();
