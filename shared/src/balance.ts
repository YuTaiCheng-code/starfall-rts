/**
 * STARFALL — 单一数值源。所有舰种/模块/电容数值只在这里出现，
 * 客户端与权威服务器共用，避免两边漂移。
 * 单位：米 / 秒 / 秒^-1(角速度) / 能量(GJ)
 */

export const TICK_HZ = 30;
export const TICK_MS = 1000 / TICK_HZ;

export type HullClass = 'frigate' | 'destroyer' | 'cruiser' | 'battlecruiser' | 'carrier';

export interface HullProfile {
  readonly id: HullClass;
  readonly hullId: string;
  readonly label: string;
  /** 舰体全长（米） */
  readonly length: number;
  /** 最大宽度 */
  readonly beam: number;
  readonly shield: number;
  readonly armor: number;
  readonly structure: number;
  /** 电容上限 GJ */
  readonly capacitor: number;
  /** 每秒回充 GJ */
  readonly capRecharge: number;
  /** 基础角速度上限 rad/s */
  readonly agility: number;
  /** 最大速度 m/s */
  readonly speed: number;
  /** 火炮有效射程 */
  readonly range: number;
  readonly turrets: number;
  readonly engines: number;
  /** 建造耗时（秒，兵工厂队列） */
  readonly buildTime: number;
}

export const HULLS: Record<HullClass, HullProfile> = {
  frigate: {
    id: 'frigate', hullId: 'Frigate_AH350', label: 'AH-350 护卫舰',
    length: 62, beam: 17, shield: 900, armor: 1400, structure: 1100,
    capacitor: 320, capRecharge: 12, agility: 0.42, speed: 168, range: 4200,
    turrets: 4, engines: 2, buildTime: 22,
  },
  destroyer: {
    id: 'destroyer', hullId: 'Destroyer_KV091', label: 'KV-091 驱逐舰',
    length: 104, beam: 21, shield: 1500, armor: 2600, structure: 1950,
    capacitor: 520, capRecharge: 17, agility: 0.26, speed: 142, range: 5600,
    turrets: 6, engines: 3, buildTime: 38,
  },
  cruiser: {
    id: 'cruiser', hullId: 'Cruiser_NX770', label: 'NX-770 巡洋舰',
    length: 138, beam: 34, shield: 3400, armor: 5200, structure: 3900,
    capacitor: 980, capRecharge: 26, agility: 0.16, speed: 118, range: 6800,
    turrets: 10, engines: 3, buildTime: 64,
  },
  battlecruiser: {
    id: 'battlecruiser', hullId: 'Battlecruiser_DR500', label: 'DR-500 战列巡洋舰',
    length: 214, beam: 44, shield: 7200, armor: 11800, structure: 9200,
    capacitor: 2200, capRecharge: 38, agility: 0.09, speed: 96, range: 9200,
    turrets: 14, engines: 4, buildTime: 132,
  },
  carrier: {
    id: 'carrier', hullId: 'Carrier_SC880', label: 'SC-880 航空母舰',
    length: 186, beam: 62, shield: 5400, armor: 6400, structure: 7800,
    capacitor: 1800, capRecharge: 33, agility: 0.11, speed: 104, range: 5100,
    turrets: 6, engines: 4, buildTime: 118,
  },
};

/** 三层防御的伤害分配规则：护盾吃满、溢出穿透到装甲，再穿透到结构 */
export const RESIST = {
  shield: { em: 0.72, explosive: 0.86, kinetic: 1.0, thermal: 0.94 },
  armor: { em: 1.0, explosive: 0.68, kinetic: 0.82, thermal: 0.9 },
  structure: { em: 1.0, explosive: 1.0, kinetic: 1.0, thermal: 1.0 },
} as const;

/** 电容动作开销（GJ/次） */
export const CAP_COST = {
  fireSmall: 4,
  fireLarge: 26,
  harden: 15,
  remoteRepair: 22,
  warp: 240,
  ecmBurst: 60,
} as const;

/** 电子战强度，全部以百分比表达，便于平衡表调参 */
export const EWAR = {
  webSpeedFactor: 0.28,
  ecmLockBreakChance: 0.62,
  targetPaintBonus: 0.18,
  logisticsRange: 7800,
} as const;

/** 伤害类型：电磁(克盾) / 热能 / 动能(克甲) / 爆炸 */
export type DamageType = 'em' | 'thermal' | 'kinetic' | 'explosive';

/** 目标信号半径（米）：决定被锁定的难易程度，正确反映"大船好打、小船难打" */
export const SIGNATURE: Record<HullClass, number> = {
  frigate: 45, destroyer: 90, cruiser: 160, battlecruiser: 320, carrier: 300,
};

/** 护盾自然回充：每秒回充最大值的比例（受击后 4 秒不生效） */
export const SHIELD_RECHARGE_PER_SEC = 0.012;
export const SHIELD_RECHARGE_DELAY = 4;

export type TurretSize = 'small' | 'medium' | 'large' | 'capital';

