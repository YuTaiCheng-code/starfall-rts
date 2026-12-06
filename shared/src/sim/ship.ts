import {
  HULLS, TURRET, SIGNATURE, SHIELD_RECHARGE_PER_SEC, SHIELD_RECHARGE_DELAY, STANCE, MODELS,
  type HullClass, type HullProfile, type TurretProfile, type Stance, type ModuleKind, type ModelId,
} from '../balance';
import { createCapacitor, recharge, spend, type CapacitorState } from '../combat/capacitor';
import { createEwar, speedMultiplier, tickEwar, type EwarState, signatureMultiplier } from '../combat/ewar';

/**
 * 单舰运行时状态。字段全部是原始类型（number / Float64Array），
 * 更新循环里不产生任何对象，方便 30Hz × 80 舰 × 1000 tick 的权威模拟跑满。
 */
export class Ship {
  readonly id: number;
  readonly hull: HullClass;
  readonly profile: HullProfile;
  readonly modelId: ModelId;
  readonly turret: TurretProfile;
  /** 型号上限（不走船体默认值，型号树才是唯一数值源） */
  shieldMax: number;
  armorMax: number;
  structureMax: number;
  /** 型号射程 / 单发 / 射击间隔 */
  gunRange: number;
  gunDamage: number;
  gunCycle: number;
  readonly turretTimers: Float64Array;

  x = 0;
  z = 0;
  vx = 0;
  vz = 0;
  /** 朝向（弧度），只影响观感与"是否顺航向开火" */
  heading = 0;
  /** 期望速度倍率（0..1），阵型/姿态会改它 */
  throttle = 1;
  /** 移动指令目标点（世界坐标）；hasMove 为 false 时原地不动 */
  moveX = 0;
  moveZ = 0;
  hasMove = false;
  stance: Stance = 'standard';

  shield: number;
  armor: number;
  structure: number;
  cap: CapacitorState;
  ewar: EwarState = createEwar();

  targetId = -1;

  /** 模块配装：默认按舰型给，后勤型护卫舰只带传电/传甲/传盾 */
  readonly team: number;
  readonly modules: readonly ModuleKind[];
  webTarget = -1;
  paintTarget = -1;
  ecmTarget = -1;
  logiTarget = -1;
  webTimer = 0;
  paintTimer = 0;
  ecmTimer = 0;
  logiTimer = 0;
  /** 航母补放舰载机的倒计时 */
  droneTimer = 0;

  /** 采矿驳船：矿舱、采集相位、目标矿带 */
  cargo = 0;
  minePhase: 'idle' | 'toField' | 'mining' | 'toStation' = 'idle';
  fieldId = -1;
  /** 跃迁：剩余秒数与终点（>0 时接管移动，速度 ×8） */
  warpT = 0;
  warpX = 0;
  warpZ = 0;
  readonly variant: 'combat' | 'logi' | 'miner';
  /** 星际公约母舰：免疫一切伤害 */
  invulnerable = false;
  /** 最后命中者（战报与击杀播报用） */
  lastHitBy = -1;
  /** 最后一次被击中的模拟时刻 */
  lastHitAt = -1e9;
  /** EVE 化：玩家舰手动开火；NPC 仍自动开火 */
  manual = false;
  /** 武器组开关（F1）。手动舰只有开火且锁定完成才会射击 */
  weaponsOn = false;
  /** 正在锁定的目标与剩余锁定时间 */
  lockTarget = -1;
  lockTimer = 0;
  /** 已完成锁定的目标；没有锁定就打不出去 */
  lockedTarget = -1;
  /** EVE 飞行指令：接近 / 环绕 / 保持距离 / 停船 */
  flightMode: 'stop' | 'approach' | 'orbit' | 'keep' = 'stop';
  flightAnchor = -1;
  flightRange = 600;
  /** 采矿激光开关（任意舰都可装采矿模块） */
  mining = false;
  cargoMax = 1200;
  /** 停靠状态：停靠时不可见、无敌、不参与运动 */
  docked = false;
  alive = true;
  /** 本舰累计输出（战报用） */
  damageDealt = 0;

  constructor(
    id: number, hull: HullClass, x: number, z: number,
    heading = 0, variant: 'combat' | 'logi' | 'miner' = 'combat', team = 0, model?: ModelId,
  ) {
    this.id = id;
    this.hull = hull;
    this.profile = HULLS[hull];
    this.modelId = model ?? (hull === 'frigate' ? 'AH350' : hull === 'destroyer' ? 'KV091'
      : hull === 'cruiser' ? 'NX770' : hull === 'battlecruiser' ? 'DR500' : 'SC880');
    const m = MODELS[this.modelId];
    this.turret = TURRET[m.turret];
    this.turretTimers = new Float64Array(m.turrets);
    for (let i = 0; i < this.turretTimers.length; i++) this.turretTimers[i] = i * 0.35;
    this.shieldMax = m.shield;
    this.armorMax = m.armor;
    this.structureMax = m.structure;
    this.gunRange = m.range;
    this.gunDamage = m.damage;
    this.gunCycle = m.cycle;
    this.shield = m.shield;
    this.armor = m.armor;
    this.structure = m.structure;
    this.cap = createCapacitor(m.capacitor, m.recharge);
    this.x = x;
    this.z = z;
    this.heading = heading;
    this.variant = variant;
    this.modules = variant === 'logi' ? ['logi', 'logi'] : variant === 'miner' ? [] : m.modules;
    this.team = team;
  }

