import { build } from 'esbuild';
await build({ entryPoints:['../shared/src/index.ts'], bundle:true, format:'esm', platform:'node', outfile:'/tmp/sa.mjs', logLevel:'error' });
const S = await import('/tmp/sa.mjs?t=' + Date.now());
const w = new S.World(1);
for (let i=0;i<40;i++) w.add(new S.Ship(i, ['frigate','destroyer','cruiser','battlecruiser','carrier'][i%5], i*300, (i%2)*400));
for (let i=0;i<40;i++) w.ships[i].targetId = (i+1)%40;
for (let k=0;k<3000;k++) w.tick();
for (let k=0;k<3000;k++) w.tick();
global.gc && global.gc();
const h0 = process.memoryUsage().heapUsed;
const t0 = process.hrtime.bigint();
for (let k=0;k<30000;k++) w.tick();
const t1 = process.hrtime.bigint();
global.gc && global.gc();
const h1 = process.memoryUsage().heapUsed;
const h2 = process.memoryUsage().heapUsed;
console.log(JSON.stringify({
  ticks: 30000, ships: 40,
  ms: Number(t1-t0)/1e6,
  usPerTick: Number(t1-t0)/1e3/30000,
  heapDeltaKB: Math.round((h1-h0)/1024),
  heapDelta2KB: Math.round((h2-h1)/1024),
  stats: { shots: w.stats.shots, hits: w.stats.hits, kills: w.stats.kills }
}));
