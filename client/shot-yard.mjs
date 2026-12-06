import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
const W=1440,H=900,sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const chrome=spawn('chromium',['--headless=new','--no-sandbox','--disable-gpu','--enable-unsafe-swiftshader','--remote-debugging-port=9470',`--window-size=${W},${H}`,'about:blank'],{stdio:'ignore'});
await sleep(1500);
const br=await puppeteer.connect({browserURL:'http://127.0.0.1:9470',defaultViewport:{width:W,height:H},protocolTimeout:240000});
const p=await br.newPage();
p.on('pageerror',(e)=>console.log('[err]',e.message));
await p.goto('http://127.0.0.1:8100/battle.html',{waitUntil:'domcontentloaded',timeout:90000});
await p.evaluate(()=>{
  localStorage.setItem('starfall.auth',JSON.stringify({token:'',name:'VEGA-07'}));
  localStorage.setItem('starfall.blueprints',JSON.stringify({unlocked:['AH350','KV091','AH360','NX770','SC880'],tp:12,salvage:14,
    nodes:{NX770:[2,1,1],AH350:[1,0,2],KV091:[0,2,1]}}));
});
await p.goto('http://127.0.0.1:8100/battle.html',{waitUntil:'load',timeout:90000});
await p.waitForSelector('#auth.on',{timeout:30000}).catch(()=>{});
// 空 token 会被 /auth/me 判 401 → 直接进访客，不等表单
await p.evaluate(()=>{document.getElementById('auGuest')?.click();});
await p.waitForFunction('window.__ready===true',{timeout:180000});
await p.evaluate(()=>{const b=window.__battle;b.offline();b.quality(1.3,true,0);b.world.economy.ore[0]=4200;b.grantTP(6);b.selectIds([0,1,2,3,4,5,6,7]);b.focus(0,0,1250,0.72);});
await sleep(1800);
// 造船厂：先点一张卡，右下角出现型号属性
await p.evaluate(()=>{window.__battle.openDock();});
await sleep(400);
await p.evaluate(()=>{const c=document.querySelector('[data-m="AH360"]');c?.click();});
await sleep(900);
await p.screenshot({path:'../shots/23_shipyard.png'});
// 蓝图面板
await p.evaluate(()=>{window.__battle.openBP('NX770');});
await sleep(500);
await p.evaluate(()=>{const btn=document.querySelector('#bpDetail [data-n="0"]');btn?.click();});
await sleep(400);
await p.screenshot({path:'../shots/24_blueprint.png'});
console.log(await p.evaluate(()=>({tp:document.getElementById('bpTP').textContent,cards:document.querySelectorAll('.scard').length,spec:document.getElementById('tgName').textContent})));
await br.close();chrome.kill('SIGKILL');process.exit(0);
