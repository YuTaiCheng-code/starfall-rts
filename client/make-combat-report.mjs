import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve('../shots');            // 截图同目录
const BUNDLE = '/tmp/starfall-shared.mjs';

await build({
  entryPoints: ['../shared/src/index.ts'],
  bundle: true, format: 'esm', platform: 'node', target: 'node20',
  outfile: BUNDLE, logLevel: 'error',
});

const S = await import(BUNDLE);
const { HULLS, TURRET, SIGNATURE, HULL_WEAPON, World, Ship, hitChance, createCapacitor, rechargeRate, endurance } = S;

/* ---------- 1. 命中率 vs 角速度（四档炮塔打护卫舰） ---------- */
const curveA = [];
const dist = 3000;
const sig = SIGNATURE.frigate;
for (const size of ['small', 'medium', 'large', 'capital']) {
  const pts = [];
  for (let av = 0; av <= 1.2; av += 0.02) {
    pts.push([av, hitChance(TURRET[size], dist, av * dist, sig)]);
  }
  curveA.push({ size, pts });
}

/* ---------- 2. 命中率 vs 距离（大口径打巡洋舰） ---------- */
const curveB = [];
for (const [size, target] of [['large', 'cruiser'], ['capital', 'battlecruiser'], ['small', 'destroyer']]) {
  const pts = [];
  for (let d = 500; d <= 12000; d += 100) {
    pts.push([d, hitChance(TURRET[size], d, 120, SIGNATURE[target])]);
  }
  curveB.push({ size, target, pts });
}

/* ---------- 3. 电容：满功率开火 vs 停火 ---------- */
const hullKey = 'cruiser';
const h = HULLS[hullKey];
const turret = TURRET[HULL_WEAPON[hullKey]];
const drain = h.turrets * turret.capCost / turret.cycle;
const capCurve = { fire: [], idle: [], drain };
for (const mode of ['idle', 'fire']) {
  const c = createCapacitor(h.capacitor, h.capRecharge);
  const arr = [];
  for (let t = 0; t <= 180; t += 2) {
    arr.push([t, c.cap / c.capMax]);
    for (let k = 0; k < 2; k += 1 / 30) {
      c.cap = Math.min(c.capMax, c.cap + rechargeRate(c) / 30);
      if (mode === 'fire') c.cap = Math.max(0, c.cap - drain / 30);
    }
  }
  capCurve[mode] = arr;
}

/* ---------- 4. 三层伤害：战巡主炮压制巡洋舰 ---------- */
const w = new World(2024);
const bc = w.add(new Ship(0, 'battlecruiser', 0, 0));
const cr = w.add(new Ship(1, 'cruiser', 5000, 0));
bc.targetId = 1;
const layers = [];
for (let t = 0; t <= 70; t += 0.5) {
  layers.push([t, w.stats.shieldDamage, w.stats.armorDamage, w.stats.structureDamage, cr.shield, cr.armor, cr.structure]);
  for (let i = 0; i < 15; i++) w.tick();
}

/* ---------- 5. 汇总表 ---------- */
const table = [];
for (const key of ['frigate', 'destroyer', 'cruiser', 'battlecruiser', 'carrier']) {
  const p = HULLS[key];
  const tp = TURRET[HULL_WEAPON[key]];
  const dps = p.turrets * tp.damage / tp.cycle;
  const drainPerSec = p.turrets * tp.capCost / tp.cycle;
  const cap = createCapacitor(p.capacitor, p.capRecharge);
  const hold = endurance(cap, drainPerSec);
  const ehp = p.shield + p.armor + p.structure;
  table.push({
    key, label: p.label, turrets: p.turrets, size: HULL_WEAPON[key],
    dps: Math.round(dps), ehp: Math.round(ehp), capMax: Math.round(p.capacitor),
    hold: Math.round(hold), ttkCruiser: Math.round((HULLS.cruiser.shield + HULLS.cruiser.armor + HULLS.cruiser.structure) / dps),
  });
}

const data = { curveA, curveB, capCurve, layers, table, stats: w.stats, bcHp: [bc.shield, bc.armor, bc.structure], crHp: [cr.shield, cr.armor, cr.structure] };
fs.writeFileSync('/tmp/combat-data.json', JSON.stringify(data));

const tpl = fs.readFileSync('combat-report.html', 'utf8');
fs.writeFileSync('dist/combat.html', tpl.replace('/*DATA*/', JSON.stringify(data)));
console.log('report built', data.layers.at(-1), data.table[2]);
void OUT;
