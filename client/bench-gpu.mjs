import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const chrome=spawn('chromium',['--headless=new','--no-sandbox','--disable-gpu','--enable-unsafe-swiftshader','--remote-debugging-port=9403','--window-size=1440,900','about:blank'],{stdio:'ignore'});
await sleep(1200);
const br=await puppeteer.connect({browserURL:'http://127.0.0.1:9403',defaultViewport:{width:1440,height:900}});
const p=await br.newPage();
await p.goto('http://127.0.0.1:8100/battle.html',{waitUntil:'load',timeout:90000});
await p.waitForFunction('window.__ready===true',{timeout:120000});
await p.evaluate(()=>{const b=window.__battle;b.offline();b.focus(0,0,1500,0.95);b.fastForward(3);});
for (const cfg of [[1,true,0],[0.55,false,2],[0.35,false,2]]) {
  await p.evaluate((c)=>window.__battle.quality(c[0],c[1],c[2]),cfg);
  const r=await p.evaluate(()=>new Promise(res=>{
    const b=window.__battle; const gl=b.stage.renderer.getContext(); const arr=[];
    b.renderOnce(); gl.finish();
    let i=0;
    const step=()=>{ const t=performance.now(); b.renderOnce(); gl.finish(); arr.push(performance.now()-t); i++; if(i<3) setTimeout(step,50); else res(arr.map(v=>+v.toFixed(0))); };
    setTimeout(step,100);
  }));
  console.log(cfg.join('/'), 'gpu ms', r.join(','));
}
await br.close(); chrome.kill();
