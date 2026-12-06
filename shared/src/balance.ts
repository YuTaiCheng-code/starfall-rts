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


/** ───────── 型号树（数据驱动）：舰种 = 船体，型号 = 同一船体的不同舾装 ───────── */
export type ModelId =
  | 'AH350' | 'AH360' | 'AH370' | 'KV091' | 'KV095'
  | 'NX770' | 'NX780' | 'DR500' | 'SC880' | 'SC890';

export type UnlockKind = 'start' | 'kill' | 'beacon' | 'carrier';

export interface ModelDef {
  readonly id: ModelId;
  readonly name: string;
  readonly hull: HullClass;
  readonly role: string;
  readonly tag: string;
  readonly desc: string;
  readonly unlock: UnlockKind;
  readonly cost: number;
  readonly buildTime: number;
  readonly shield: number;
  readonly armor: number;
  readonly structure: number;
  readonly capacitor: number;
  readonly recharge: number;
  readonly speed: number;
  readonly agility: number;
  readonly turret: TurretSize;
  readonly turrets: number;
  /** 单发伤害 / 射击间隔 / 射程 */
  readonly damage: number;
  readonly cycle: number;
  readonly range: number;
  readonly modules: readonly ModuleKind[];
  /** 点防御评分 0..1：对导弹/舰载机的拦截效率（UI + 战斗修正） */
  readonly pdc: number;
  /** 机库编制（0 = 无机库） */
  readonly hangar: number;
  /** 三个技术点节点：伤害 / 生存 / 电容 */
  readonly tp: readonly [string, string, string];
}

