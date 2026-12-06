import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
const W=1440,H=900,sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const port=9495;
const chrome=spawn('chromium',['--headless=new','--no-sandbox','--disable-gpu','--enable-unsafe-swiftshader',`--remote-debugging-port=${port}`,`--window-size=${W},${H}`,'about:blank'],{stdio:'ignore'});
await sleep(1800);
const br=await puppeteer.connect({browserURL:`http://127.0.0.1:${port}`,defaultViewport:{width:W,height:H},protocolTimeout:600000});
const p=await br.newPage();
p.on('pageerror',e=>console.log('[err]',e.message));
p.on('console',m=>{if(m.type()==='error')console.log('[console]',m.text())});
await p.goto('http://127.0.0.1:8100/eve.html',{waitUntil:'load',timeout:180000});
await p.waitForSelector('#auth.on',{timeout:20000}).catch(()=>{});
await p.evaluate(()=>document.getElementById('auGuest')?.click());
await p.waitForFunction('window.__ready===true',{timeout:300000});
console.log('ready');
await sleep(3000);
await p.screenshot({path:'../shots/31_eve_dock.png'});
await p.evaluate(()=>document.querySelector('.tab[data-tab="market"]')?.click());
await sleep(700);
await p.screenshot({path:'../shots/32_eve_market.png'});
await p.evaluate(()=>window.__eve.send({k:'buyShip',id:'NX770'}));
await sleep(1200);
await p.evaluate(()=>window.__eve.send({k:'activate',id:'NX770'}));
await sleep(1200);
await p.evaluate(()=>document.querySelector('.tab[data-tab="hangar"]')?.click());
await sleep(900);
await p.screenshot({path:'../shots/33_eve_hangar.png'});
await p.evaluate(()=>{document.querySelector('.tab[data-tab="corp"]')?.click();
 const n=document.getElementById('corpName'),t=document.getElementById('corpTag');
 n.value='VANGUARD INDUSTRIES'; t.value='VGD'; document.getElementById('corpMake').click();});
await sleep(1600);
await p.screenshot({path:'../shots/34_eve_corp.png'});
// undock
await p.evaluate(()=>window.__eve.send({k:'undock'}));
await sleep(3200);
await p.screenshot({path:'../shots/35_eve_space.png'});
// move out of safe zone to fight
await p.evaluate(()=>{const e=window.__eve; e.send({k:'move',ids:[e.myId],x:1150,z:260,heading:0,formation:'line'});});
await sleep(8000);
await p.evaluate(()=>{const e=window.__eve; let best=-1,bd=1e9;
  for(const s of e.world.ships){if(!s||s.team!==2||!s.alive)continue;const d=(s.x-e.world.ships[e.myId].x)**2+(s.z-e.world.ships[e.myId].z)**2;if(d<bd){bd=d;best=s.id;}}
  if(best>=0){const s=e.world.ships[best], me=e.world.ships[e.myId];
    e.selectTarget({kind:'ship',id:best,x:s.x,z:s.z,name:'HOSTILE'}); e.send({k:'lock',target:best}); e.send({k:'weapons',on:true});
    e.cam.yaw=Math.atan2(s.z-me.z,s.x-me.x)+Math.PI; e.cam.pitch=0.14; e.cam.dist=260;}});
await sleep(2200);
for(let i=0;i<8;i++){await p.screenshot({path:`../shots/36_eve_combat_${i}.png`});await sleep(140);}
// mining at belt
await p.evaluate(()=>{const e=window.__eve; const f=e.world.fields[0];
  e.send({k:'flight',mode:'stop',target:-1,range:0});
  e.send({k:'move',ids:[e.myId],x:f.x-f.r-230,z:f.z,heading:0,formation:'line'});});
await sleep(9000);
await p.evaluate(()=>{const e=window.__eve; const f=e.world.fields[0];
  e.selectTarget({kind:'belt',id:0,x:f.x,z:f.z,name:'ASTEROID BELT ALPHA'}); e.send({k:'mining',on:true});});
await sleep(4200);
await p.screenshot({path:'../shots/37_eve_mining.png'});
console.log(await p.evaluate(()=>{const e=window.__eve;const s=e.world.ships[e.myId];return {fps:e.fps(),pilot:e.pilot, ship:s&&{name:s.modelId,cargo:s.cargo,shield:s.shield,weapons:s.weaponsOn,locked:s.lockedTarget,target:s.targetId,cap:s.cap.cap}, rat:e.world.ships.filter(x=>x.team===2&&x.alive).length};}));
await br.close();chrome.kill('SIGKILL');process.exit(0);