  /** 当前信号半径（含目标标记放大） */
  get signature(): number {
    return SIGNATURE[this.hull] * signatureMultiplier(this.ewar);
  }

  /** 当前最高速度（含停滞缠绕削减与姿态修正） */
  get maxSpeed(): number {
    const base = MODELS[this.modelId].speed;
    return base * STANCE[this.stance].speed * speedMultiplier(this.ewar) * this.throttle;
  }

  /** 姿态给出的火力 / 射程乘数 */
  get stanceDamage(): number {
    return STANCE[this.stance].damage;
  }

  get stanceRange(): number {
    return STANCE[this.stance].range;
  }

  get capPercent(): number {
    return this.cap.capMax > 0 ? this.cap.cap / this.cap.capMax : 0;
  }

  /** 锁定进度：EVE 里锁定不是瞬间的，1.6 秒后才允许开火 */
  tickLock(dt: number, ships: Ship[]): void {
    if (this.lockTarget >= 0) {
      const t = ships[this.lockTarget];
      if (!t || !t.alive) { this.lockTarget = -1; this.lockedTarget = -1; this.lockTimer = 0; }
      else {
        this.lockTimer += dt;
        if (this.lockTimer >= 1.6) this.lockedTarget = this.lockTarget;
      }
    }
    if (this.lockedTarget >= 0 && !ships[this.lockedTarget]?.alive) this.lockedTarget = -1;
  }

  /** 每秒位移 + 电容回充 + 护盾回充 + EWAR 计时。武器结算在 World 里做。 */
  step(dt: number, now: number): void {
    if (this.docked) { this.vx = 0; this.vz = 0; recharge(this.cap, dt); return; }
    if (this.warpT > 0) {
      // 跃迁：沿锁定航向以 8 倍巡航速度冲刺，最后 0.35s 减速出舱
      const boost = 8 * Math.min(1, this.warpT / 0.35 + 0.25);
      const spd = MODELS[this.modelId].speed * boost;
      this.vx = Math.cos(this.heading) * spd;
      this.vz = Math.sin(this.heading) * spd;
      this.x += this.vx * dt;
      this.z += this.vz * dt;
      this.warpT -= dt;
      if (this.warpT <= 0) { this.warpT = 0; this.hasMove = false; this.throttle = 0; }
      recharge(this.cap, dt);
      tickEwar(this.ewar, dt);
      return;
    }
    // 简化运动学：速度直接对齐朝向，没有惯性 —— RTS 要的是可预期，不是飞船手感
    const spd = this.maxSpeed;
    this.vx = Math.cos(this.heading) * spd;
    this.vz = Math.sin(this.heading) * spd;
    this.x += this.vx * dt;
    this.z += this.vz * dt;

    recharge(this.cap, dt);
    tickEwar(this.ewar, dt);

    if (now - this.lastHitAt > SHIELD_RECHARGE_DELAY && this.shield < this.shieldMax) {
      this.shield = Math.min(this.shieldMax, this.shield + this.shieldMax * SHIELD_RECHARGE_PER_SEC * dt);
    }
  }

  /** 蓝图强化（传电/装甲/火力改装）在出厂时一次性结算，运行期不再乘算 */
  retrofit(hp: number, damage: number, cap: number): void {
    this.shieldMax = Math.round(this.shieldMax * hp);
    this.armorMax = Math.round(this.armorMax * hp);
    this.structureMax = Math.round(this.structureMax * hp);
    this.shield = this.shieldMax;
    this.armor = this.armorMax;
    this.structure = this.structureMax;
    this.cap.capMax = Math.round(this.cap.capMax * cap);
    this.cap.cap = this.cap.capMax;
    this.gunDamage = Math.round(this.gunDamage * damage);
  }

  /** 扣电开火，返回是否真的打出去了（电不够就是哑火） */
  tryFire(): boolean {
    return spend(this.cap, this.turret.capCost);
  }

  get isDead(): boolean {
    return this.structure <= 0;
  }
}

/** 重置一艘已有舰船（对象池复用，避免战斗中途 new） */
export function resetShip(s: Ship, x: number, z: number): void {
  s.x = x;
  s.z = z;
  s.vx = 0;
  s.vz = 0;
  s.shield = s.shieldMax;
  s.armor = s.armorMax;
  s.structure = s.structureMax;
  s.cap.cap = s.cap.capMax;
  s.ewar.jammed = 0;
  s.ewar.webbed = 0;
  s.ewar.painted = 0;
  s.targetId = -1;
  s.webTarget = -1;
  s.paintTarget = -1;
  s.ecmTarget = -1;
  s.logiTarget = -1;
  s.webTimer = 0;
  s.paintTimer = 0;
  s.ecmTimer = 0;
  s.logiTimer = 0;
  s.hasMove = false;
  s.stance = 'standard';
  s.throttle = 1;
  s.alive = true;
  s.lastHitAt = -1e9;
  s.damageDealt = 0;
}
