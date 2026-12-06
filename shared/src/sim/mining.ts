import { ECONOMY } from '../balance';
import type { Ship } from './ship';
import type { World } from './world';

export interface OreField {
  readonly id: number;
  x: number;
  z: number;
  /** 陨石带半径 */
  r: number;
  ore: number;
  total: number;
}

export interface Station {
  readonly team: number;
  x: number;
  z: number;
}

export interface Wreck {
  x: number;
  z: number;
  amount: number;
  ttl: number;
  team: number;
}

/**
 * 采矿循环：出港 → 到矿带 → 环绕采掘（矿带储量真实减少） → 回空间站卸货。
 * 全程只改 heading/相位，位移仍交给 Ship.step，保证和战斗单位同一套运动学。
 */
export function tickMining(world: World, dt: number): void {
  const ships = world.ships;
  for (const s of ships) {
    if (!s.alive || s.variant !== 'miner') continue;
    if (s.warpT > 0) continue;
    const station = world.stations[s.team];
    if (!station) continue;

    if (s.cargo >= ECONOMY.cargo && s.minePhase !== 'toStation') s.minePhase = 'toStation';

    if (s.minePhase === 'idle' || s.minePhase === 'toField') {
      if (s.minePhase === 'idle' || s.fieldId < 0) {
        s.fieldId = pickField(world, s);
        s.minePhase = 'toField';
      }
      const f = world.fields[s.fieldId];
      if (!f || f.ore <= 0) { s.fieldId = pickField(world, s); continue; }
      const dx = f.x - s.x;
      const dz = f.z - s.z;
      const d = Math.hypot(dx, dz);
      if (d > f.r * 0.9) {
        s.heading = Math.atan2(dz, dx);
        s.throttle = ECONOMY.minerSpeed;
        s.hasMove = false;
        continue;
      }
      s.minePhase = 'mining';
    }

    if (s.minePhase === 'mining') {
      const f = world.fields[s.fieldId];
      if (!f || f.ore <= 0) { s.minePhase = 'toStation'; continue; }
      // 环绕：切向 + 一点向心，视觉上是绕着陨石打转
      const dx = s.x - f.x;
      const dz = s.z - f.z;
      const d = Math.max(1, Math.hypot(dx, dz));
      const inward = Math.atan2(-dz, -dx);
      s.heading = inward;
      // 每艘驳船给不同的轨道半径与切向相位，否则整队叠成一个点
      const slot = s.id % 3;
      const orbitR = f.r * (0.62 + slot * 0.12);
      const tangent = Math.atan2(dz, dx) + Math.PI / 2;
      if (d > orbitR + 70) s.heading = inward;
      else if (d < orbitR - 70) s.heading = Math.atan2(dz, dx);
      else s.heading = tangent;
      s.throttle = ECONOMY.minerSpeed * 0.55;
      s.hasMove = false;
      const take = Math.min(ECONOMY.mineRate * dt, f.ore, ECONOMY.cargo - s.cargo);
      s.cargo += take;
      f.ore -= take;
      if (s.cargo >= ECONOMY.cargo) s.minePhase = 'toStation';
      continue;
    }

    // 返航卸货
    const dx = station.x - s.x;
    const dz = station.z - s.z;
    const d = Math.hypot(dx, dz);
    s.heading = Math.atan2(dz, dx);
    s.throttle = ECONOMY.minerSpeed;
    s.hasMove = false;
    if (d < ECONOMY.dockRange) {
      world.economy.ore[s.team] = (world.economy.ore[s.team] ?? 0) + s.cargo;
      world.economy.mined[s.team] = (world.economy.mined[s.team] ?? 0) + s.cargo;
      s.cargo = 0;
      s.minePhase = 'toField';
    }
  }

  for (const w of world.wrecks) {
    w.ttl -= dt;
    if (w.ttl <= 0) continue;
    for (const s of ships) {
      if (!s.alive || s.variant !== 'miner' || s.team !== w.team) continue;
      if (Math.hypot(s.x - w.x, s.z - w.z) > ECONOMY.pickupRange) continue;
      s.cargo += Math.min(w.amount, ECONOMY.cargo - s.cargo);
      w.amount = 0;
      w.ttl = 0;
      break;
    }
  }
  for (let i = world.wrecks.length - 1; i >= 0; i--) {
    const w = world.wrecks[i];
    if (w && (w.ttl <= 0 || w.amount <= 0)) world.wrecks.splice(i, 1);
  }
}

function pickField(world: World, s: Ship): number {
  let best = 0;
  let bestD = Infinity;
  for (const f of world.fields) {
    if (f.ore <= 0) continue;
    const d = Math.hypot(f.x - s.x, f.z - s.z);
    if (d < bestD) { bestD = d; best = f.id; }
  }
  return best;
}

/** 矿船被击毁：按比例把舱里的矿撒进太空，逼护航舰队来捡 */
export function dropCargo(world: World, s: Ship): void {
  if (s.variant !== 'miner' || s.cargo <= 0) return;
  world.wrecks.push({
    x: s.x, z: s.z, amount: s.cargo * ECONOMY.dropRatio,
    ttl: ECONOMY.wreckTtl, team: s.team,
  });
  s.cargo = 0;
}
