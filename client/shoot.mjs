import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const shot = process.argv[2] ?? 'lineup';
const width = Number(process.argv[3] ?? 1440);
const height = Number(process.argv[4] ?? 900);
const out = process.argv[5] ?? `../shots/${shot}.png`;
const port = 9333;

const chrome = spawn('chromium', [
  '--headless=new',
  '--no-sandbox',
  '--disable-gpu',
  '--enable-unsafe-swiftshader',
  '--hide-scrollbars',
  `--remote-debugging-port=${port}`,
  `--window-size=${width},${height}`,
  'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(1500);

const browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${port}`, defaultViewport: { width, height } });
const page = await browser.newPage();
page.on('console', (m) => { if (m.type() === 'error') console.log('[page]', m.text()); });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto(`http://localhost:8100/?shot=${shot}`, { waitUntil: 'load', timeout: 60000 });
await page.waitForFunction('window.__ready === true', { timeout: 180000, polling: 500 });
await sleep(700);
await page.screenshot({ path: out, type: 'png' });
console.log('SHOT', out, fs.statSync(out).size);
await browser.disconnect();
chrome.kill('SIGKILL');
process.exit(0);
