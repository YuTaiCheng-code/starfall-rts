import { DRONES, type DroneKind } from '../balance';
import { Drone } from '../sim/drones';
import type { Ship } from '../sim/ship';
import type { World } from '../sim/world';
import type { ShipRec } from './protocol';

export interface Snap {
  tick: number;
  ships: ShipRec[];
  drones: number[][];
  ev: number[][];
  fr: number;
  ho: number;
  /** [fieldId, 剩余矿量] */
  fields?: number[][];
  /** [x, z, amount] */
  wrecks?: number[][];
  /** 双方已入库的矿 */
  ore?: number[];
}

const KIND_ORDER: DroneKind[] = ['interceptor', 'bomber', 'logi'];

/** 服务器 → 客户端：只传"看得见"的状态，不传内部计时器 */
export function encode(world: World): Snap {
  const ships: ShipRec[] = [];
  let fr = 0;
  let ho = 0;
  for (const s of world.ships) {
    if (s.alive) { if (s.team === 0) fr++; else ho++; }
    const e = (s.ewar.webbed > 0 ? 1 : 0) | (s.ewar.painted > 0 ? 2 : 0) | (s.ewar.jammed > 0 ? 4 : 0);
    ships.push([
      s.id,
      Math.round(s.x), Math.round(s.z), Math.round(s.heading * 1000),
      s.alive ? 1 : 0,
      Math.round((s.shield / s.profile.shield) * 100),
      Math.round((s.armor / s.profile.armor) * 100),
      Math.round((s.structure / s.profile.structure) * 100),
      Math.round(s.capPercent * 100),
      s.targetId,
      e,
    ]);
  }
  const drones: number[][] = [];
  for (const d of world.drones.drones) {
    if (!d.alive) continue;
    drones.push([KIND_ORDER.indexOf(d.kind), d.team, Math.round(d.x), Math.round(d.z), Math.round(d.heading * 1000)]);
  }
  const fields: number[][] = world.fields.map((f) => [f.id, Math.round(f.ore)]);
  const wrecks: number[][] = world.wrecks.map((w) => [Math.round(w.x), Math.round(w.z), Math.round(w.amount)]);
  const ev: number[][] = [];
  for (let i = 0; i < world.eventCount; i++) {
    const e = world.events[i];
    if (e) ev.push([e.fromId, e.toId, e.hit ? 1 : 0]);
  }
  return {
    tick: world.stats.tick, ships, drones, ev, fr, ho,
    fields, wrecks, ore: [world.economy.ore[0]!, world.economy.ore[1]!],
  };
}

/** 客户端：把快照写进本地世界（渲染层直接读这些字段） */
export function apply(world: World, snap: Snap): void {
  for (const rec of snap.ships) {
    const s: Ship | undefined = world.ships[rec[0] as number];
    if (!s) continue;
    s.x = rec[1] as number;
    s.z = rec[2] as number;
    s.heading = (rec[3] as number) / 1000;
    s.alive = rec[4] === 1;
    s.shield = ((rec[5] as number) / 100) * s.profile.shield;
    s.armor = ((rec[6] as number) / 100) * s.profile.armor;
    s.structure = ((rec[7] as number) / 100) * s.profile.structure;
    s.cap.cap = ((rec[8] as number) / 100) * s.cap.capMax;
    s.targetId = rec[9] as number;
    s.warpT = rec[11] === 1 ? 1 : 0;
    const cargoPct = (rec[12] as number) ?? 0;
    s.cargo = (cargoPct / 100) * 240;
    const bits = rec[10] as number;
    s.ewar.webbed = bits & 1 ? 1 : 0;
    s.ewar.painted = bits & 2 ? 1 : 0;
    s.ewar.jammed = bits & 4 ? 1 : 0;
  }
  world.stats.tick = snap.tick;
  if (snap.ore) { world.economy.ore[0] = snap.ore[0] ?? 0; world.economy.ore[1] = snap.ore[1] ?? 1; }
  if (snap.fields) for (const f of snap.fields) { const rec = world.fields[f[0] as number]; if (rec) rec.ore = f[1] as number; }
  if (snap.wrecks) {
    world.wrecks.length = 0;
    for (const w of snap.wrecks) world.wrecks.push({ x: w[0] as number, z: w[1] as number, amount: w[2] as number, ttl: 120, team: 0 });
  }
  world.eventCount = 0;
  syncDrones(world, snap.drones);
}

function syncDrones(world: World, rows: number[][]): void {
  const fleet = world.drones;
  let i = 0;
  for (; i < rows.length; i++) {
    const r = rows[i] as number[];
    const kind = KIND_ORDER[r[0] as number] ?? 'interceptor';
    let d = fleet.drones[i];
    if (!d || d.kind !== kind) {
      d = new Drone(i, i, r[1] as number, kind, r[2] as number, r[3] as number);
      fleet.drones[i] = d;
    }
    d.alive = true;
    d.x = r[2] as number;
    d.z = r[3] as number;
    d.heading = (r[4] as number) / 1000;
    d.hp = DRONES[kind].hp;
  }
  for (; i < fleet.drones.length; i++) {
    const d = fleet.drones[i];
    if (d) d.alive = false;
  }
}
