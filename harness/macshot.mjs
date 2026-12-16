import {chromium} from 'playwright-core';
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const ctx=await b.newContext({viewport:{width:1512,height:945},deviceScaleFactor:1,userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'});
const pg=await ctx.newPage(); pg.on('console',m=>{if(['error'].includes(m.type()))console.log('C',m.text().slice(0,200))});
await pg.goto('http://localhost:8081/'); await pg.waitForTimeout(+process.env.WAIT||15000);
await pg.screenshot({path:process.env.OUT||'/tmp/m.png'}); await b.close();
