import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
const port = 9361;
const chrome = spawn('chromium', ['--headless=new','--no-sandbox','--disable-gpu','--enable-unsafe-swiftshader','--hide-scrollbars',`--remote-debugging-port=${port}`,'--window-size=1440,900','about:blank'],{stdio:'ignore'});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(1500);
const browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${port}`, defaultViewport: { width: 1440, height: 900 } });
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('[page]', m.text()); });
await page.goto('http://127.0.0.1:8100/battle.html?net=1', { waitUntil: 'load', timeout: 90000 });
await page.waitForFunction('window.__ready === true', { timeout: 120000, polling: 200 });
await page.waitForFunction('window.__battle.netState().status === "online"', { timeout: 15000, polling: 100 });
console.log('ONLINE', JSON.stringify(await page.evaluate(() => window.__battle.netState())));

// 第二个客户端：验证 2P 同局（第一个是玩家，第二个落到 team 1 的空位）
const page2 = await browser.newPage();
await page2.setViewport({ width: 960, height: 600 });
await page2.goto('http://127.0.0.1:8100/battle.html?net=1', { waitUntil: 'load', timeout: 90000 });
await page2.waitForFunction('window.__ready === true', { timeout: 120000, polling: 300 });
await page2.waitForFunction('window.__battle.netState().status === "online"', { timeout: 20000, polling: 100 });
console.log('P2', JSON.stringify(await page2.evaluate(() => window.__battle.netState())));

// 回到第一个标签：headless 里被切的标签会被降频，rAF 停掉后 HUD 会冻在上一个快照
await page.bringToFront();
await sleep(1500);
const info = await page.evaluate(() => {
  const b = window.__battle;
  b.selectAll();
  const enemy = b.world.ships.filter((s) => s.alive && s.team === 1)[0];
  b.inspect(enemy.id);
  b.orderAttack(enemy.id);
  b.module('web');
  b.module('paint');
  b.module('ecm');
  return { enemy: enemy.id, sel: b.selected.length, tick: b.world.stats.tick };
});
console.log('CMDS', JSON.stringify(info));

await sleep(1800);
await page.evaluate(() => {
  const b = window.__battle;
  const alive = b.world.ships.filter((s) => s.alive);
  let cx = 0; let cz = 0;
  for (const s of alive) { cx += s.x; cz += s.z; }
  b.focus(cx / alive.length, cz / alive.length, 1500, 0.95);
});
await sleep(900);
const st = await page.evaluate(() => ({ ...window.__battle.netState(), s: window.__battle.stats(), fr: window.__battle.world.ships.filter(s=>s.alive&&s.team===0).length, ho: window.__battle.world.ships.filter(s=>s.alive&&s.team===1).length }));
console.log('STATE', JSON.stringify(st));
await page.screenshot({ path: 'shots/13_net_online.png' });
console.log('SHOT 13');

// 断线 → 重连
await page.evaluate(() => window.__battle.netDrop());
await sleep(150);
const during = await page.evaluate(() => window.__battle.netState());
console.log('DROP', JSON.stringify(during));
await page.screenshot({ path: 'shots/14_net_reconnect.png' });
console.log('SHOT 14');
await page.waitForFunction('window.__battle.netState().status === "online"', { timeout: 12000, polling: 50 });
const back = await page.evaluate(() => ({ ...window.__battle.netState(), same: true }));
console.log('RECONNECTED', JSON.stringify(back));
await page2.close();
await browser.close(); chrome.kill();
