import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

fs.rmSync('dist', { recursive: true, force: true });
fs.mkdirSync('dist', { recursive: true });
await build({
  entryPoints: { app: 'src/main.ts', battle: 'src/battle/battle.ts', networker: 'src/battle/net-worker.ts' },
  bundle: true,
  format: 'esm',
  target: 'es2020',
  outdir: 'dist',
  entryNames: '[name]',
  minify: false,
  sourcemap: false,
  loader: { '.glb': 'file' },
});
fs.copyFileSync('index.html', 'dist/index.html');
fs.copyFileSync('battle.html', 'dist/battle.html');
fs.copyFileSync('eve.html', 'dist/eve.html');
fs.copyFileSync('review-board.html', 'dist/review-board.html');
fs.cpSync('../assets/models/runtime', 'dist/assets/models/runtime', { recursive: true });
console.log('BUILD OK', fs.statSync('dist/app.js').size, fs.statSync('dist/battle.js').size);
