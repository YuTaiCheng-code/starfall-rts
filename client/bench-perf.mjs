import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
const port = 9373;
const chrome = spawn('chromium', ['--headless=new','--no-sandbox','--disable-gpu','--enable-unsafe-swiftshader','--disable-frame-rate-limit','--disable-gpu-vsync','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows','--hide-scrollbars',`--remote-debugging-port=${port}`,'--window-size=1440,900','about:blank'],{stdio:'ignore'});
const sleep = (ms) => new Promise(r=>setTimeout(r,ms));
await sleep(1500);
const browser = await puppeteer.connect({browserURL:`http://127.0.0.1:${port}`,defaultViewport:{width:1440,height:900}});
const page = await browser.newPage();
page.on('pageerror',(e)=>console.log('[err]',e.message));
await page.goto('http://127.0.0.1:8100/battle.html',{waitUntil:'load',timeout:90000});
await page.waitForFunction('window.__ready === true',{timeout:120000,polling:200});
const gpu = await page.evaluate(()=>{ const gl=document.querySelector('canvas').getContext('webgl2'); const d=gl.getExtension('WEBGL_debug_renderer_info'); return d? gl.getParameter(d.UNMASKED_RENDERER_WEBGL):'n/a'; });
console.log('GPU', gpu);
await page.evaluate(()=>{ window.__battle.fastForward(6); window.__battle.focus(0,0,1100,0.9); });
for (const [scale, bloom, lod] of [[1,true,0],[1,false,0],[1,false,1],[1,false,2],[0.5,false,2],[0.35,false,2]]) {
  await page.evaluate((s,b,l)=>{ window.__battle.perf(s,b); window.__battle.lod(l); }, scale, bloom, lod);
  await sleep(1400);
  const fps = await page.evaluate(()=> window.__fps());
  const st = await page.evaluate(()=> window.__battle.stats());
  console.log(`scale ${scale} bloom ${bloom} lod ${lod} -> fps ${fps.toFixed(1)} calls ${st.calls} tris ${st.tris}`);
}
await browser.close(); chrome.kill();
