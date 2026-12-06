import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const chrome=spawn('chromium',['--headless=new','--no-sandbox','--disable-gpu','--enable-unsafe-swiftshader','--remote-debugging-port=9406','--window-size=1000,700','about:blank'],{stdio:'ignore'});
await sleep(1200);
const br=await puppeteer.connect({browserURL:'http://127.0.0.1:9406',defaultViewport:{width:1000,height:700}});
const p=await br.newPage();
await p.goto('http://127.0.0.1:8100/battle.html',{waitUntil:'load',timeout:90000});
await p.waitForFunction('window.__ready===true',{timeout:160000});
const out=await p.evaluate(()=>{
  const b=window.__battle; const v=b.views.get(0);
  const t=(g)=>{let n=0; g.traverse(o=>{if(o.isMesh&&o.visible){const p=o.geometry.getAttribute('position');n+=(o.geometry.index?o.geometry.index.count:p.count)/3;}}); return Math.round(n)};
  return {hi:t(v.hi), mid:t(v.mid), far:t(v.far), vis:[v.hi.visible,v.mid.visible,v.far.visible]};
});
console.log(JSON.stringify(out));
await br.close(); chrome.kill();
