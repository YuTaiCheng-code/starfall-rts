import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
const W=1440,H=900,dir='../shots/gif';
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const chrome=spawn('chromium',['--headless=new','--no-sandbox','--disable-gpu','--enable-unsafe-swiftshader','--disable-background-timer-throttling','--remote-debugging-port=9430',`--window-size=${W},${H}`,'about:blank'],{stdio:'ignore'});
await sleep(1500);
const br=await puppeteer.connect({browserURL:'http://127.0.0.1:9430',defaultViewport:{width:W,height:H}});
const p=await br.newPage();
await p.goto('http://127.0.0.1:8100/battle.html',{waitUntil:'load',timeout:90000});
await p.waitForFunction('window.__ready===true',{timeout:160000});
await p.evaluate(()=>{const b=window.__battle;b.offline();b.quality(0.55,false,2);b.proxy(false,2400);b.selectAll();b.setFormation('wedge');
 const e=b.world.ships.find(s=>s.alive&&s.x>0);if(e)b.orderAttack(e.id);b.fastForward(5);b.focusSel(900,0.7);});
await sleep(1200);

// 采矿
await p.evaluate(()=>{const b=window.__battle;const f=b.world.fields[0];
 b.world.economy.ore[0]=720;b.world.economy.hostile=0;b.world.economy.ore[1]=480;
 b.selectMiners();
 let i=0;
 for(const s of b.world.ships) if(s.variant==='miner'&&s.team===0){s.minePhase='mining';s.fieldId=0;s.cargo=90;
  const a=i*2.1; s.x=f.x+Math.cos(a)*f.r*0.75; s.z=f.z+Math.sin(a)*f.r*0.75; s.heading=Math.atan2(f.x-s.x,f.z-s.z); i++;}
 b.focus(f.x,f.z,1450,0.92);
});
await sleep(900);
for(let i=6;i<11;i++){await p.screenshot({path:`${dir}/${String(i).padStart(2,'0')}_mining.png`});await sleep(130);}

// 跃迁
await p.evaluate(()=>{const b=window.__battle;
 const ids=b.world.ships.filter(s=>s.alive&&s.team===0&&s.variant!=='miner').map(s=>s.id);
 b.selectIds(ids);
 b.warp(-1150,-900);
});
await sleep(400);
await p.evaluate(()=>window.__battle.focusSel(1050,0.62));
for(let i=15;i<21;i++){await p.screenshot({path:`${dir}/${String(i).padStart(2,'0')}_warp.png`});await sleep(80);}
console.log('done',await p.evaluate(()=>window.__battle.stats()));
await br.close();chrome.kill('SIGKILL');process.exit(0);
