import { DRONES, type DroneKind } from '../balance';
import { applyDamage, createBreakdown } from '../combat/damage';
import type { Ship } from './ship';

export interface DroneShot {
  x1: number; z1: number; x2: number; z2: number; hit: boolean;
}

const EVENT_CAP = 160;

export class Drone {
  readonly id: number;
  readonly ownerId: number;
  readonly team: number;
  readonly kind: DroneKind;
  x: number;
  z: number;
  heading = 0;
  hp: number;
  alive = true;
  targetId = -1;
  timer = 0;
  /** 环绕目标的相位，避免整个中队挤成一个点 */
  slot = 0;

  constructor(id: number, ownerId: number, team: number, kind: DroneKind, x: number, z: number) {
    this.id = id;
    this.ownerId = ownerId;
    this.team = team;
    this.kind = kind;
    this.x = x;
    this.z = z;
    this.hp = DRONES[kind].hp;
  }
}

/**
 * 舰载机/无人机中队：完全独立于舰船的轻量实体，30Hz 自己寻的、自己开火。
 * 拦截机抓小船，轰炸机啃大船，后勤无人机给受伤友舰回盾（比后勤舰便宜、但更脆）。
 */
export class DroneFleet {
  readonly drones: Drone[] = [];
  readonly events: DroneShot[] = Array.from({ length: EVENT_CAP }, () => ({ x1: 0, z1: 0, x2: 0, z2: 0, hit: false }));
  eventCount = 0;
  private nextId = 0;
  private readonly bd = createBreakdown();

  /** 给一艘航母放一个中队（默认 4 拦截机 + 2 轰炸机） */
  spawnSquadron(owner: Ship): number {
    const n = DRONES.squadron.interceptor + DRONES.squadron.bomber;
    for (let i = 0; i < n; i++) {
      const kind: DroneKind = i < DRONES.squadron.interceptor ? 'interceptor' : 'bomber';
      const a = (i / n) * Math.PI * 2;
      const dr = new Drone(
        this.nextId++, owner.id, owner.team, kind,
        owner.x + Math.cos(a) * 60, owner.z + Math.sin(a) * 60,
      );
      dr.slot = a;
      this.drones.push(dr);
    }
    return n;
  }

  spawnLogiWing(owner: Ship, count = 3): number {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      this.drones.push(new Drone(
        this.nextId++, owner.id, owner.team, 'logi',
        owner.x + Math.cos(a) * 50, owner.z + Math.sin(a) * 50,
      ));
    }
    return count;
  }

  aliveCount(): number {
    let n = 0;
    for (const d of this.drones) if (d.alive) n++;
    return n;
  }

  aliveOf(ownerId: number): number {
    let n = 0;
    for (const d of this.drones) if (d.alive && d.ownerId === ownerId) n++;
    return n;
  }

  private pickTarget(d: Drone, ships: Ship[]): number {
    let best = -1;
    let bestScore = Infinity;
    if (d.kind === 'logi') {
      for (const s of ships) {
        if (!s.alive || s.team !== d.team) continue;
        const score = Math.min(s.shield / s.profile.shield, (s.armor + s.structure) / (s.profile.armor + s.profile.structure));
        if (score < bestScore) { bestScore = score; best = s.id; }
      }
      return best;
    }
    for (const s of ships) {
      if (!s.alive || s.team === d.team) continue;
      // 轰炸机优先大船，拦截机优先最近的
      const dist = Math.hypot(s.x - d.x, s.z - d.z);
      const score = d.kind === 'bomber' ? dist - s.profile.length * 6 : dist;
      if (score < bestScore) { bestScore = score; best = s.id; }
    }
    return best;
  }

  /** 推进全部无人机；返回本 tick 新增击杀数 */
  tick(dt: number, ships: Ship[], now: number): number {
    this.eventCount = 0;
    let kills = 0;
    for (const d of this.drones) {
      if (!d.alive) continue;
      const owner = ships[d.ownerId];
      if (!owner || !owner.alive) { d.alive = false; continue; }
      const prof = DRONES[d.kind];
      let t = d.targetId >= 0 ? ships[d.targetId] : undefined;
      if (!t || !t.alive || (d.kind === 'logi' ? t.team !== d.team : t.team === d.team)) {
        d.targetId = this.pickTarget(d, ships);
        t = d.targetId >= 0 ? ships[d.targetId] : undefined;
      }
      if (!t) {
        // 无目标：贴着母舰待命
        const dx = owner.x - d.x;
        const dz = owner.z - d.z;
        const len = Math.hypot(dx, dz);
        if (len > 80) {
          d.heading = Math.atan2(dz, dx);
          d.x += Math.cos(d.heading) * prof.speed * 0.35 * dt;
          d.z += Math.sin(d.heading) * prof.speed * 0.35 * dt;
        }
        continue;
      }

      const dx = t.x - d.x;
      const dz = t.z - d.z;
      const len = Math.hypot(dx, dz);
      if (len > prof.range) {
        d.heading = Math.atan2(dz, dx);
        const step = prof.speed * dt;
        d.x += Math.cos(d.heading) * step;
        d.z += Math.sin(d.heading) * step;
      } else {
        // 进入射程后绕着目标盘旋，每架占一个相位，形成明显的机群
        const r = prof.range * 0.62;
        const ax = t.x + Math.cos(d.slot + now * 0.35) * r;
        const az = t.z + Math.sin(d.slot + now * 0.35) * r;
        const ox = ax - d.x;
        const oz = az - d.z;
        const olen = Math.hypot(ox, oz);
        if (olen > 10) {
          d.heading = Math.atan2(oz, ox);
          const step = prof.speed * 0.6 * dt;
          d.x += Math.cos(d.heading) * Math.min(step, olen);
          d.z += Math.sin(d.heading) * Math.min(step, olen);
        } else {
          d.heading = Math.atan2(dz, dx);
        }
      }

      d.timer -= dt;
      if (d.timer > 0 || len > prof.range) continue;
      d.timer = d.kind === 'logi' ? DRONES.logi.cycle : d.kind === 'bomber' ? DRONES.bomber.cycle : DRONES.interceptor.cycle;

      if (d.kind === 'logi') {
        const heal = DRONES.logi.heal;
        t.shield = Math.min(t.profile.shield, t.shield + heal);
        t.armor = Math.min(t.profile.armor, t.armor + heal * 0.6);
        this.emit(d, t, true);
        continue;
      }

      const hit = Math.random() < (d.kind === 'bomber' ? 0.72 : 0.88);
      this.emit(d, t, hit);
      if (!hit) continue;

      const dmg = d.kind === 'bomber' ? DRONES.bomber.damage : DRONES.interceptor.damage;
      applyDamage(t, dmg, d.kind === 'bomber' ? 'explosive' : 'kinetic', now, this.bd);
      if (t.isDead && t.alive) { t.alive = false; t.targetId = -1; kills++; }
    }
    return kills;
  }

  private emit(d: Drone, t: Ship, hit: boolean): void {
    if (this.eventCount >= EVENT_CAP) return;
    const e = this.events[this.eventCount];
    if (!e) return;
    e.x1 = d.x; e.z1 = d.z; e.x2 = t.x; e.z2 = t.z; e.hit = hit;
    this.eventCount++;
  }
}
