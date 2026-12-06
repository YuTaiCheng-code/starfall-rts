import { DRONES, MODEL_ORDER, MODELS, type DroneKind } from '../balance';
import { Drone } from '../sim/drones';
import { Ship } from '../sim/ship';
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
      Math.round((s.shield / s.shieldMax) * 100),
      Math.round((s.armor / s.armorMax) * 100),
      Math.round((s.structure / s.structureMax) * 100),
      Math.round(s.capPercent * 100),
      s.targetId,
      e,
      s.docked ? 1 : 0,
      s.weaponsOn ? 1 : 0,
      s.lockedTarget,
      Math.round((s.cargo / Math.max(1, s.cargoMax)) * 100),
      s.mining ? 1 : 0,
      ['stop', 'approach', 'orbit', 'keep'].indexOf(s.flightMode),
      MODEL_ORDER.indexOf(s.modelId),
      s.team,
      Math.min(1, s.lockTimer / 1.6),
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
    s.shield = ((rec[5] as number) / 100) * s.shieldMax;
    s.armor = ((rec[6] as number) / 100) * s.armorMax;
    s.structure = ((rec[7] as number) / 100) * s.structureMax;
    s.cap.cap = ((rec[8] as number) / 100) * s.cap.capMax;
    s.targetId = rec[9] as number;
    s.docked = rec[11] === 1;
    s.weaponsOn = rec[12] === 1;
    s.lockedTarget = (rec[13] as number) ?? -1;
    const cargoPct = (rec[14] as number) ?? 0;
    s.cargo = (cargoPct / 100) * s.cargoMax;
    s.mining = rec[15] === 1;
    s.flightMode = (['stop', 'approach', 'orbit', 'keep'] as const)[(rec[16] as number) ?? 0] ?? 'stop';
    s.lockTimer = ((rec[19] as number) ?? 0) * 1.6;
    if (s.lockedTarget >= 0 && s.lockTarget < 0) s.lockTarget = s.lockedTarget;
    const bits = rec[10] as number;
    s.ewar.webbed = bits & 1 ? 1 : 0;
    s.ewar.painted = bits & 2 ? 1 : 0;
    s.ewar.jammed = bits & 4 ? 1 : 0;
  }
  // 联机：客户端可能是空世界，按记录里的型号/队伍补建舰船
  for (const rec of snap.ships) {
    const id = rec[0] as number;
    if (world.ships[id]) continue;
    const model = MODEL_ORDER[(rec[17] as number) ?? 0] ?? 'AH350';
    const hull = MODELS[model].hull;
    const team = (rec[18] as number) ?? 0;
    const s = new Ship(id, hull, rec[1] as number, rec[2] as number, 0, 'combat', team, model);
    s.manual = team === 0;
    while (world.ships.length < id) {
      const ghost = new Ship(world.ships.length, 'frigate', 0, 0, 0, 'combat', team, 'AH350');
      ghost.alive = false;
      world.ships.push(ghost);
    }
    if (world.ships.length === id) world.ships.push(s); else world.ships[id] = s;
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
