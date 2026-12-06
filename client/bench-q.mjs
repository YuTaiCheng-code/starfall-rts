import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const chrome=spawn('chromium',['--headless=new','--no-sandbox','--disable-gpu','--enable-unsafe-swiftshader','--disable-frame-rate-limit','--disable-gpu-vsync','--disable-background-timer-throttling','--remote-debugging-port=9399','--window-size=1440,900','about:blank'],{stdio:'ignore'});
await sleep(1200);
const br=await puppeteer.connect({browserURL:'http://127.0.0.1:9399',defaultViewport:{width:1440,height:900}});
const p=await br.newPage();
await p.goto('http://127.0.0.1:8100/battle.html',{waitUntil:'load',timeout:90000});
await p.waitForFunction('window.__ready===true',{timeout:120000});
await p.evaluate(()=>{const b=window.__battle;b.offline();b.focus(0,0,1500,0.95);b.fastForward(6);});
const sample=async(label)=>{
  const r=await p.evaluate(()=>new Promise(res=>{
    const b=window.__battle; let n=0; const t0=performance.now();
    const loop=()=>{n++; if(performance.now()-t0<1200) requestAnimationFrame(loop); else res({frames:n,sec:(performance.now()-t0)/1000,q:b.qualityState()});};
    requestAnimationFrame(loop);
  }));
  console.log(label, JSON.stringify({fps:+(r.frames/r.sec).toFixed(2), ...r.q}));
};
await sample('auto-after-5s');
await p.evaluate(()=>window.__battle.quality(1,true,0));
await sleep(800);
await sample('forced-max');
await p.evaluate(()=>window.__battle.quality(0.55,false,2));
await sleep(800);
await sample('forced-low');
await br.close(); chrome.kill();
