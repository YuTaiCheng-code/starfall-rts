import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const W = 1440; const H = 900;
const dir = '../shots/gif';
fs.mkdirSync(dir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn('chromium', ['--headless=new', '--no-sandbox', '--disable-gpu', '--enable-unsafe-swiftshader',
  '--disable-background-timer-throttling', '--remote-debugging-port=9410', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
await sleep(1500);
const br = await puppeteer.connect({ browserURL: 'http://127.0.0.1:9410', defaultViewport: { width: W, height: H } });
const p = await br.newPage();
p.on('pageerror', (e) => console.log('[err]', e.message));
await p.goto('http://127.0.0.1:8100/battle.html', { waitUntil: 'load', timeout: 90000 });
await p.waitForFunction('window.__ready===true', { timeout: 160000 });
await p.evaluate(() => { const b = window.__battle; b.quality(0.55, false, 2); b.proxy(false, 2400); });

let n = 0;
const snap = async (tag) => {
  const f = `${dir}/${String(n).padStart(2, '0')}_${tag}.png`;
  await p.screenshot({ path: f, type: 'png' });
  n++;
};

// 1) 13v13 混战：全选集火 + 楔形阵
await p.evaluate(() => {
  const b = window.__battle; b.offline();
  b.selectAll(); b.setFormation('wedge');
  const e = b.world.ships.find((s) => s.alive && s.x > 0);
  if (e) b.orderAttack(e.id);
  b.fastForward(4);
  b.focusSel(980, 0.72);
});
await sleep(600);
for (let i = 0; i < 6; i++) { await snap('combat'); await sleep(140); }

// 2) 采矿：矿船环绕 + 激光
await p.evaluate(() => {
  const b = window.__battle; const f = b.world.fields[0];
  b.selectMiners();
  for (const s of b.world.ships) if (s.variant === 'miner' && s.team === 0) { s.minePhase = 'mining'; s.fieldId = 0; s.cargo = 90; }
  b.focus(f.x, f.z, 1000, 1.15);
  b.fastForward(1.2);
});
await sleep(500);
for (let i = 0; i < 5; i++) { await snap('mining'); await sleep(140); }

// 3) 星图
await p.evaluate(() => {
  const b = window.__battle; b.selectAll(); b.openMap();
  setTimeout(() => document.getElementById('starmap')?.dispatchEvent(
    new PointerEvent('pointermove', { clientX: 1120, clientY: 700, bubbles: true })), 60);
});
await sleep(500);
for (let i = 0; i < 4; i++) { await snap('starmap'); await sleep(160); }

// 4) 跃迁
await p.evaluate(() => {
  const b = window.__battle; b.openMap();
  b.focus(0, 0, 1500, 0.6);
  b.warp(-1350, -1050);
  b.fastForward(0.5);
  b.focusSel(820, 0.55);
});
await sleep(400);
for (let i = 0; i < 6; i++) { await snap('warp'); await sleep(160); }

console.log('FRAMES', n);
await br.close(); chrome.kill('SIGKILL');
process.exit(0);
