import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const chrome=spawn('chromium',['--headless=new','--no-sandbox','--disable-gpu','--enable-unsafe-swiftshader','--disable-frame-rate-limit','--disable-gpu-vsync','--remote-debugging-port=9408','--window-size=1440,900','about:blank'],{stdio:'ignore'});
await sleep(1200);
const br=await puppeteer.connect({browserURL:'http://127.0.0.1:9408',defaultViewport:{width:1440,height:900}});
const p=await br.newPage();
await p.goto('http://127.0.0.1:8100/battle.html',{waitUntil:'load',timeout:90000});
await p.waitForFunction('window.__ready===true',{timeout:160000});
await p.evaluate(()=>{const b=window.__battle;b.offline();b.focus(0,0,1500,0.95);b.fastForward(6);b.proxy(true);});
for (const sc of [0.5,0.4]) {
  await p.evaluate((v)=>window.__battle.quality(v,false,2),sc);
  const r=await p.evaluate(()=>new Promise(res=>{
    const t0=performance.now(); let n=0;
    const loop=()=>{n++; if(performance.now()-t0<1500) requestAnimationFrame(loop); else res({fps:n/((performance.now()-t0)/1000),st:window.__battle.stats()});};
    requestAnimationFrame(loop);
  }));
  console.log(sc, r.fps.toFixed(1), 'fps', r.st.calls, 'calls', r.st.tris, 'tris');
}
await br.close(); chrome.kill();
