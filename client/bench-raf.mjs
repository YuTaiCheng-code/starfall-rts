import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
const port = 9375;
const chrome = spawn('chromium', ['--headless=new','--no-sandbox','--disable-gpu','--enable-unsafe-swiftshader','--disable-frame-rate-limit','--disable-gpu-vsync','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows','--remote-debugging-port='+port,'--window-size=1440,900','about:blank'],{stdio:'ignore'});
const sleep = (ms) => new Promise(r=>setTimeout(r,ms));
await sleep(1500);
const browser = await puppeteer.connect({browserURL:`http://127.0.0.1:${port}`,defaultViewport:{width:1440,height:900}});
const page = await browser.newPage();
await page.goto('http://127.0.0.1:8100/battle.html',{waitUntil:'load',timeout:90000});
await page.waitForFunction('window.__ready === true',{timeout:120000,polling:200});
// 极小分辨率 + 关 bloom：如果 FPS 仍 8，就是 rAF 被 headless 限流
await page.evaluate(()=>window.__battle.perf(0.06,false));
await sleep(1500);
console.log('tiny fps', await page.evaluate(()=>window.__fps()));
const raf = await page.evaluate(()=> new Promise((res)=>{ let n=0; const t0=performance.now(); function f(){ n++; if(performance.now()-t0<2000) requestAnimationFrame(f); else res(n/2); } requestAnimationFrame(f); }));
console.log('raw rAF/s', raf);
await browser.close(); chrome.kill();
