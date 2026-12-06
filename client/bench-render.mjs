import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
const port = 9377;
const chrome = spawn('chromium', ['--headless=new','--no-sandbox','--disable-gpu','--enable-unsafe-swiftshader','--remote-debugging-port='+port,'--window-size=1440,900','about:blank'],{stdio:'ignore'});
const sleep = (ms) => new Promise(r=>setTimeout(r,ms));
await sleep(1500);
const browser = await puppeteer.connect({browserURL:`http://127.0.0.1:${port}`,defaultViewport:{width:1440,height:900}});
const page = await browser.newPage();
await page.goto('http://127.0.0.1:8100/battle.html',{waitUntil:'load',timeout:90000});
await page.waitForFunction('window.__ready === true',{timeout:120000,polling:200});
await page.evaluate(()=>{ window.__battle.fastForward(6); window.__battle.focus(0,0,1100,0.9); });
for (const [scale, bloom, lod] of [[1,true,0],[1,false,0],[1,false,2],[0.7,false,2],[0.5,false,2]]) {
  const r = await page.evaluate(async (s,b,l) => {
    window.__battle.perf(s,b); window.__battle.lod(l);
    const t0 = performance.now();
    for (let i=0;i<10;i++) { window.__battle.renderOnce();  }
    const ms = (performance.now()-t0)/10;
    return { ms, tris: window.__battle.stats().tris, calls: window.__battle.stats().calls };
  }, scale, bloom, lod);
  console.log(`scale ${scale} bloom ${bloom} lod ${lod} -> ${r.ms.toFixed(1)} ms/frame  calls ${r.calls} tris ${r.tris}`);
}
await browser.close(); chrome.kill();