export const MODELS: Record<ModelId, ModelDef> = {
  AH350: {
    id: 'AH350', name: 'AH-350 通用护卫舰', hull: 'frigate', role: '通用护卫', tag: '拉扯 / 侦察',
    desc: '均衡的侦察与骚扰平台，高机动，负责开视野和把敌人拖进主力火力圈。',
    unlock: 'start', cost: 120, buildTime: 22,
    shield: 900, armor: 1400, structure: 1100, capacitor: 340, recharge: 12,
    speed: 172, agility: 0.44, turret: 'small', turrets: 4, damage: 30, cycle: 3.6, range: 4200,
    modules: ['web', 'logi'], pdc: 0.15, hangar: 0,
    tp: ['++ 火炮伤害', '++ 护盾回充', '++ 电容容量'],
  },
  AH360: {
    id: 'AH360', name: 'AH-360 防空护卫舰', hull: 'frigate', role: '舰队防空', tag: '克制导弹 / 舰载机',
    desc: '六门高射速小炮 + 点防御阵列，导弹与舰载机进入 3.6km 就会被撕碎，但打不动重甲。',
    unlock: 'kill', cost: 140, buildTime: 24,
    shield: 980, armor: 1500, structure: 1150, capacitor: 320, recharge: 11,
    speed: 160, agility: 0.4, turret: 'small', turrets: 6, damage: 22, cycle: 1.8, range: 3600,
    modules: ['paint'], pdc: 0.55, hangar: 0,
    tp: ['++ 点防御效率', '++ 装甲厚度', '++ 追踪速度'],
  },
  AH370: {
    id: 'AH370', name: 'AH-370 电子战护卫舰', hull: 'frigate', role: '电子压制', tag: 'ECM / WEB 抓人',
    desc: '火力贫弱，但带 ECM 与停滞缠绕：先锁死再缠绕，把落单的大船钉在原地等主力收割。',
    unlock: 'beacon', cost: 150, buildTime: 26,
    shield: 850, armor: 1250, structure: 1000, capacitor: 420, recharge: 16,
    speed: 175, agility: 0.46, turret: 'small', turrets: 2, damage: 26, cycle: 4.0, range: 4000,
    modules: ['web', 'ecm', 'paint'], pdc: 0.1, hangar: 0,
    tp: ['++ ECM 成功率', '++ 缠绕强度', '++ 电容回充'],
  },
  KV091: {
    id: 'KV091', name: 'KV-091 炮击驱逐舰', hull: 'destroyer', role: '线列炮击', tag: '反驱逐 / 反巡洋',
    desc: '六门中口径火炮，稳定高 DPS，舰队线列的主力输出；怕被护卫舰贴身绕角速度。',
    unlock: 'start', cost: 260, buildTime: 38,
    shield: 1500, armor: 2700, structure: 2000, capacitor: 520, recharge: 17,
    speed: 140, agility: 0.26, turret: 'medium', turrets: 6, damage: 95, cycle: 4.6, range: 5600,
    modules: ['paint'], pdc: 0.2, hangar: 0,
    tp: ['++ 火炮伤害', '++ 装甲抗性', '++ 射程'],
  },
  KV095: {
    id: 'KV095', name: 'KV-095 导弹驱逐舰', hull: 'destroyer', role: '反舰导弹', tag: '克制大船 / 鱼雷',
    desc: '鱼雷发射巢 + 少量自卫炮，对巡洋以上舰船伤害爆炸，但弹道会被点防御拦截。',
    unlock: 'kill', cost: 300, buildTime: 42,
    shield: 1450, armor: 2400, structure: 1900, capacitor: 560, recharge: 18,
    speed: 132, agility: 0.24, turret: 'medium', turrets: 4, damage: 70, cycle: 5.0, range: 5200,
    modules: ['paint'], pdc: 0.1, hangar: 0,
    tp: ['++ 鱼雷伤害', '++ 发射速度', '++ 电容容量'],
  },
  NX770: {
    id: 'NX770', name: 'NX-770 重型巡洋舰', hull: 'cruiser', role: '舰队中坚', tag: '重甲 / 高火力',
    desc: '宽装甲带 + 十门重型炮位，能扛能打；转向慢，被小船贴住会很难受。',
    unlock: 'kill', cost: 620, buildTime: 64,
    shield: 3400, armor: 5400, structure: 4000, capacitor: 980, recharge: 26,
    speed: 118, agility: 0.16, turret: 'large', turrets: 10, damage: 130, cycle: 7.4, range: 6800,
    modules: ['ecm', 'paint'], pdc: 0.25, hangar: 0,
    tp: ['++ 主炮伤害', '++ 装甲厚度', '++ 电容回充'],
  },
  NX780: {
    id: 'NX780', name: 'NX-780 后勤巡洋舰', hull: 'cruiser', role: '远程后勤', tag: '传电 / 传甲 / 传盾',
    desc: '拆掉主炮换维修阵列，能同时喂电、修甲、补盾；被切掉就等于整条战线失血。',
    unlock: 'beacon', cost: 560, buildTime: 60,
    shield: 3800, armor: 5800, structure: 4200, capacitor: 1300, recharge: 34,
    speed: 112, agility: 0.15, turret: 'medium', turrets: 2, damage: 90, cycle: 5.2, range: 5200,
    modules: ['logi', 'logi', 'paint'], pdc: 0.2, hangar: 0,
    tp: ['++ 维修量', '++ 维修距离', '++ 电容池'],
  },
  DR500: {
    id: 'DR500', name: 'DR-500 战列巡洋舰', hull: 'battlecruiser', role: '旗舰狙击', tag: '轨道炮 / 高耗电',
    desc: '四门轨道炮，一发能掀掉巡洋舰半层装甲；每轮齐射抽干电容，断电就是靶子。',
    unlock: 'carrier', cost: 1400, buildTime: 132,
    shield: 7200, armor: 11800, structure: 9200, capacitor: 2200, recharge: 38,
    speed: 96, agility: 0.09, turret: 'capital', turrets: 14, damage: 240, cycle: 9.5, range: 9200,
    modules: ['ecm'], pdc: 0.3, hangar: 0,
    tp: ['++ 轨道炮伤害', '++ 结构强度', '++ 电容回充'],
  },
  SC880: {
    id: 'SC880', name: 'SC-880 舰队航母', hull: 'carrier', role: '舰队航母', tag: '纯机库 / 制空',
    desc: '拆掉自卫炮换机库容量：拦截机 + 轰炸机中队，自身几乎无火力，必须躲在战线后方。',
    unlock: 'kill', cost: 1200, buildTime: 118,
    shield: 5400, armor: 6400, structure: 7800, capacitor: 1800, recharge: 33,
    speed: 104, agility: 0.11, turret: 'small', turrets: 2, damage: 30, cycle: 3.6, range: 3200,
    modules: ['paint'], pdc: 0.35, hangar: 6,
    tp: ['++ 机库容量', '++ 舰载机伤害', '++ 结构强度'],
  },
  SC890: {
    id: 'SC890', name: 'SC-890 突击航母', hull: 'carrier', role: '突击航母', tag: '机库 + 导弹',
    desc: '半机库半导弹舱：放一队截击机，同时用导弹补刀，能顶到战线边缘自己打输出。',
    unlock: 'beacon', cost: 1350, buildTime: 126,
    shield: 5600, armor: 7000, structure: 8200, capacitor: 1900, recharge: 34,
    speed: 106, agility: 0.11, turret: 'medium', turrets: 4, damage: 90, cycle: 5.2, range: 5400,
    modules: ['paint', 'ecm'], pdc: 0.3, hangar: 3,
    tp: ['++ 导弹伤害', '++ 机库容量', '++ 装甲抗性'],
  },
};

export const MODEL_ORDER: readonly ModelId[] = [
  'AH350', 'AH360', 'AH370', 'KV091', 'KV095', 'NX770', 'NX780', 'DR500', 'SC880', 'SC890',
];

export const STARTER_MODELS: readonly ModelId[] = ['AH350', 'KV091'];

/** 型号 → 该型号使用的 GLB 船体（全部来自外部下载，见 CREDITS.md） */
export const MODEL_HULL_FILE: Record<ModelId, string> = {
  AH350: 'Frigate_AH350', AH360: 'Frigate_AH350', AH370: 'Frigate_AH350',
  KV091: 'Destroyer_KV091', KV095: 'Destroyer_KV091',
  NX770: 'Cruiser_NX770', NX780: 'Cruiser_NX770',
  DR500: 'Battlecruiser_DR500', SC880: 'Carrier_SC880', SC890: 'Carrier_SC880',
};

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
