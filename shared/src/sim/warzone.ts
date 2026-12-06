import type { World } from './world';
import { Ship } from './ship';

/** 无尽战区：没有胜负结算，只有信标、私掠者和缓慢增长的后勤 */
export const WARZONE = {
  /** 母站被动矿产（每队每秒） */
  passiveOre: 0.55,
  /** 占领信标需要的持续存在秒数 */
  holdTime: 8,
  /** 信标半径 */
  radius: 320,
  /** 信标增益：跃迁 / 采矿 / 雷达 */
  warpBuff: 0.15,
  mineBuff: 0.20,
  radarBuff: 0.35,
  /** 私掠者（PVE）刷新：初始每片 2 队，每 90 秒补 1 队，上限 4 队 */
  pirateFleets: 2,
  pirateInterval: 90,
  pirateCap: 4,
} as const;

export type BeaconBuff = 'warp' | 'mine' | 'radar';

export interface Beacon {
  id: number;
  x: number;
  z: number;
  r: number;
  owner: -1 | 0 | 1;
  /** 当前争夺进度（-holdTime..holdTime） */
  progress: number;
}

export const BEACON_SITES: Array<[number, number, BeaconBuff, string]> = [
  [-1180, 980, 'warp', '跃迁信标'],
  [0, 0, 'mine', '采矿信标'],
  [1180, -980, 'radar', '雷达信标'],
];

export function spawnBeacons(): Beacon[] {
  return BEACON_SITES.map(([x, z], i) => ({ id: i, x, z, r: WARZONE.radius, owner: -1 as const, progress: 0 }));
}

export function beaconBuff(world: World, team: number, kind: BeaconBuff): number {
  const idx = BEACON_SITES.findIndex((b) => b[2] === kind);
  const b = idx >= 0 ? world.beacons[idx] : undefined;
  return b !== undefined && b.owner === team ? 1 : 0;
}

/** 每 tick：被动收入 + 信标争夺 + 私掠者索敌 */
export function tickWarzone(world: World, dt: number): void {
  for (const team of [0, 1]) {
    const rate = WARZONE.passiveOre * (1 + beaconBuff(world, team, 'mine') * WARZONE.mineBuff);
    world.economy.ore[team] = (world.economy.ore[team] ?? 0) + rate * dt;
  }
  for (const b of world.beacons) {
    let t0 = 0; let t1 = 0; let t2 = 0;
    for (const s of world.ships) {
      if (!s.alive || s.variant !== 'combat') continue;
      if (Math.hypot(s.x - b.x, s.z - b.z) > b.r) continue;
      if (s.team === 0) t0++; else if (s.team === 1) t1++; else t2++;
    }
    if (t2 > 0 && t0 === 0 && t1 === 0) continue;
    if (t0 > 0 && t1 === 0) b.progress = Math.min(WARZONE.holdTime, b.progress + dt);
    else if (t1 > 0 && t0 === 0) b.progress = Math.max(-WARZONE.holdTime, b.progress - dt);
    else if (t0 === 0 && t1 === 0) b.progress *= 0.985;
    if (b.progress >= WARZONE.holdTime) b.owner = 0;
    if (b.progress <= -WARZONE.holdTime) b.owner = 1;
    if (b.owner === 0 && b.progress < 0) b.owner = -1;
    if (b.owner === 1 && b.progress > 0) b.owner = -1;
  }
}

/** 私掠者：一支 3 舰的小队，专挑落单矿船和护卫舰，逼玩家分兵护航 */
export function spawnPirateFleet(world: World, n: number): Ship[] {
  const rng = world.rng;
  const side = n % 2 === 0 ? 1 : -1;
  const bx = side * (2200 + rng() * 300);
  const bz = (rng() * 2 - 1) * 1400;
  const out: Ship[] = [];
  const hulls: Array<['frigate' | 'destroyer', 'AH350' | 'AH360' | 'KV091']> = [
    ['frigate', 'AH350'], ['frigate', 'AH360'], ['destroyer', 'KV091'],
  ];
  for (const [hull, model] of hulls) {
    const s = new Ship(world.ships.length, hull, bx + (rng() * 2 - 1) * 90, bz + (rng() * 2 - 1) * 90,
      side > 0 ? Math.PI : 0, 'combat', 2, model);
    world.add(s);
    out.push(s);
  }
  return out;
}

/** 私掠者索敌：3 秒一次挑最近的商船/落单舰，没有目标就回到矿带巡逻 */
export function pirateAI(world: World, dt: number): void {
  world.pirateTimer += dt;
  if (world.pirateTimer < 3) return;
  world.pirateTimer = 0;
  for (const p of world.ships) {
    if (!p.alive || p.team !== 2) continue;
    let best: Ship | null = null; let bestD = Infinity;
    for (const s of world.ships) {
      if (!s.alive || s.team === 2) continue;
      const d = (s.x - p.x) ** 2 + (s.z - p.z) ** 2;
      const bias = s.variant === 'miner' ? 0.5 : 1;
      if (d * bias < bestD) { bestD = d * bias; best = s; }
    }
    // 空间站 900m 内是安全区：私掠者不去蹲站，否则玩家一登录就被 NPC 堵门
    const st = world.stations[0];
    const safe = !!best && !!st && Math.hypot(best.x - st.x, best.z - st.z) < 900;
    if (best && !safe && bestD < 2600 ** 2) {
      p.targetId = best.id;
      p.hasMove = true;
      p.moveX = best.x; p.moveZ = best.z; p.throttle = 1;
    }
  }
}
