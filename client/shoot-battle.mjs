import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const out = process.argv[2] ?? 'shots/05_battle.png';
const mode = process.argv[3] ?? 'overview';
const width = Number(process.argv[4] ?? 1440);
const height = Number(process.argv[5] ?? 900);
const port = 9337 + (mode.length % 5);

const chrome = spawn('chromium', [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--enable-unsafe-swiftshader',
  '--hide-scrollbars', `--remote-debugging-port=${port}`, `--window-size=${width},${height}`, 'about:blank',
], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(1500);

const browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${port}`, defaultViewport: { width, height } });
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('[page]', m.text()); });

const t0 = Date.now();
await page.goto(`http://127.0.0.1:8100/battle.html`, { waitUntil: 'load', timeout: 90000 });
await page.waitForFunction('window.__ready === true', { timeout: 120000, polling: 200 });
console.log('LOADED in', ((Date.now() - t0) / 1000).toFixed(1), 's');

await page.evaluate((m) => {
  const b = window.__battle;
  if (!b) return;
  if (m === 'overview') {
    b.focus(0, 0, 1580, 0.95);
    b.fastForward(11);
  } else if (m === 'combat') {
    b.fastForward(5);
    b.selectAll();
    const enemy = b.world.ships.find((s) => s.alive && s.x > 0);
    if (enemy) { b.orderAttack(enemy.id); b.inspect(enemy.id); }
    b.focus(-380, 0, 1150, 0.9);
    b.fastForward(5);
  } else if (m === 'formation') {
    b.fastForward(4);
    b.selectAll();
    b.setFormation('wedge');
    b.setStance('siege');
    const mine = b.world.ships.filter((s) => s.alive && s.x < 0);
    const cx = mine.reduce((a, s) => a + s.x, 0) / mine.length;
    b.focus(cx - 120, 0, 1200, 0.88);
    b.fastForward(10);
  } else if (m === 'ewar') {
    b.fastForward(6);
    const enemies = b.world.ships.filter((s) => s.alive && s.x > 0);
    const enemy = enemies[0];
    if (enemy) {
      b.inspect(enemy.id);
      b.selectAll();
      b.module('web');
      b.module('paint');
      b.module('ecm');
      b.module('logi');
    }
    b.focus(0, 0, 1650, 1.0);
    b.fastForward(7);
  } else if (m === 'drones') {
    b.fastForward(10);
    b.focus(430, 0, 980, 1.0);
    b.fastForward(3);
  } else if (m === 'economy') {
    b.offline();
    const f = b.world.fields[0];
    b.focus(f.x + 210, f.z + 120, 720, 1.05);
    b.selectMiners();
    b.fastForward(42);
  } else if (m === 'starmap') {
    b.fastForward(8);
    b.selectAll();
    b.openMap();
    setTimeout(() => {
      document.getElementById('starmap')?.dispatchEvent(
        new PointerEvent('pointermove', { clientX: 1120, clientY: 720, bubbles: true }));
    }, 60);
  } else if (m === 'warp') {
    b.fastForward(3);
    b.selectAll();
    b.offline();
    b.warp(-1450, -1100);
    b.fastForward(0.55);
    b.pause(true);
    b.focusSel(700, 0.55);
  } else if (m === 'carrier') {
    b.fastForward(2);
    const c = b.world.ships.find((s) => s.hull === 'carrier' && s.team === 0);
    if (c) b.focus(c.x, c.z, 820, 1.0);
    b.fastForward(3);
  } else if (m === 'stress') {
    b.stress(56);
    b.focus(0, 0, 3000, 1.1);
    b.fastForward(5);
  } else if (m === 'map') {
    b.focus(0, 0, 4200, 1.42);
    b.fastForward(4);
  } else if (m === 'closeup') {
    b.selectAll();
    const enemy = b.world.ships.find((s) => s.alive && s.x > 0);
    if (enemy) b.orderAttack(enemy.id);
    b.fastForward(12);
    b.focus(-520, 0, 900);
  }
}, mode);
await sleep(mode === 'combat' ? 900 : 1200);
// 验收图走高质量：超采样 + Bloom + 高模，单帧渲染慢但静态图只要好看
await page.evaluate(() => { const b = window.__battle; if (b?.quality) b.quality(1.45, true, 0); });
await sleep(2500);
const dbg = await page.evaluate(() => {
  const b = window.__battle;
  const ships = b.world.ships.slice(0, 3).map((s) => [s.id, Math.round(s.x), Math.round(s.z), s.alive]);
  return { ships, cam: b.cam ? b.cam() : null, stats: b.stats ? b.stats() : null };
});
console.log('DBG', JSON.stringify(dbg));
await page.screenshot({ path: out, type: 'png' });
const fps = await page.evaluate(() => (window.__fps ? window.__fps() : -1));
console.log('SHOT', out, (fs.statSync(out).size / 1024).toFixed(0) + 'KB', 'fps', fps);
await browser.disconnect();
chrome.kill('SIGKILL');
process.exit(0);
