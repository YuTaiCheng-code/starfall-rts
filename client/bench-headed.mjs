import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
const port = 9382;
const chrome = spawn('chromium', ['--no-sandbox','--enable-unsafe-swiftshader','--user-data-dir=/tmp/cr-headed2','--remote-debugging-port='+port,'--window-size=1440,900'],{stdio:'ignore', env:{...process.env, DISPLAY: ':99'}});
const sleep = (ms) => new Promise(r=>setTimeout(r,ms));
await sleep(2500);
const browser = await puppeteer.connect({browserURL:`http://127.0.0.1:${port}`,defaultViewport:{width:1440,height:900}});
const page = await browser.newPage();
await page.goto('http://127.0.0.1:8100/battle.html',{waitUntil:'load',timeout:90000});
await page.waitForFunction('window.__ready === true',{timeout:120000,polling:200});
await page.evaluate(()=>{ window.__battle.fastForward(6); window.__battle.focus(0,0,1100,0.9); });
const raf = await page.evaluate(()=> new Promise((res)=>{ let n=0; const t0=performance.now(); function f(){ n++; if(performance.now()-t0<2000) requestAnimationFrame(f); else res(n/2); } requestAnimationFrame(f); }));
console.log('raw rAF/s', raf);
for (const [scale, bloom, lod] of [[1,true,0],[1,false,2],[0.7,false,2],[0.5,false,2]]) {
  await page.evaluate((s,b,l)=>{ window.__battle.perf(s,b); window.__battle.lod(l); }, scale, bloom, lod);
  await sleep(1200);
  const fps = await page.evaluate(()=> window.__fps());
  console.log(`scale ${scale} bloom ${bloom} lod ${lod} -> fps ${fps.toFixed(1)}`);
}
await page.screenshot({path:'shots/bench_headed.png'});
await browser.close(); chrome.kill();