export interface TurretProfile {
  readonly size: TurretSize;
  /** 炮塔信号分辨率：小于目标信号半径时命中率衰减 */
  readonly sigRes: number;
  /** 追踪速度 rad/s —— 决定能否跟上目标的横向角速度 */
  readonly tracking: number;
  /** 最佳射程（米） */
  readonly optimal: number;
  /** 失准距离（米）：超出最佳射程后命中率按高斯衰减 */
  readonly falloff: number;
  /** 单发伤害 */
  readonly damage: number;
  /** 射击间隔（秒） */
  readonly cycle: number;
  /** 单发耗电 GJ */
  readonly capCost: number;
  readonly damageType: DamageType;
}

/**
 * 四档炮塔：小口径跟得上护卫舰，大口径打高速小目标几乎全是擦伤。
 * DPS = damage / cycle：small 8.3 / medium 17.3 / large 17.6 / capital 25.3
 */
export const TURRET: Record<TurretSize, TurretProfile> = {
  small: { size: 'small', sigRes: 40, tracking: 0.55, optimal: 3600, falloff: 1200, damage: 30, cycle: 3.6, capCost: 3.2, damageType: 'kinetic' },
  medium: { size: 'medium', sigRes: 125, tracking: 0.22, optimal: 5400, falloff: 1800, damage: 90, cycle: 5.2, capCost: 12, damageType: 'thermal' },
  large: { size: 'large', sigRes: 400, tracking: 0.075, optimal: 7600, falloff: 2600, damage: 130, cycle: 7.4, capCost: 26, damageType: 'em' },
  capital: { size: 'capital', sigRes: 1200, tracking: 0.032, optimal: 9800, falloff: 3400, damage: 240, cycle: 9.5, capCost: 62, damageType: 'explosive' },
};

/** 每型舰的炮位配置 */
export const HULL_WEAPON: Record<HullClass, TurretSize> = {
  frigate: 'small', destroyer: 'medium', cruiser: 'large',
  battlecruiser: 'capital', carrier: 'medium',
};

/** 远程后勤（传电/传甲/传盾）：每秒修复量与耗电 */
export const LOGISTICS = {
  shieldRepair: 95, armorRepair: 80, capTransfer: 22,
  capCostPerSec: 14, range: 7800, cycle: 2.4,
} as const;

/** 模块化电子战/后勤槽位：每型舰自带哪些模块，以及模块的距离/循环/耗电 */
export type ModuleKind = 'web' | 'paint' | 'ecm' | 'logi';

export const MODULE = {
  web: { range: 6200, cycle: 3.2, capCost: 18, label: '停滞缠绕' },
  paint: { range: 7800, cycle: 4.0, capCost: 14, label: '目标标记' },
  ecm: { range: 7000, cycle: 9.0, capCost: 60, label: '电子干扰' },
  logi: { range: 6200, cycle: 2.4, capCost: 16, label: '后勤维修' },
} as const;

export const HULL_MODULES: Record<HullClass, readonly ModuleKind[]> = {
  frigate: ['web', 'logi'],
  destroyer: ['paint'],
  cruiser: ['ecm', 'paint'],
  battlecruiser: ['ecm'],
  carrier: ['paint'],
};

/** 舰载机 / 无人机：航母放出去的独立中队 */
export type DroneKind = 'interceptor' | 'bomber' | 'logi';

export const DRONES = {
  interceptor: { hp: 90, speed: 620, range: 240, damage: 16, cycle: 1.3, type: 'kinetic' },
  bomber: { hp: 160, speed: 430, range: 260, damage: 52, cycle: 3.0, type: 'explosive' },
  logi: { hp: 120, speed: 520, range: 420, heal: 55, cycle: 2.2 },
  /** 每艘航母放出的编制 */
  squadron: { interceptor: 4, bomber: 2, logi: 0 },
  /** 航母机库冷却（全部损失后补放） */
  relaunchDelay: 45,
} as const;

/** 采矿经济：矿船 = 会移动的产能，打掉它等于打掉对手的现金流 */
export const ECONOMY = {
  /** 单船矿舱容量（单位：矿） */
  cargo: 240,
  /** 环绕陨石时的采集速率（单位/秒） */
  mineRate: 18,
  /** 交接半径（离空间站多近算卸货） */
  dockRange: 420,
  /** 矿船巡航速度倍率（相对同船体） */
  minerSpeed: 0.62,
  /** 被击毁掉落比例 */
  dropRatio: 0.6,
  /** 掉落残骸的拾取半径 */
  pickupRange: 140,
  /** 残骸存在时长（秒） */
  wreckTtl: 120,
} as const;

/** 战术姿态：改变速度 / 火力 / 射程，代价是别的维度 */
export type Stance = 'standard' | 'evade' | 'siege' | 'orbit';

export const STANCE: Record<Stance, { speed: number; damage: number; range: number; label: string }> = {
  standard: { speed: 1, damage: 1, range: 1, label: '标准' },
  evade: { speed: 1.35, damage: 0.7, range: 0.85, label: '全速规避' },
  siege: { speed: 0, damage: 1.25, range: 1.2, label: '炮击姿态' },
  orbit: { speed: 0.9, damage: 1, range: 1.05, label: '环绕' },
};

/** 阵型：只影响每个槽位相对旗舰的偏移，不改速度 */
export type Formation = 'line' | 'wedge' | 'sphere' | 'column';

export const FORMATION_GAP = 1.9; // 槽位间距 = 舰长 × 该系数
