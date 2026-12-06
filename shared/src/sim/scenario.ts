import type { HullClass, ModelId } from '../balance';
import { mulberry32, type Rng } from '../rng';
import { Ship } from './ship';
import type { World } from './world';
import { spawnPirateFleet } from './warzone';

/** 一方的编队摆位：旗舰居中，重舰在中列，护卫舰在外翼（相对 base 的偏移） */
const LAYOUT: Array<[HullClass, number, number, ModelId]> = [
  ['battlecruiser', 0, 0, 'DR500'],
  ['cruiser', 0, -235, 'NX770'],
  ['cruiser', 0, 235, 'NX780'],
  ['carrier', -165, -60, 'SC880'],
  ['destroyer', -170, -330, 'KV091'],
  ['destroyer', -170, 300, 'KV095'],
  ['destroyer', -285, 120, 'KV091'],
  ['frigate', -300, -390, 'AH350'],
  ['frigate', -300, -180, 'AH360'],
  ['frigate', -300, 180, 'AH370'],
  ['frigate', -300, 390, 'AH350'],
  ['cruiser', -285, -60, 'NX770'],
];

/** 每边一艘后勤型护卫舰（同一船体，只带传电/传甲/传盾） */
export const LOGI_OFFSET = 430;
export const LOGI_Z = -760;

export const SIDE_BASE = 880;

export function spawnSide(world: World, baseX: number, team: 0 | 1, rng: Rng): Ship[] {
  const dir = team === 0 ? 1 : -1;
  const heading = team === 0 ? 0 : Math.PI;
  const out: Ship[] = [];
  for (const [hull, dx, dz, model] of LAYOUT) {
    const x = baseX + dx * dir;
    const z = dz + (rng() * 40 - 20);
    const s = world.add(new Ship(world.ships.length, hull, x, z, heading, 'combat', team, model));
    out.push(s);
  }
  out.push(world.add(new Ship(world.ships.length, 'frigate', baseX - LOGI_OFFSET * dir, LOGI_Z, heading, 'logi', team)));
  return out;
}

/**
 * 确定性开局：服务端与客户端用同一份摆位表 + 同一 seed，
 * 这样两边的舰船 id / 船体 / 坐标完全一致，快照按 id 对号入座即可。
 */
export const ORE_FIELDS = [
  { x: -1680, z: -1260, r: 420, total: 9000 },
  { x: 1680, z: 1260, r: 450, total: 12000 },
];

export const STATIONS = [
  { team: 0, x: -880, z: -760 },
  { team: 1, x: 880, z: 760 },
];

/** 每边 3 艘采矿驳船，开局贴着母站，等玩家右键矿带 */
export function spawnMiners(world: World, team: 0 | 1): Ship[] {
  const st = STATIONS[team]!;
  const dir = team === 0 ? 1 : -1;
  const out: Ship[] = [];
  for (let i = 0; i < 3; i++) {
    const s = world.add(new Ship(
      world.ships.length, 'frigate', st.x - dir * (90 + i * 55), st.z + (i - 1) * 70,
      team === 0 ? 0 : Math.PI, 'miner', team,
    ));
    out.push(s);
  }
  return out;
}

export function spawnScenario(world: World, seed = 7): void {
  const rng = mulberry32(seed);
  spawnSide(world, -SIDE_BASE, 0, rng);
  spawnSide(world, SIDE_BASE, 1, rng);
  for (const st of STATIONS) {
    world.stations[st.team] = { team: st.team, x: st.x, z: st.z };
  }
  ORE_FIELDS.forEach((f, i) => {
    world.fields.push({ id: i, x: f.x, z: f.z, r: f.r, ore: f.total, total: f.total });
  });
  spawnMiners(world, 0);
  spawnMiners(world, 1);
  // 星际公约母舰：永久无敌，站在母站旁；双方各一艘，体积/护盾由客户端视觉层放大
  for (const st of STATIONS) {
    const m = new Ship(world.ships.length, 'carrier',
      st.x + (st.team === 0 ? 260 : -260), st.z + (st.team === 0 ? 120 : -120),
      st.team === 0 ? 0 : Math.PI, 'combat', st.team, 'SC880');
    m.invulnerable = true;
    m.throttle = 0;
    m.hasMove = false;
    world.add(m);
  }
  // PVE 私掠者：开局两片区域各一队，之后每 90 秒补充
  for (let i = 0; i < 2; i++) spawnPirateFleet(world, i);
}
