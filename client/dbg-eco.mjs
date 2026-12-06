import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
const chrome = spawn('chromium',['--headless=new','--no-sandbox','--disable-gpu','--enable-unsafe-swiftshader','--remote-debugging-port=9351','--window-size=1000,700','about:blank'],{stdio:'ignore'});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
await sleep(1500);
const b=await puppeteer.connect({browserURL:'http://127.0.0.1:9351',defaultViewport:{width:1000,height:700}});
const p=await b.newPage();
await p.goto('http://127.0.0.1:8100/battle.html',{waitUntil:'load',timeout:90000});
await p.waitForFunction('window.__ready===true',{timeout:120000});
const out=await p.evaluate(()=>{
  const bt=window.__battle; bt.offline(); bt.fastForward(26);
  return {
    ore: bt.ore(),
    fields: bt.world.fields.map(f=>({x:f.x,z:f.z,ore:f.ore,r:f.r})),
    miners: bt.world.ships.filter(s=>s.variant==='miner').map(s=>`${s.id}/${s.team}/${Math.round(s.x)},${Math.round(s.z)}/${s.minePhase}/${s.fieldId}/${Math.round(s.cargo)}/${s.alive}`),
    mines: bt.world.ships.filter(s=>s.variant==='miner').length,
  };
});
console.log(JSON.stringify(out,null,1));
await b.close(); chrome.kill();
