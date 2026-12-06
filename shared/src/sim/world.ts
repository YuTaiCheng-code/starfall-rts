import { TICK_HZ } from '../balance';
import { applyDamage, createBreakdown, effectiveHp } from '../combat/damage';
import { hitChance, transversalOf, damageQuality } from '../combat/tracking';
import { mulberry32, type Rng } from '../rng';
import { DRONES, ECONOMY } from '../balance';
import { Ship } from './ship';
import { tickModules } from './modules';
import { DroneFleet } from './drones';
import { tickWarzone, pirateAI, spawnBeacons, spawnPirateFleet, WARZONE, type Beacon } from './warzone';
import { dropCargo, tickMining, type OreField, type Station, type Wreck } from './mining';

/** 开火事件（预分配环形池，供客户端画弹道；不在 tick 里 new） */
export interface ShotEvent {
  fromId: number;
  toId: number;
  hit: boolean;
  /** 1 = 命中，0 = 未命中；客户端按它决定弹道颜色/透明度 */
  quality: number;
}

const EVENT_CAP = 512;

export interface BattleStats {
  tick: number;
  shots: number;
  hits: number;
  /** 结构层被击穿（击毁）数量 */
  kills: number;
  damage: number;
  /** 每层实际扣掉的血量，用于战报"打穿了几层" */
  shieldDamage: number;
  armorDamage: number;
  structureDamage: number;
  capStarvedTicks: number;
}

/**
 * 权威世界：固定步长 30Hz，单线程、无分配、确定性。
 * 客户端只发送指令（目标、航向、姿态），服务器按 tick 推进并把结果广播回去。
 */
export class World {
  readonly ships: Ship[] = [];
  readonly stats: BattleStats = {
    tick: 0, shots: 0, hits: 0, kills: 0, damage: 0,
    shieldDamage: 0, armorDamage: 0, structureDamage: 0, capStarvedTicks: 0,
  };
  rng: Rng;
  now = 0;
  /** 舰载机/无人机中队（与舰船同一 tick 推进） */
  readonly drones = new DroneFleet();
  /** 矿带、空间站与掉落的资源残骸 */
  readonly fields: OreField[] = [];
  readonly stations: Station[] = [];
  readonly wrecks: Wreck[] = [];
  readonly economy = { ore: [0, 0], mined: [0, 0] };
  /** 无尽战区：信标 / 私掠者 / 击杀流水 */
  readonly beacons: Beacon[] = spawnBeacons();
  readonly deathLog: Array<{ k: number; v: number; t: number }> = [];
  pirateTimer = 0;
  pirateFleetSeq = 0;
  nextPirateAt = 45;
  /** 本 tick 产生的开火事件 */
  readonly events: ShotEvent[] = Array.from({ length: EVENT_CAP }, () => ({ fromId: 0, toId: 0, hit: false, quality: 0 }));
  eventCount = 0;
  /** 复用对象，避免每发命中都 new */
  private readonly bd = createBreakdown();

  constructor(seed = 1337) {
    this.rng = mulberry32(seed);
  }

  add(ship: Ship): Ship {
    this.ships.push(ship);
    return ship;
  }

  /** 推进一个固定 tick */
  tick(dt = 1 / TICK_HZ): void {
    this.now += dt;
    this.stats.tick++;
    tickMining(this, dt);
    tickWarzone(this, dt);
    pirateAI(this, dt);
    if (this.now > this.nextPirateAt && this.pirateFleetSeq < WARZONE.pirateFleets + WARZONE.pirateCap) {
      this.nextPirateAt = this.now + WARZONE.pirateInterval;
      spawnPirateFleet(this, this.pirateFleetSeq++);
    }
    this.eventCount = 0;

    for (const s of this.ships) {
      if (!s.alive) continue;
      s.tickLock(dt, this.ships);
      this.steer(s);
      s.step(dt, this.now);
      if (s.mining && !s.docked && s.alive) this.mineTick(s, dt);
    }

    // 电子战/后勤模块：挂在 step 之后、开火之前，ECM 生效可以立刻打断本 tick 的锁定
    for (const s of this.ships) {
      if (!s.alive || s.docked) continue;
      tickModules(this.ships, s, dt, this.rng);
      if (s.hull === 'carrier') {
        s.droneTimer -= dt;
        if (s.droneTimer <= 0 && this.drones.aliveOf(s.id) < 6) {
          this.drones.spawnSquadron(s);
          s.droneTimer = DRONES.relaunchDelay;
        }
      }
    }
    this.stats.kills += this.drones.tick(dt, this.ships, this.now);

    for (const s of this.ships) {
      if (!s.alive || s.docked || s.targetId < 0 || s.warpT > 0) continue;
      // EVE 化：玩家舰不按 RTS 自动开火，必须武器组开启且锁定完成
      if (s.manual && (!s.weaponsOn || s.lockedTarget !== s.targetId)) continue;
      const t = this.ships[s.targetId];
      if (!t || !t.alive) { s.targetId = -1; continue; }

      const dx = t.x - s.x;
      const dz = t.z - s.z;
      const dist = Math.hypot(dx, dz);
      if (dist > s.gunRange * s.stanceRange) continue;

      const rvx = t.vx - s.vx;
      const rvz = t.vz - s.vz;
      const transversal = transversalOf(dx, dz, dist, rvx, rvz);
      const locked = s.ewar.jammed <= 0;

      const timers = s.turretTimers;
      for (let i = 0; i < timers.length; i++) {
        const next = timers[i]! - dt;
        timers[i] = next;
        if (next > 0) continue;

        if (!s.tryFire()) {
          // 电不够：哑火，0.2 秒后重试（不要每 tick 都重算一次）
          timers[i] = 0.2;
          this.stats.capStarvedTicks++;
          continue;
        }

        this.stats.shots++;
        timers[i] = s.gunCycle;

        const chance = hitChance(s.turret, dist, transversal, t.signature, locked);
        const roll = this.rng();
        this.emitShot(s.id, t.id, roll <= chance, chance);
        if (roll > chance) continue;

        const q = damageQuality(this.rng(), chance);
        const amount = s.gunDamage * q * s.stanceDamage;
        if (t.invulnerable) { this.stats.shots++; continue; }
        t.lastHitBy = s.id;
        applyDamage(t, amount, s.turret.damageType, this.now, this.bd);

        this.stats.hits++;
        this.stats.damage += this.bd.shield + this.bd.armor + this.bd.structure;
        this.stats.shieldDamage += this.bd.shield;
        this.stats.armorDamage += this.bd.armor;
        this.stats.structureDamage += this.bd.structure;
        s.damageDealt += this.bd.shield + this.bd.armor + this.bd.structure;

        if (t.isDead && t.alive) {
          t.alive = false;
          t.targetId = -1;
          dropCargo(this, t);
          this.stats.kills++;
          if (this.deathLog.length > 40) this.deathLog.shift();
          this.deathLog.push({ k: t.lastHitBy, v: t.id, t: this.now });
        }
      }
    }
  }

