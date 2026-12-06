import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';

const port = 9611;
const chrome = spawn('chromium', [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--enable-unsafe-swiftshader',
  `--remote-debugging-port=${port}`, '--user-data-dir=/tmp/cr-test', '--window-size=1440,900', 'about:blank',
], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(3000);
const browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${port}`, defaultViewport: { width: 1440, height: 900 } });
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('ERR', e.message));
await page.goto('http://127.0.0.1:8100/battle.html', { waitUntil: 'load' });
await page.waitForFunction('window.__ready === true', { timeout: 90000 });
await page.evaluate(() => window.__battle.focus(0, 0, 1600, 1.0));
await sleep(1200);

const out = {};

// 1) 框选：从左上拖到右下
await page.mouse.move(40, 260);
await page.mouse.down();
await page.mouse.move(700, 820, { steps: 8 });
await page.mouse.up();
out.afterDrag = await page.evaluate(() => window.__battle.selected.length);

// 2) 右键地面下达移动
await page.mouse.click(760, 500, { button: 'right' });
out.moveOrders = await page.evaluate(() => window.__battle.world.ships.filter((s) => s.x < 0 && s.hasMove).length);

// 3) 键盘阵型/姿态
await page.keyboard.press('3');
await page.keyboard.press('w');
out.formation = await page.evaluate(() => document.querySelector('.ob[data-f].on')?.dataset.f);
out.stance = await page.evaluate(() => document.querySelector('.ob[data-s].on')?.dataset.s);

// 4) 集火最近敌舰
await page.keyboard.press('f');
out.targets = await page.evaluate(() => {
  const t = window.__battle.world.ships.filter((s) => s.x < 0).map((s) => s.targetId);
  return [...new Set(t)];
});

const stats = await page.evaluate(() => window.__battle.stats());
console.log(JSON.stringify({ ...out, stats }, null, 0));
await browser.disconnect();
chrome.kill('SIGKILL');
process.exit(0);
