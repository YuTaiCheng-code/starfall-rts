import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const chrome=spawn('chromium',['--headless=new','--no-sandbox','--disable-gpu','--enable-unsafe-swiftshader','--remote-debugging-port=9402','--window-size=1440,900','about:blank'],{stdio:'ignore'});
await sleep(1200);
const br=await puppeteer.connect({browserURL:'http://127.0.0.1:9402',defaultViewport:{width:1440,height:900}});
const p=await br.newPage();
await p.goto('http://127.0.0.1:8100/battle.html',{waitUntil:'load',timeout:90000});
await p.waitForFunction('window.__ready===true',{timeout:120000});
const r=await p.evaluate(()=>{
  const b=window.__battle; b.offline(); b.focus(0,0,1500,0.95); b.fastForward(3);
  const out=[];
  for (const cfg of [[1,true,0],[0.55,false,2],[0.4,false,2]]) {
    b.quality(cfg[0],cfg[1],cfg[2]);
    const t0=performance.now(); let n=0;
    for (let i=0;i<4;i++){ b.renderOnce(); n++; }
    out.push({cfg, ms:+((performance.now()-t0)/n).toFixed(1), calls:b.stats().calls, tris:b.stats().tris});
  }
  return out;
});
console.log(JSON.stringify(r,null,1));
await br.close(); chrome.kill();