  private emitShot(fromId: number, toId: number, hit: boolean, chance: number): void {
    if (this.eventCount >= EVENT_CAP) return;
    const e = this.events[this.eventCount];
    if (!e) return;
    e.fromId = fromId;
    e.toId = toId;
    e.hit = hit;
    e.quality = chance;
    this.eventCount++;
  }

  /** 玩家采掘：任意舰带采矿模块都能从矿带抽取，进舱速度受电容/距离限制 */
  private mineTick(s: Ship, dt: number): void {
    if (s.cargo >= s.cargoMax) return;
    let best = -1; let bestD = Infinity;
    for (const f of this.fields) {
      if (f.ore <= 0) continue;
      const d = Math.hypot(s.x - f.x, s.z - f.z) - f.r;
      if (d < 180 && d < bestD) { bestD = d; best = f.id; }
    }
    if (best < 0) return;
    const f = this.fields[best]!;
    const take = Math.min(ECONOMY.mineRate * dt * 0.9, f.ore, s.cargoMax - s.cargo);
    s.cargo += take; f.ore -= take;
  }

  /** 朝向移动目标点；EVE 的接近/环绕/保持距离也在这里结算 */
  private steer(s: Ship): void {
    if (s.docked) { s.throttle = 0; return; }
    if (s.flightMode !== 'stop' && s.flightAnchor >= 0) {
      const t = this.ships[s.flightAnchor];
      if (!t || !t.alive) { s.flightMode = 'stop'; s.flightAnchor = -1; s.throttle = 0; }
      else {
        const dx = t.x - s.x; const dz = t.z - s.z;
        const d = Math.max(1, Math.hypot(dx, dz));
        const inbound = Math.atan2(dz, dx);
        const outbound = Math.atan2(-dz, -dx);
        if (s.flightMode === 'approach') {
          if (d > t.profile.length * 0.5 + s.profile.length * 0.5 + 40) { s.heading = inbound; s.throttle = 1; }
          else { s.throttle = 0; }
        } else if (s.flightMode === 'orbit') {
          if (d > s.flightRange + 90) { s.heading = inbound; s.throttle = 1; }
          else if (d < s.flightRange - 90) { s.heading = outbound; s.throttle = 1; }
          else { s.heading = inbound + Math.PI / 2; s.throttle = 0.55; }
        } else {
          if (d > s.flightRange + 60) { s.heading = inbound; s.throttle = 1; }
          else if (d < s.flightRange - 60) { s.heading = outbound; s.throttle = 1; }
          else { s.throttle = 0; }
        }
        return;
      }
    }
    // 采矿驳船的运动完全交给 tickMining（它自己算环绕航向），别被停船逻辑清零
    if (s.variant === 'miner') return;
    // 没有移动指令就停船 —— 否则 receiving 攻击指令后仍会沿原航向一直飘出去
    if (!s.hasMove) { s.throttle = 0; return; }
    const dx = s.moveX - s.x;
    const dz = s.moveZ - s.z;
    const d = Math.hypot(dx, dz);
    if (d <= s.profile.length * 0.35) {
      s.hasMove = false;
      s.throttle = 0;
      return;
    }
    s.heading = Math.atan2(dz, dx);
    s.throttle = 1;
  }

  /** 跑到指定模拟秒数，返回实际 tick 数 */
  run(seconds: number): number {
    const ticks = Math.round(seconds * TICK_HZ);
    for (let i = 0; i < ticks; i++) this.tick();
    return ticks;
  }

  /** 一方的总有效血量（按电磁口径），用于估算交战胜负 */
  fleetEhp(indices: number[]): number {
    let sum = 0;
    for (const i of indices) {
      const s = this.ships[i];
      if (s && s.alive) sum += effectiveHp(s, s.turret.damageType);
    }
    return sum;
  }
}
