// server/src/index.ts
import { createServer } from "node:http";
import { WebSocketServer } from "ws";

// shared/src/balance.ts
var TICK_HZ = 30;
var TICK_MS = 1e3 / TICK_HZ;
var HULLS = {
  frigate: {
    id: "frigate",
    hullId: "Frigate_AH350",
    label: "AH-350 \u62A4\u536B\u8230",
    length: 62,
    beam: 17,
    shield: 900,
    armor: 1400,
    structure: 1100,
    capacitor: 320,
    capRecharge: 12,
    agility: 0.42,
    speed: 168,
    range: 4200,
    turrets: 4,
    engines: 2,
    buildTime: 22
  },
  destroyer: {
    id: "destroyer",
    hullId: "Destroyer_KV091",
    label: "KV-091 \u9A71\u9010\u8230",
    length: 104,
    beam: 21,
    shield: 1500,
    armor: 2600,
    structure: 1950,
    capacitor: 520,
    capRecharge: 17,
    agility: 0.26,
    speed: 142,
    range: 5600,
    turrets: 6,
    engines: 3,
    buildTime: 38
  },
  cruiser: {
    id: "cruiser",
    hullId: "Cruiser_NX770",
    label: "NX-770 \u5DE1\u6D0B\u8230",
    length: 138,
    beam: 34,
    shield: 3400,
    armor: 5200,
    structure: 3900,
    capacitor: 980,
    capRecharge: 26,
    agility: 0.16,
    speed: 118,
    range: 6800,
    turrets: 10,
    engines: 3,
    buildTime: 64
  },
  battlecruiser: {
    id: "battlecruiser",
    hullId: "Battlecruiser_DR500",
    label: "DR-500 \u6218\u5217\u5DE1\u6D0B\u8230",
    length: 214,
    beam: 44,
    shield: 7200,
    armor: 11800,
    structure: 9200,
    capacitor: 2200,
    capRecharge: 38,
    agility: 0.09,
    speed: 96,
    range: 9200,
    turrets: 14,
    engines: 4,
    buildTime: 132
  },
  carrier: {
    id: "carrier",
    hullId: "Carrier_SC880",
    label: "SC-880 \u822A\u7A7A\u6BCD\u8230",
    length: 186,
    beam: 62,
    shield: 5400,
    armor: 6400,
    structure: 7800,
    capacitor: 1800,
    capRecharge: 33,
    agility: 0.11,
    speed: 104,
    range: 5100,
    turrets: 6,
    engines: 4,
    buildTime: 118
  }
};
var RESIST = {
  shield: { em: 0.72, explosive: 0.86, kinetic: 1, thermal: 0.94 },
  armor: { em: 1, explosive: 0.68, kinetic: 0.82, thermal: 0.9 },
  structure: { em: 1, explosive: 1, kinetic: 1, thermal: 1 }
};
var EWAR = {
  webSpeedFactor: 0.28,
  ecmLockBreakChance: 0.62,
  targetPaintBonus: 0.18,
  logisticsRange: 7800
};
var SIGNATURE = {
  frigate: 45,
  destroyer: 90,
  cruiser: 160,
  battlecruiser: 320,
  carrier: 300
};
var SHIELD_RECHARGE_PER_SEC = 0.012;
var SHIELD_RECHARGE_DELAY = 4;
var TURRET = {
  small: { size: "small", sigRes: 40, tracking: 0.55, optimal: 3600, falloff: 1200, damage: 30, cycle: 3.6, capCost: 3.2, damageType: "kinetic" },
  medium: { size: "medium", sigRes: 125, tracking: 0.22, optimal: 5400, falloff: 1800, damage: 90, cycle: 5.2, capCost: 12, damageType: "thermal" },
  large: { size: "large", sigRes: 400, tracking: 0.075, optimal: 7600, falloff: 2600, damage: 130, cycle: 7.4, capCost: 26, damageType: "em" },
  capital: { size: "capital", sigRes: 1200, tracking: 0.032, optimal: 9800, falloff: 3400, damage: 240, cycle: 9.5, capCost: 62, damageType: "explosive" }
};
var LOGISTICS = {
  shieldRepair: 95,
  armorRepair: 80,
  capTransfer: 22,
  capCostPerSec: 14,
  range: 7800,
  cycle: 2.4
};
var MODULE = {
  web: { range: 6200, cycle: 3.2, capCost: 18, label: "\u505C\u6EDE\u7F20\u7ED5" },
  paint: { range: 7800, cycle: 4, capCost: 14, label: "\u76EE\u6807\u6807\u8BB0" },
  ecm: { range: 7e3, cycle: 9, capCost: 60, label: "\u7535\u5B50\u5E72\u6270" },
  logi: { range: 6200, cycle: 2.4, capCost: 16, label: "\u540E\u52E4\u7EF4\u4FEE" }
};
var DRONES = {
  interceptor: { hp: 90, speed: 620, range: 240, damage: 16, cycle: 1.3, type: "kinetic" },
  bomber: { hp: 160, speed: 430, range: 260, damage: 52, cycle: 3, type: "explosive" },
  logi: { hp: 120, speed: 520, range: 420, heal: 55, cycle: 2.2 },
  /** 每艘航母放出的编制 */
  squadron: { interceptor: 4, bomber: 2, logi: 0 },
  /** 航母机库冷却（全部损失后补放） */
  relaunchDelay: 45
};
var ECONOMY = {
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
  wreckTtl: 120
};
var MODELS = {
  AH350: {
    id: "AH350",
    name: "AH-350 \u901A\u7528\u62A4\u536B\u8230",
    hull: "frigate",
    role: "\u901A\u7528\u62A4\u536B",
    tag: "\u62C9\u626F / \u4FA6\u5BDF",
    desc: "\u5747\u8861\u7684\u4FA6\u5BDF\u4E0E\u9A9A\u6270\u5E73\u53F0\uFF0C\u9AD8\u673A\u52A8\uFF0C\u8D1F\u8D23\u5F00\u89C6\u91CE\u548C\u628A\u654C\u4EBA\u62D6\u8FDB\u4E3B\u529B\u706B\u529B\u5708\u3002",
    unlock: "start",
    cost: 120,
    buildTime: 22,
    shield: 900,
    armor: 1400,
    structure: 1100,
    capacitor: 340,
    recharge: 12,
    speed: 172,
    agility: 0.44,
    turret: "small",
    turrets: 4,
    damage: 30,
    cycle: 3.6,
    range: 4200,
    modules: ["web", "logi"],
    pdc: 0.15,
    hangar: 0,
    tp: ["++ \u706B\u70AE\u4F24\u5BB3", "++ \u62A4\u76FE\u56DE\u5145", "++ \u7535\u5BB9\u5BB9\u91CF"]
  },
  AH360: {
    id: "AH360",
    name: "AH-360 \u9632\u7A7A\u62A4\u536B\u8230",
    hull: "frigate",
    role: "\u8230\u961F\u9632\u7A7A",
    tag: "\u514B\u5236\u5BFC\u5F39 / \u8230\u8F7D\u673A",
    desc: "\u516D\u95E8\u9AD8\u5C04\u901F\u5C0F\u70AE + \u70B9\u9632\u5FA1\u9635\u5217\uFF0C\u5BFC\u5F39\u4E0E\u8230\u8F7D\u673A\u8FDB\u5165 3.6km \u5C31\u4F1A\u88AB\u6495\u788E\uFF0C\u4F46\u6253\u4E0D\u52A8\u91CD\u7532\u3002",
    unlock: "kill",
    cost: 140,
    buildTime: 24,
    shield: 980,
    armor: 1500,
    structure: 1150,
    capacitor: 320,
    recharge: 11,
    speed: 160,
    agility: 0.4,
    turret: "small",
    turrets: 6,
    damage: 22,
    cycle: 1.8,
    range: 3600,
    modules: ["paint"],
    pdc: 0.55,
    hangar: 0,
    tp: ["++ \u70B9\u9632\u5FA1\u6548\u7387", "++ \u88C5\u7532\u539A\u5EA6", "++ \u8FFD\u8E2A\u901F\u5EA6"]
  },
  AH370: {
    id: "AH370",
    name: "AH-370 \u7535\u5B50\u6218\u62A4\u536B\u8230",
    hull: "frigate",
    role: "\u7535\u5B50\u538B\u5236",
    tag: "ECM / WEB \u6293\u4EBA",
    desc: "\u706B\u529B\u8D2B\u5F31\uFF0C\u4F46\u5E26 ECM \u4E0E\u505C\u6EDE\u7F20\u7ED5\uFF1A\u5148\u9501\u6B7B\u518D\u7F20\u7ED5\uFF0C\u628A\u843D\u5355\u7684\u5927\u8239\u9489\u5728\u539F\u5730\u7B49\u4E3B\u529B\u6536\u5272\u3002",
    unlock: "beacon",
    cost: 150,
    buildTime: 26,
    shield: 850,
    armor: 1250,
    structure: 1e3,
    capacitor: 420,
    recharge: 16,
    speed: 175,
    agility: 0.46,
    turret: "small",
    turrets: 2,
    damage: 26,
    cycle: 4,
    range: 4e3,
    modules: ["web", "ecm", "paint"],
    pdc: 0.1,
    hangar: 0,
    tp: ["++ ECM \u6210\u529F\u7387", "++ \u7F20\u7ED5\u5F3A\u5EA6", "++ \u7535\u5BB9\u56DE\u5145"]
  },
  KV091: {
    id: "KV091",
    name: "KV-091 \u70AE\u51FB\u9A71\u9010\u8230",
    hull: "destroyer",
    role: "\u7EBF\u5217\u70AE\u51FB",
    tag: "\u53CD\u9A71\u9010 / \u53CD\u5DE1\u6D0B",
    desc: "\u516D\u95E8\u4E2D\u53E3\u5F84\u706B\u70AE\uFF0C\u7A33\u5B9A\u9AD8 DPS\uFF0C\u8230\u961F\u7EBF\u5217\u7684\u4E3B\u529B\u8F93\u51FA\uFF1B\u6015\u88AB\u62A4\u536B\u8230\u8D34\u8EAB\u7ED5\u89D2\u901F\u5EA6\u3002",
    unlock: "start",
    cost: 260,
    buildTime: 38,
    shield: 1500,
    armor: 2700,
    structure: 2e3,
    capacitor: 520,
    recharge: 17,
    speed: 140,
    agility: 0.26,
    turret: "medium",
    turrets: 6,
    damage: 95,
    cycle: 4.6,
    range: 5600,
    modules: ["paint"],
    pdc: 0.2,
    hangar: 0,
    tp: ["++ \u706B\u70AE\u4F24\u5BB3", "++ \u88C5\u7532\u6297\u6027", "++ \u5C04\u7A0B"]
  },
  KV095: {
    id: "KV095",
    name: "KV-095 \u5BFC\u5F39\u9A71\u9010\u8230",
    hull: "destroyer",
    role: "\u53CD\u8230\u5BFC\u5F39",
    tag: "\u514B\u5236\u5927\u8239 / \u9C7C\u96F7",
    desc: "\u9C7C\u96F7\u53D1\u5C04\u5DE2 + \u5C11\u91CF\u81EA\u536B\u70AE\uFF0C\u5BF9\u5DE1\u6D0B\u4EE5\u4E0A\u8230\u8239\u4F24\u5BB3\u7206\u70B8\uFF0C\u4F46\u5F39\u9053\u4F1A\u88AB\u70B9\u9632\u5FA1\u62E6\u622A\u3002",
    unlock: "kill",
    cost: 300,
    buildTime: 42,
    shield: 1450,
    armor: 2400,
    structure: 1900,
    capacitor: 560,
    recharge: 18,
    speed: 132,
    agility: 0.24,
    turret: "medium",
    turrets: 4,
    damage: 70,
    cycle: 5,
    range: 5200,
    modules: ["paint"],
    pdc: 0.1,
    hangar: 0,
    tp: ["++ \u9C7C\u96F7\u4F24\u5BB3", "++ \u53D1\u5C04\u901F\u5EA6", "++ \u7535\u5BB9\u5BB9\u91CF"]
  },
  NX770: {
    id: "NX770",
    name: "NX-770 \u91CD\u578B\u5DE1\u6D0B\u8230",
    hull: "cruiser",
    role: "\u8230\u961F\u4E2D\u575A",
    tag: "\u91CD\u7532 / \u9AD8\u706B\u529B",
    desc: "\u5BBD\u88C5\u7532\u5E26 + \u5341\u95E8\u91CD\u578B\u70AE\u4F4D\uFF0C\u80FD\u625B\u80FD\u6253\uFF1B\u8F6C\u5411\u6162\uFF0C\u88AB\u5C0F\u8239\u8D34\u4F4F\u4F1A\u5F88\u96BE\u53D7\u3002",
    unlock: "kill",
    cost: 620,
    buildTime: 64,
    shield: 3400,
    armor: 5400,
    structure: 4e3,
    capacitor: 980,
    recharge: 26,
    speed: 118,
    agility: 0.16,
    turret: "large",
    turrets: 10,
    damage: 130,
    cycle: 7.4,
    range: 6800,
    modules: ["ecm", "paint"],
    pdc: 0.25,
    hangar: 0,
    tp: ["++ \u4E3B\u70AE\u4F24\u5BB3", "++ \u88C5\u7532\u539A\u5EA6", "++ \u7535\u5BB9\u56DE\u5145"]
  },
  NX780: {
    id: "NX780",
    name: "NX-780 \u540E\u52E4\u5DE1\u6D0B\u8230",
    hull: "cruiser",
    role: "\u8FDC\u7A0B\u540E\u52E4",
    tag: "\u4F20\u7535 / \u4F20\u7532 / \u4F20\u76FE",
    desc: "\u62C6\u6389\u4E3B\u70AE\u6362\u7EF4\u4FEE\u9635\u5217\uFF0C\u80FD\u540C\u65F6\u5582\u7535\u3001\u4FEE\u7532\u3001\u8865\u76FE\uFF1B\u88AB\u5207\u6389\u5C31\u7B49\u4E8E\u6574\u6761\u6218\u7EBF\u5931\u8840\u3002",
    unlock: "beacon",
    cost: 560,
    buildTime: 60,
    shield: 3800,
    armor: 5800,
    structure: 4200,
    capacitor: 1300,
    recharge: 34,
    speed: 112,
    agility: 0.15,
    turret: "medium",
    turrets: 2,
    damage: 90,
    cycle: 5.2,
    range: 5200,
    modules: ["logi", "logi", "paint"],
    pdc: 0.2,
    hangar: 0,
    tp: ["++ \u7EF4\u4FEE\u91CF", "++ \u7EF4\u4FEE\u8DDD\u79BB", "++ \u7535\u5BB9\u6C60"]
  },
  DR500: {
    id: "DR500",
    name: "DR-500 \u6218\u5217\u5DE1\u6D0B\u8230",
    hull: "battlecruiser",
    role: "\u65D7\u8230\u72D9\u51FB",
    tag: "\u8F68\u9053\u70AE / \u9AD8\u8017\u7535",
    desc: "\u56DB\u95E8\u8F68\u9053\u70AE\uFF0C\u4E00\u53D1\u80FD\u6380\u6389\u5DE1\u6D0B\u8230\u534A\u5C42\u88C5\u7532\uFF1B\u6BCF\u8F6E\u9F50\u5C04\u62BD\u5E72\u7535\u5BB9\uFF0C\u65AD\u7535\u5C31\u662F\u9776\u5B50\u3002",
    unlock: "carrier",
    cost: 1400,
    buildTime: 132,
    shield: 7200,
    armor: 11800,
    structure: 9200,
    capacitor: 2200,
    recharge: 38,
    speed: 96,
    agility: 0.09,
    turret: "capital",
    turrets: 14,
    damage: 240,
    cycle: 9.5,
    range: 9200,
    modules: ["ecm"],
    pdc: 0.3,
    hangar: 0,
    tp: ["++ \u8F68\u9053\u70AE\u4F24\u5BB3", "++ \u7ED3\u6784\u5F3A\u5EA6", "++ \u7535\u5BB9\u56DE\u5145"]
  },
  SC880: {
    id: "SC880",
    name: "SC-880 \u8230\u961F\u822A\u6BCD",
    hull: "carrier",
    role: "\u8230\u961F\u822A\u6BCD",
    tag: "\u7EAF\u673A\u5E93 / \u5236\u7A7A",
    desc: "\u62C6\u6389\u81EA\u536B\u70AE\u6362\u673A\u5E93\u5BB9\u91CF\uFF1A\u62E6\u622A\u673A + \u8F70\u70B8\u673A\u4E2D\u961F\uFF0C\u81EA\u8EAB\u51E0\u4E4E\u65E0\u706B\u529B\uFF0C\u5FC5\u987B\u8EB2\u5728\u6218\u7EBF\u540E\u65B9\u3002",
    unlock: "kill",
    cost: 1200,
    buildTime: 118,
    shield: 5400,
    armor: 6400,
    structure: 7800,
    capacitor: 1800,
    recharge: 33,
    speed: 104,
    agility: 0.11,
    turret: "small",
    turrets: 2,
    damage: 30,
    cycle: 3.6,
    range: 3200,
    modules: ["paint"],
    pdc: 0.35,
    hangar: 6,
    tp: ["++ \u673A\u5E93\u5BB9\u91CF", "++ \u8230\u8F7D\u673A\u4F24\u5BB3", "++ \u7ED3\u6784\u5F3A\u5EA6"]
  },
  SC890: {
    id: "SC890",
    name: "SC-890 \u7A81\u51FB\u822A\u6BCD",
    hull: "carrier",
    role: "\u7A81\u51FB\u822A\u6BCD",
    tag: "\u673A\u5E93 + \u5BFC\u5F39",
    desc: "\u534A\u673A\u5E93\u534A\u5BFC\u5F39\u8231\uFF1A\u653E\u4E00\u961F\u622A\u51FB\u673A\uFF0C\u540C\u65F6\u7528\u5BFC\u5F39\u8865\u5200\uFF0C\u80FD\u9876\u5230\u6218\u7EBF\u8FB9\u7F18\u81EA\u5DF1\u6253\u8F93\u51FA\u3002",
    unlock: "beacon",
    cost: 1350,
    buildTime: 126,
    shield: 5600,
    armor: 7e3,
    structure: 8200,
    capacitor: 1900,
    recharge: 34,
    speed: 106,
    agility: 0.11,
    turret: "medium",
    turrets: 4,
    damage: 90,
    cycle: 5.2,
    range: 5400,
    modules: ["paint", "ecm"],
    pdc: 0.3,
    hangar: 3,
    tp: ["++ \u5BFC\u5F39\u4F24\u5BB3", "++ \u673A\u5E93\u5BB9\u91CF", "++ \u88C5\u7532\u6297\u6027"]
  }
};
var MODEL_ORDER = [
  "AH350",
  "AH360",
  "AH370",
  "KV091",
  "KV095",
  "NX770",
  "NX780",
  "DR500",
  "SC880",
  "SC890"
];
var STANCE = {
  standard: { speed: 1, damage: 1, range: 1, label: "\u6807\u51C6" },
  evade: { speed: 1.35, damage: 0.7, range: 0.85, label: "\u5168\u901F\u89C4\u907F" },
  siege: { speed: 0, damage: 1.25, range: 1.2, label: "\u70AE\u51FB\u59FF\u6001" },
  orbit: { speed: 0.9, damage: 1, range: 1.05, label: "\u73AF\u7ED5" }
};
var FORMATION_GAP = 1.9;

// shared/src/combat/damage.ts
function createBreakdown() {
  return { shield: 0, armor: 0, structure: 0, leakToStructure: false };
}
function resetBreakdown(b) {
  b.shield = 0;
  b.armor = 0;
  b.structure = 0;
  b.leakToStructure = false;
}
function applyDamage(target, amount, type, now, out) {
  resetBreakdown(out);
  if (amount <= 0) return out;
  target.lastHitAt = now;
  let remaining = amount;
  if (target.shield > 0) {
    const raw = remaining * RESIST.shield[type];
    const absorbed = Math.min(target.shield, raw);
    target.shield -= absorbed;
    out.shield = absorbed;
    remaining -= absorbed / RESIST.shield[type];
  }
  if (remaining > 0 && target.armor > 0) {
    const raw = remaining * RESIST.armor[type];
    const absorbed = Math.min(target.armor, raw);
    target.armor -= absorbed;
    out.armor = absorbed;
    remaining -= absorbed / RESIST.armor[type];
  }
  if (remaining > 0 && target.structure > 0) {
    const absorbed = Math.min(target.structure, remaining);
    target.structure -= absorbed;
    out.structure = absorbed;
    out.leakToStructure = true;
  }
  return out;
}
function effectiveHp(t, type) {
  return t.shield / RESIST.shield[type] + t.armor / RESIST.armor[type] + t.structure;
}

// shared/src/sim/drones.ts
var EVENT_CAP = 160;
var Drone = class {
  id;
  ownerId;
  team;
  kind;
  x;
  z;
  heading = 0;
  hp;
  alive = true;
  targetId = -1;
  timer = 0;
  /** 环绕目标的相位，避免整个中队挤成一个点 */
  slot = 0;
  constructor(id, ownerId, team, kind, x, z) {
    this.id = id;
    this.ownerId = ownerId;
    this.team = team;
    this.kind = kind;
    this.x = x;
    this.z = z;
    this.hp = DRONES[kind].hp;
  }
};
var DroneFleet = class {
  drones = [];
  events = Array.from({ length: EVENT_CAP }, () => ({ x1: 0, z1: 0, x2: 0, z2: 0, hit: false }));
  eventCount = 0;
  nextId = 0;
  bd = createBreakdown();
  /** 给一艘航母放一个中队（默认 4 拦截机 + 2 轰炸机） */
  spawnSquadron(owner) {
    const n = DRONES.squadron.interceptor + DRONES.squadron.bomber;
    for (let i = 0; i < n; i++) {
      const kind = i < DRONES.squadron.interceptor ? "interceptor" : "bomber";
      const a = i / n * Math.PI * 2;
      const dr = new Drone(
        this.nextId++,
        owner.id,
        owner.team,
        kind,
        owner.x + Math.cos(a) * 60,
        owner.z + Math.sin(a) * 60
      );
      dr.slot = a;
      this.drones.push(dr);
    }
    return n;
  }
  spawnLogiWing(owner, count = 3) {
    for (let i = 0; i < count; i++) {
      const a = i / count * Math.PI * 2;
      this.drones.push(new Drone(
        this.nextId++,
        owner.id,
        owner.team,
        "logi",
        owner.x + Math.cos(a) * 50,
        owner.z + Math.sin(a) * 50
      ));
    }
    return count;
  }
  aliveCount() {
    let n = 0;
    for (const d of this.drones) if (d.alive) n++;
    return n;
  }
  aliveOf(ownerId) {
    let n = 0;
    for (const d of this.drones) if (d.alive && d.ownerId === ownerId) n++;
    return n;
  }
  pickTarget(d, ships) {
    let best = -1;
    let bestScore = Infinity;
    if (d.kind === "logi") {
      for (const s of ships) {
        if (!s.alive || s.team !== d.team) continue;
        const score = Math.min(s.shield / s.shieldMax, (s.armor + s.structure) / (s.armorMax + s.structureMax));
        if (score < bestScore) {
          bestScore = score;
          best = s.id;
        }
      }
      return best;
    }
    for (const s of ships) {
      if (!s.alive || s.team === d.team) continue;
      const dist = Math.hypot(s.x - d.x, s.z - d.z);
      const score = d.kind === "bomber" ? dist - s.profile.length * 6 : dist;
      if (score < bestScore) {
        bestScore = score;
        best = s.id;
      }
    }
    return best;
  }
  /** 推进全部无人机；返回本 tick 新增击杀数 */
  tick(dt, ships, now) {
    this.eventCount = 0;
    let kills = 0;
    for (const d of this.drones) {
      if (!d.alive) continue;
      const owner = ships[d.ownerId];
      if (!owner || !owner.alive) {
        d.alive = false;
        continue;
      }
      const prof = DRONES[d.kind];
      let t = d.targetId >= 0 ? ships[d.targetId] : void 0;
      if (!t || !t.alive || (d.kind === "logi" ? t.team !== d.team : t.team === d.team)) {
        d.targetId = this.pickTarget(d, ships);
        t = d.targetId >= 0 ? ships[d.targetId] : void 0;
      }
      if (!t) {
        const dx2 = owner.x - d.x;
        const dz2 = owner.z - d.z;
        const len2 = Math.hypot(dx2, dz2);
        if (len2 > 80) {
          d.heading = Math.atan2(dz2, dx2);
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
        const step2 = prof.speed * dt;
        d.x += Math.cos(d.heading) * step2;
        d.z += Math.sin(d.heading) * step2;
      } else {
        const r = prof.range * 0.62;
        const ax = t.x + Math.cos(d.slot + now * 0.35) * r;
        const az = t.z + Math.sin(d.slot + now * 0.35) * r;
        const ox = ax - d.x;
        const oz = az - d.z;
        const olen = Math.hypot(ox, oz);
        if (olen > 10) {
          d.heading = Math.atan2(oz, ox);
          const step2 = prof.speed * 0.6 * dt;
          d.x += Math.cos(d.heading) * Math.min(step2, olen);
          d.z += Math.sin(d.heading) * Math.min(step2, olen);
        } else {
          d.heading = Math.atan2(dz, dx);
        }
      }
      d.timer -= dt;
      if (d.timer > 0 || len > prof.range) continue;
      d.timer = d.kind === "logi" ? DRONES.logi.cycle : d.kind === "bomber" ? DRONES.bomber.cycle : DRONES.interceptor.cycle;
      if (d.kind === "logi") {
        const heal = DRONES.logi.heal;
        t.shield = Math.min(t.shieldMax, t.shield + heal);
        t.armor = Math.min(t.armorMax, t.armor + heal * 0.6);
        this.emit(d, t, true);
        continue;
      }
      const hit = Math.random() < (d.kind === "bomber" ? 0.72 : 0.88);
      this.emit(d, t, hit);
      if (!hit) continue;
      const dmg = d.kind === "bomber" ? DRONES.bomber.damage : DRONES.interceptor.damage;
      if (!t.invulnerable) applyDamage(t, dmg, d.kind === "bomber" ? "explosive" : "kinetic", now, this.bd);
      if (t.isDead && t.alive) {
        t.alive = false;
        t.targetId = -1;
        kills++;
      }
    }
    return kills;
  }
  emit(d, t, hit) {
    if (this.eventCount >= EVENT_CAP) return;
    const e = this.events[this.eventCount];
    if (!e) return;
    e.x1 = d.x;
    e.z1 = d.z;
    e.x2 = t.x;
    e.z2 = t.z;
    e.hit = hit;
    this.eventCount++;
  }
};

// shared/src/combat/capacitor.ts
function createCapacitor(capMax, capRecharge) {
  return { cap: capMax, capMax, capRecharge };
}
function rechargeRate(c) {
  if (c.capMax <= 0) return 0;
  const r = Math.min(1, Math.max(0, c.cap / c.capMax));
  return 4 * c.capRecharge * (Math.sqrt(r) - r);
}
function recharge(c, dt) {
  const before = c.cap;
  c.cap = Math.min(c.capMax, c.cap + rechargeRate(c) * dt);
  return c.cap - before;
}
function spend(c, amount) {
  if (amount <= 0) return true;
  if (c.cap < amount) return false;
  c.cap -= amount;
  return true;
}

// shared/src/combat/ewar.ts
function createEwar() {
  return { jammed: 0, webbed: 0, painted: 0 };
}
function tickEwar(e, dt) {
  e.jammed = Math.max(0, e.jammed - dt);
  e.webbed = Math.max(0, e.webbed - dt);
  e.painted = Math.max(0, e.painted - dt);
}
var ECM_DURATION = 6;
var WEB_DURATION = 5;
var PAINT_DURATION = 8;
function tryJam(e, rng) {
  if (rng() > EWAR.ecmLockBreakChance) return false;
  e.jammed = ECM_DURATION;
  return true;
}
function applyWeb(e) {
  e.webbed = WEB_DURATION;
}
function applyPaint(e) {
  e.painted = PAINT_DURATION;
}
function speedMultiplier(e) {
  return e.webbed > 0 ? EWAR.webSpeedFactor : 1;
}
function signatureMultiplier(e) {
  return e.painted > 0 ? 1 + EWAR.targetPaintBonus : 1;
}

// shared/src/sim/ship.ts
var Ship = class {
  id;
  hull;
  profile;
  modelId;
  turret;
  /** 型号上限（不走船体默认值，型号树才是唯一数值源） */
  shieldMax;
  armorMax;
  structureMax;
  /** 型号射程 / 单发 / 射击间隔 */
  gunRange;
  gunDamage;
  gunCycle;
  turretTimers;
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
  stance = "standard";
  shield;
  armor;
  structure;
  cap;
  ewar = createEwar();
  targetId = -1;
  /** 模块配装：默认按舰型给，后勤型护卫舰只带传电/传甲/传盾 */
  team;
  modules;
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
  minePhase = "idle";
  fieldId = -1;
  /** 跃迁：剩余秒数与终点（>0 时接管移动，速度 ×8） */
  warpT = 0;
  warpX = 0;
  warpZ = 0;
  variant;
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
  flightMode = "stop";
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
  constructor(id, hull, x, z, heading = 0, variant = "combat", team = 0, model) {
    this.id = id;
    this.hull = hull;
    this.profile = HULLS[hull];
    this.modelId = model ?? (hull === "frigate" ? "AH350" : hull === "destroyer" ? "KV091" : hull === "cruiser" ? "NX770" : hull === "battlecruiser" ? "DR500" : "SC880");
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
    this.modules = variant === "logi" ? ["logi", "logi"] : variant === "miner" ? [] : m.modules;
    this.team = team;
  }
  /** 当前信号半径（含目标标记放大） */
  get signature() {
    return SIGNATURE[this.hull] * signatureMultiplier(this.ewar);
  }
  /** 当前最高速度（含停滞缠绕削减与姿态修正） */
  get maxSpeed() {
    const base = MODELS[this.modelId].speed;
    return base * STANCE[this.stance].speed * speedMultiplier(this.ewar) * this.throttle;
  }
  /** 姿态给出的火力 / 射程乘数 */
  get stanceDamage() {
    return STANCE[this.stance].damage;
  }
  get stanceRange() {
    return STANCE[this.stance].range;
  }
  get capPercent() {
    return this.cap.capMax > 0 ? this.cap.cap / this.cap.capMax : 0;
  }
  /** 锁定进度：EVE 里锁定不是瞬间的，1.6 秒后才允许开火 */
  tickLock(dt, ships) {
    if (this.lockTarget >= 0) {
      const t = ships[this.lockTarget];
      if (!t || !t.alive) {
        this.lockTarget = -1;
        this.lockedTarget = -1;
        this.lockTimer = 0;
      } else {
        this.lockTimer += dt;
        if (this.lockTimer >= 1.6) this.lockedTarget = this.lockTarget;
      }
    }
    if (this.lockedTarget >= 0 && !ships[this.lockedTarget]?.alive) this.lockedTarget = -1;
  }
  /** 每秒位移 + 电容回充 + 护盾回充 + EWAR 计时。武器结算在 World 里做。 */
  step(dt, now) {
    if (this.docked) {
      this.vx = 0;
      this.vz = 0;
      recharge(this.cap, dt);
      return;
    }
    if (this.warpT > 0) {
      const boost = 8 * Math.min(1, this.warpT / 0.35 + 0.25);
      const spd2 = MODELS[this.modelId].speed * boost;
      this.vx = Math.cos(this.heading) * spd2;
      this.vz = Math.sin(this.heading) * spd2;
      this.x += this.vx * dt;
      this.z += this.vz * dt;
      this.warpT -= dt;
      if (this.warpT <= 0) {
        this.warpT = 0;
        this.hasMove = false;
        this.throttle = 0;
      }
      recharge(this.cap, dt);
      tickEwar(this.ewar, dt);
      return;
    }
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
  retrofit(hp, damage, cap) {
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
  tryFire() {
    return spend(this.cap, this.turret.capCost);
  }
  get isDead() {
    return this.structure <= 0;
  }
};

// shared/src/net/snapshot.ts
var KIND_ORDER = ["interceptor", "bomber", "logi"];
function encode(world) {
  const ships = [];
  let fr = 0;
  let ho = 0;
  for (const s of world.ships) {
    if (s.alive) {
      if (s.team === 0) fr++;
      else ho++;
    }
    const e = (s.ewar.webbed > 0 ? 1 : 0) | (s.ewar.painted > 0 ? 2 : 0) | (s.ewar.jammed > 0 ? 4 : 0);
    ships.push([
      s.id,
      Math.round(s.x),
      Math.round(s.z),
      Math.round(s.heading * 1e3),
      s.alive ? 1 : 0,
      Math.round(s.shield / s.shieldMax * 100),
      Math.round(s.armor / s.armorMax * 100),
      Math.round(s.structure / s.structureMax * 100),
      Math.round(s.capPercent * 100),
      s.targetId,
      e,
      s.docked ? 1 : 0,
      s.weaponsOn ? 1 : 0,
      s.lockedTarget,
      Math.round(s.cargo / Math.max(1, s.cargoMax) * 100),
      s.mining ? 1 : 0,
      ["stop", "approach", "orbit", "keep"].indexOf(s.flightMode),
      MODEL_ORDER.indexOf(s.modelId),
      s.team,
      Math.min(1, s.lockTimer / 1.6)
    ]);
  }
  const drones = [];
  for (const d of world.drones.drones) {
    if (!d.alive) continue;
    drones.push([KIND_ORDER.indexOf(d.kind), d.team, Math.round(d.x), Math.round(d.z), Math.round(d.heading * 1e3)]);
  }
  const fields = world.fields.map((f) => [f.id, Math.round(f.ore)]);
  const wrecks = world.wrecks.map((w) => [Math.round(w.x), Math.round(w.z), Math.round(w.amount)]);
  const ev = [];
  for (let i = 0; i < world.eventCount; i++) {
    const e = world.events[i];
    if (e) ev.push([e.fromId, e.toId, e.hit ? 1 : 0]);
  }
  return {
    tick: world.stats.tick,
    ships,
    drones,
    ev,
    fr,
    ho,
    fields,
    wrecks,
    ore: [world.economy.ore[0], world.economy.ore[1]]
  };
}

// shared/src/sim/orders.ts
function computeSlots(count, formation, unitLength, out = []) {
  out.length = 0;
  const gap = unitLength * FORMATION_GAP;
  for (let i = 0; i < count; i++) {
    if (formation === "line") {
      out.push({ fx: 0, rx: (i - (count - 1) / 2) * gap });
    } else if (formation === "column") {
      out.push({ fx: -i * gap, rx: 0 });
    } else if (formation === "wedge") {
      const rank = Math.ceil(i / 2);
      const side = i === 0 ? 0 : i % 2 === 1 ? -1 : 1;
      out.push({ fx: -rank * gap * 0.8, rx: side * rank * gap * 1.05 });
    } else {
      const r = Math.max(gap, gap * count / (Math.PI * 2));
      const a = i / count * Math.PI * 2;
      out.push({ fx: Math.cos(a) * r, rx: Math.sin(a) * r });
    }
  }
  return out;
}
function issueWarp(ships, targetX, targetZ) {
  let n = 0;
  const alive = ships.filter((s) => s.alive);
  const cols = Math.ceil(Math.sqrt(alive.length));
  alive.forEach((s, i) => {
    const gx = (i % cols - (cols - 1) / 2) * (s.profile.length * 1.4);
    const gz = (Math.floor(i / cols) - (Math.ceil(alive.length / cols) - 1) / 2) * (s.profile.length * 1.4);
    const tx = targetX + gx;
    const tz = targetZ + gz;
    const d = Math.hypot(tx - s.x, tz - s.z);
    if (d < 40) return;
    s.heading = Math.atan2(tz - s.z, tx - s.x);
    s.warpX = tx;
    s.warpZ = tz;
    s.warpT = d / (s.profile.speed * 8) + 0.5;
    s.hasMove = false;
    s.throttle = 0;
    s.targetId = -1;
    n++;
  });
  return n;
}
function slotToWorld(slot, heading, cx, cz) {
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);
  return {
    x: cx + slot.fx * cos - slot.rx * sin,
    z: cz + slot.fx * sin + slot.rx * cos
  };
}
function issueMove(ships, targetX, targetZ, heading, formation = "line") {
  const alive = ships.filter((s) => s.alive);
  if (!alive.length) return { formation, heading };
  let longest = 0;
  for (const s of alive) longest = Math.max(longest, s.profile.length);
  const slots = computeSlots(alive.length, formation, longest);
  alive.forEach((s, i) => {
    const slot = slots[i];
    if (!slot) return;
    const p = slotToWorld(slot, heading, targetX, targetZ);
    s.moveX = p.x;
    s.moveZ = p.z;
    s.hasMove = true;
    s.throttle = 1;
    s.targetId = -1;
  });
  return { formation, heading };
}
function issueAttack(ships, targetId) {
  let n = 0;
  for (const s of ships) {
    if (!s.alive) continue;
    s.targetId = targetId;
    s.hasMove = false;
    n++;
  }
  return n;
}
function applyStance(ships, stance) {
  for (const s of ships) if (s.alive) s.stance = stance;
}

// shared/src/sim/modules.ts
function dist2(a, b) {
  return (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
}
function issueModule(ships, targetId, kind) {
  let n = 0;
  for (const s of ships) {
    if (!s.alive || !s.modules.includes(kind)) continue;
    if (kind === "web") s.webTarget = targetId;
    else if (kind === "paint") s.paintTarget = targetId;
    else if (kind === "ecm") s.ecmTarget = targetId;
    else s.logiTarget = targetId;
    n++;
  }
  return n;
}
function pickLogiTarget(ships, self) {
  let best = -1;
  let worst = 1;
  for (const o of ships) {
    if (!o.alive || o === self) continue;
    if (dist2(o, self) > LOGISTICS.range ** 2) continue;
    const worstSelf = Math.min(
      o.shield / o.shieldMax,
      (o.armor + o.structure) / (o.armorMax + o.structureMax)
    );
    if (worstSelf < worst) {
      worst = worstSelf;
      best = o.id;
    }
  }
  return best;
}
function targetOf(ships, id) {
  const t = ships[id];
  return t && t.alive ? t : null;
}
function tickModules(ships, s, dt, rng) {
  const mods = s.modules;
  if (!mods.length) return;
  if (s.webTarget >= 0) {
    const t = targetOf(ships, s.webTarget);
    if (!t || dist2(s, t) > MODULE.web.range ** 2) s.webTarget = -1;
    else {
      s.webTimer -= dt;
      if (s.webTimer <= 0 && spend(s.cap, MODULE.web.capCost)) {
        applyWeb(t.ewar);
        s.webTimer = MODULE.web.cycle;
      }
    }
  }
  if (s.paintTarget >= 0) {
    const t = targetOf(ships, s.paintTarget);
    if (!t || dist2(s, t) > MODULE.paint.range ** 2) s.paintTarget = -1;
    else {
      s.paintTimer -= dt;
      if (s.paintTimer <= 0 && spend(s.cap, MODULE.paint.capCost)) {
        applyPaint(t.ewar);
        s.paintTimer = MODULE.paint.cycle;
      }
    }
  }
  if (s.ecmTarget >= 0) {
    const t = targetOf(ships, s.ecmTarget);
    if (!t || dist2(s, t) > MODULE.ecm.range ** 2) s.ecmTarget = -1;
    else {
      s.ecmTimer -= dt;
      if (s.ecmTimer <= 0 && spend(s.cap, MODULE.ecm.capCost)) {
        tryJam(t.ewar, rng);
        s.ecmTimer = MODULE.ecm.cycle;
      }
    }
  }
  if (s.logiTarget >= 0) {
    const t = targetOf(ships, s.logiTarget);
    if (!t || dist2(s, t) > MODULE.logi.range ** 2) s.logiTarget = -1;
    else {
      s.logiTimer -= dt;
      const cost = LOGISTICS.capCostPerSec * LOGISTICS.cycle;
      if (s.logiTimer <= 0 && spend(s.cap, cost)) {
        const c = LOGISTICS.cycle;
        t.shield = Math.min(t.shieldMax, t.shield + LOGISTICS.shieldRepair * c);
        t.armor = Math.min(t.armorMax, t.armor + LOGISTICS.armorRepair * c);
        t.cap.cap = Math.min(t.cap.capMax, t.cap.cap + LOGISTICS.capTransfer * c);
        s.logiTimer = LOGISTICS.cycle;
      }
    }
  }
}
function autoLogi(ships) {
  let n = 0;
  for (const s of ships) {
    if (!s.alive || !s.modules.includes("logi")) continue;
    const t = pickLogiTarget(ships, s);
    if (t >= 0) {
      s.logiTarget = t;
      n++;
    }
  }
  return n;
}

// shared/src/rng.ts
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next2() {
    a = a + 1831565813 >>> 0;
    let t = a;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// shared/src/sim/warzone.ts
var WARZONE = {
  /** 母站被动矿产（每队每秒） */
  passiveOre: 0.55,
  /** 占领信标需要的持续存在秒数 */
  holdTime: 8,
  /** 信标半径 */
  radius: 320,
  /** 信标增益：跃迁 / 采矿 / 雷达 */
  warpBuff: 0.15,
  mineBuff: 0.2,
  radarBuff: 0.35,
  /** 私掠者（PVE）刷新：初始每片 2 队，每 90 秒补 1 队，上限 4 队 */
  pirateFleets: 2,
  pirateInterval: 90,
  pirateCap: 4
};
var BEACON_SITES = [
  [-1180, 980, "warp", "\u8DC3\u8FC1\u4FE1\u6807"],
  [0, 0, "mine", "\u91C7\u77FF\u4FE1\u6807"],
  [1180, -980, "radar", "\u96F7\u8FBE\u4FE1\u6807"]
];
function spawnBeacons() {
  return BEACON_SITES.map(([x, z], i) => ({ id: i, x, z, r: WARZONE.radius, owner: -1, progress: 0 }));
}
function beaconBuff(world, team, kind) {
  const idx = BEACON_SITES.findIndex((b2) => b2[2] === kind);
  const b = idx >= 0 ? world.beacons[idx] : void 0;
  return b !== void 0 && b.owner === team ? 1 : 0;
}
function tickWarzone(world, dt) {
  for (const team of [0, 1]) {
    const rate = WARZONE.passiveOre * (1 + beaconBuff(world, team, "mine") * WARZONE.mineBuff);
    world.economy.ore[team] = (world.economy.ore[team] ?? 0) + rate * dt;
  }
  for (const b of world.beacons) {
    let t0 = 0;
    let t1 = 0;
    let t2 = 0;
    for (const s of world.ships) {
      if (!s.alive || s.variant !== "combat") continue;
      if (Math.hypot(s.x - b.x, s.z - b.z) > b.r) continue;
      if (s.team === 0) t0++;
      else if (s.team === 1) t1++;
      else t2++;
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
function spawnPirateFleet(world, n) {
  const rng = world.rng;
  const side = n % 2 === 0 ? 1 : -1;
  const bx = side * (2200 + rng() * 300);
  const bz = (rng() * 2 - 1) * 1400;
  const out = [];
  const hulls = [
    ["frigate", "AH350"],
    ["frigate", "AH360"],
    ["destroyer", "KV091"]
  ];
  for (const [hull, model] of hulls) {
    const s = new Ship(
      world.ships.length,
      hull,
      bx + (rng() * 2 - 1) * 90,
      bz + (rng() * 2 - 1) * 90,
      side > 0 ? Math.PI : 0,
      "combat",
      2,
      model
    );
    world.add(s);
    out.push(s);
  }
  return out;
}
function pirateAI(world, dt) {
  world.pirateTimer += dt;
  if (world.pirateTimer < 3) return;
  world.pirateTimer = 0;
  for (const p of world.ships) {
    if (!p.alive || p.team !== 2) continue;
    let best = null;
    let bestD = Infinity;
    for (const s of world.ships) {
      if (!s.alive || s.team === 2) continue;
      const d = (s.x - p.x) ** 2 + (s.z - p.z) ** 2;
      const bias = s.variant === "miner" ? 0.5 : 1;
      if (d * bias < bestD) {
        bestD = d * bias;
        best = s;
      }
    }
    const st = world.stations[0];
    const safe = !!best && !!st && Math.hypot(best.x - st.x, best.z - st.z) < 900;
    if (best && !safe && bestD < 2600 ** 2) {
      p.targetId = best.id;
      p.hasMove = true;
      p.moveX = best.x;
      p.moveZ = best.z;
      p.throttle = 1;
    }
  }
}

// shared/src/sim/scenario.ts
var LAYOUT = [
  ["battlecruiser", 0, 0, "DR500"],
  ["cruiser", 0, -235, "NX770"],
  ["cruiser", 0, 235, "NX780"],
  ["carrier", -165, -60, "SC880"],
  ["destroyer", -170, -330, "KV091"],
  ["destroyer", -170, 300, "KV095"],
  ["destroyer", -285, 120, "KV091"],
  ["frigate", -300, -390, "AH350"],
  ["frigate", -300, -180, "AH360"],
  ["frigate", -300, 180, "AH370"],
  ["frigate", -300, 390, "AH350"],
  ["cruiser", -285, -60, "NX770"]
];
var LOGI_OFFSET = 430;
var LOGI_Z = -760;
var SIDE_BASE = 880;
function spawnSide(world, baseX, team, rng) {
  const dir = team === 0 ? 1 : -1;
  const heading = team === 0 ? 0 : Math.PI;
  const out = [];
  for (const [hull, dx, dz, model] of LAYOUT) {
    const x = baseX + dx * dir;
    const z = dz + (rng() * 40 - 20);
    const s = world.add(new Ship(world.ships.length, hull, x, z, heading, "combat", team, model));
    out.push(s);
  }
  out.push(world.add(new Ship(world.ships.length, "frigate", baseX - LOGI_OFFSET * dir, LOGI_Z, heading, "logi", team)));
  return out;
}
var ORE_FIELDS = [
  { x: -1680, z: -1260, r: 420, total: 9e3 },
  { x: 1680, z: 1260, r: 450, total: 12e3 }
];
var STATIONS = [
  { team: 0, x: -880, z: -760 },
  { team: 1, x: 880, z: 760 }
];
function spawnMiners(world, team) {
  const st = STATIONS[team];
  const dir = team === 0 ? 1 : -1;
  const out = [];
  for (let i = 0; i < 3; i++) {
    const s = world.add(new Ship(
      world.ships.length,
      "frigate",
      st.x - dir * (90 + i * 55),
      st.z + (i - 1) * 70,
      team === 0 ? 0 : Math.PI,
      "miner",
      team
    ));
    out.push(s);
  }
  return out;
}
function spawnScenario(world, seed = 7) {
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
  for (const st of STATIONS) {
    const m = new Ship(
      world.ships.length,
      "carrier",
      st.x + (st.team === 0 ? 260 : -260),
      st.z + (st.team === 0 ? 120 : -120),
      st.team === 0 ? 0 : Math.PI,
      "combat",
      st.team,
      "SC880"
    );
    m.invulnerable = true;
    m.throttle = 0;
    m.hasMove = false;
    world.add(m);
  }
  for (let i = 0; i < 2; i++) spawnPirateFleet(world, i);
}

// shared/src/combat/tracking.ts
function angularVelocity(distance, transversal) {
  if (distance <= 1e-6) return 0;
  return transversal / distance;
}
function hitChance(turret, distance, transversal, targetSig, locked = true) {
  if (!locked) return 0;
  const a = angularVelocity(distance, transversal);
  const sigRatio = turret.sigRes / Math.max(1e-6, targetSig);
  const angularTerm = a / Math.max(1e-6, turret.tracking) * sigRatio;
  const rangeTerm = Math.max(0, distance - turret.optimal) / Math.max(1e-6, turret.falloff);
  const exponent = angularTerm * angularTerm + rangeTerm * rangeTerm;
  return Math.pow(0.5, exponent);
}
function damageQuality(roll, chance) {
  const u = roll * (0.35 + 0.65 * (1 - chance));
  return Math.pow(0.5, u * u * 2.2);
}
function transversalOf(dx, dz, distance, vx, vz) {
  if (distance <= 1e-6) return 0;
  const ux = dx / distance;
  const uz = dz / distance;
  return Math.abs(vx * uz - vz * ux);
}

// shared/src/sim/mining.ts
function tickMining(world, dt) {
  const ships = world.ships;
  for (const s of ships) {
    if (!s.alive || s.variant !== "miner") continue;
    if (s.warpT > 0) continue;
    const station = world.stations[s.team];
    if (!station) continue;
    if (s.cargo >= ECONOMY.cargo && s.minePhase !== "toStation") s.minePhase = "toStation";
    if (s.minePhase === "idle" || s.minePhase === "toField") {
      if (s.minePhase === "idle" || s.fieldId < 0) {
        s.fieldId = pickField(world, s);
        s.minePhase = "toField";
      }
      const f = world.fields[s.fieldId];
      if (!f || f.ore <= 0) {
        s.fieldId = pickField(world, s);
        continue;
      }
      const dx2 = f.x - s.x;
      const dz2 = f.z - s.z;
      const d2 = Math.hypot(dx2, dz2);
      if (d2 > f.r * 0.9) {
        s.heading = Math.atan2(dz2, dx2);
        s.throttle = ECONOMY.minerSpeed;
        s.hasMove = false;
        continue;
      }
      s.minePhase = "mining";
    }
    if (s.minePhase === "mining") {
      const f = world.fields[s.fieldId];
      if (!f || f.ore <= 0) {
        s.minePhase = "toStation";
        continue;
      }
      const dx2 = s.x - f.x;
      const dz2 = s.z - f.z;
      const d2 = Math.max(1, Math.hypot(dx2, dz2));
      const inward = Math.atan2(-dz2, -dx2);
      s.heading = inward;
      const slot = s.id % 3;
      const orbitR = f.r * (0.62 + slot * 0.12);
      const tangent = Math.atan2(dz2, dx2) + Math.PI / 2;
      if (d2 > orbitR + 70) s.heading = inward;
      else if (d2 < orbitR - 70) s.heading = Math.atan2(dz2, dx2);
      else s.heading = tangent;
      s.throttle = ECONOMY.minerSpeed * 0.55;
      s.hasMove = false;
      const take = Math.min(ECONOMY.mineRate * dt, f.ore, ECONOMY.cargo - s.cargo);
      s.cargo += take;
      f.ore -= take;
      if (s.cargo >= ECONOMY.cargo) s.minePhase = "toStation";
      continue;
    }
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
      s.minePhase = "toField";
    }
  }
  for (const w of world.wrecks) {
    w.ttl -= dt;
    if (w.ttl <= 0) continue;
    for (const s of ships) {
      if (!s.alive || s.variant !== "miner" || s.team !== w.team) continue;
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
function pickField(world, s) {
  let best = 0;
  let bestD = Infinity;
  for (const f of world.fields) {
    if (f.ore <= 0) continue;
    const d = Math.hypot(f.x - s.x, f.z - s.z);
    if (d < bestD) {
      bestD = d;
      best = f.id;
    }
  }
  return best;
}
function dropCargo(world, s) {
  if (s.variant !== "miner" || s.cargo <= 0) return;
  world.wrecks.push({
    x: s.x,
    z: s.z,
    amount: s.cargo * ECONOMY.dropRatio,
    ttl: ECONOMY.wreckTtl,
    team: s.team
  });
  s.cargo = 0;
}

// shared/src/sim/world.ts
var EVENT_CAP2 = 512;
var World = class {
  ships = [];
  stats = {
    tick: 0,
    shots: 0,
    hits: 0,
    kills: 0,
    damage: 0,
    shieldDamage: 0,
    armorDamage: 0,
    structureDamage: 0,
    capStarvedTicks: 0
  };
  rng;
  now = 0;
  /** 舰载机/无人机中队（与舰船同一 tick 推进） */
  drones = new DroneFleet();
  /** 矿带、空间站与掉落的资源残骸 */
  fields = [];
  stations = [];
  wrecks = [];
  economy = { ore: [0, 0], mined: [0, 0] };
  /** 无尽战区：信标 / 私掠者 / 击杀流水 */
  beacons = spawnBeacons();
  deathLog = [];
  pirateTimer = 0;
  pirateFleetSeq = 0;
  nextPirateAt = 45;
  /** 本 tick 产生的开火事件 */
  events = Array.from({ length: EVENT_CAP2 }, () => ({ fromId: 0, toId: 0, hit: false, quality: 0 }));
  eventCount = 0;
  /** 复用对象，避免每发命中都 new */
  bd = createBreakdown();
  constructor(seed = 1337) {
    this.rng = mulberry32(seed);
  }
  add(ship) {
    this.ships.push(ship);
    return ship;
  }
  /** 推进一个固定 tick */
  tick(dt = 1 / TICK_HZ) {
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
    for (const s of this.ships) {
      if (!s.alive || s.docked) continue;
      tickModules(this.ships, s, dt, this.rng);
      if (s.hull === "carrier") {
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
      if (s.manual && (!s.weaponsOn || s.lockedTarget !== s.targetId)) continue;
      const t = this.ships[s.targetId];
      if (!t || !t.alive) {
        s.targetId = -1;
        continue;
      }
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
        const next2 = timers[i] - dt;
        timers[i] = next2;
        if (next2 > 0) continue;
        if (!s.tryFire()) {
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
        if (t.invulnerable) {
          this.stats.shots++;
          continue;
        }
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
  emitShot(fromId, toId, hit, chance) {
    if (this.eventCount >= EVENT_CAP2) return;
    const e = this.events[this.eventCount];
    if (!e) return;
    e.fromId = fromId;
    e.toId = toId;
    e.hit = hit;
    e.quality = chance;
    this.eventCount++;
  }
  /** 玩家采掘：任意舰带采矿模块都能从矿带抽取，进舱速度受电容/距离限制 */
  mineTick(s, dt) {
    if (s.cargo >= s.cargoMax) return;
    let best = -1;
    let bestD = Infinity;
    for (const f2 of this.fields) {
      if (f2.ore <= 0) continue;
      const d = Math.hypot(s.x - f2.x, s.z - f2.z) - f2.r;
      if (d < 180 && d < bestD) {
        bestD = d;
        best = f2.id;
      }
    }
    if (best < 0) return;
    const f = this.fields[best];
    const take = Math.min(ECONOMY.mineRate * dt * 0.9, f.ore, s.cargoMax - s.cargo);
    s.cargo += take;
    f.ore -= take;
  }
  /** 朝向移动目标点；EVE 的接近/环绕/保持距离也在这里结算 */
  steer(s) {
    if (s.docked) {
      s.throttle = 0;
      return;
    }
    if (s.flightMode !== "stop" && s.flightAnchor >= 0) {
      const t = this.ships[s.flightAnchor];
      if (!t || !t.alive) {
        s.flightMode = "stop";
        s.flightAnchor = -1;
        s.throttle = 0;
      } else {
        const dx2 = t.x - s.x;
        const dz2 = t.z - s.z;
        const d2 = Math.max(1, Math.hypot(dx2, dz2));
        const inbound = Math.atan2(dz2, dx2);
        const outbound = Math.atan2(-dz2, -dx2);
        if (s.flightMode === "approach") {
          if (d2 > t.profile.length * 0.5 + s.profile.length * 0.5 + 40) {
            s.heading = inbound;
            s.throttle = 1;
          } else {
            s.throttle = 0;
          }
        } else if (s.flightMode === "orbit") {
          if (d2 > s.flightRange + 90) {
            s.heading = inbound;
            s.throttle = 1;
          } else if (d2 < s.flightRange - 90) {
            s.heading = outbound;
            s.throttle = 1;
          } else {
            s.heading = inbound + Math.PI / 2;
            s.throttle = 0.55;
          }
        } else {
          if (d2 > s.flightRange + 60) {
            s.heading = inbound;
            s.throttle = 1;
          } else if (d2 < s.flightRange - 60) {
            s.heading = outbound;
            s.throttle = 1;
          } else {
            s.throttle = 0;
          }
        }
        return;
      }
    }
    if (s.variant === "miner") return;
    if (!s.hasMove) {
      s.throttle = 0;
      return;
    }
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
  run(seconds) {
    const ticks = Math.round(seconds * TICK_HZ);
    for (let i = 0; i < ticks; i++) this.tick();
    return ticks;
  }
  /** 一方的总有效血量（按电磁口径），用于估算交战胜负 */
  fleetEhp(indices) {
    let sum = 0;
    for (const i of indices) {
      const s = this.ships[i];
      if (s && s.alive) sum += effectiveHp(s, s.turret.damageType);
    }
    return sum;
  }
};

// server/src/social.ts
var Social = class {
  alliances = /* @__PURE__ */ new Map();
  offers = /* @__PURE__ */ new Map();
  owners = /* @__PURE__ */ new Map();
  chatLog = [];
  seq = 1;
  allyOf(peerId) {
    for (const [id, a] of this.alliances) {
      if (a.members.has(peerId)) return { id, name: a.name, tag: a.tag, members: [...a.members.values()] };
    }
    return null;
  }
  listAllies() {
    return [...this.alliances.entries()].map(([id, a]) => ({ id, name: a.name, tag: a.tag, members: [...a.members.values()] }));
  }
  allyMembers(id) {
    const a = this.alliances.get(id);
    return a ? [...a.members.keys()] : [];
  }
  create(peerId, name, tag, who) {
    if (this.allyOf(peerId)) return { ok: false, error: "\u4F60\u5DF2\u5728\u8054\u76DF\u5185" };
    const clean = name.trim().slice(0, 18);
    const t = tag.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5);
    if (!clean || !t) return { ok: false, error: "\u8054\u76DF\u540D\u4E0E TAG \u5FC5\u586B\uFF08TAG 2\u20135 \u4F4D\u5B57\u6BCD\u6570\u5B57\uFF09" };
    const id = `A${this.seq++}`;
    this.alliances.set(id, { name: clean, tag: t, members: /* @__PURE__ */ new Map([[peerId, who]]) });
    return { ok: true, id };
  }
  join(peerId, id, who) {
    if (this.allyOf(peerId)) return { ok: false, error: "\u4F60\u5DF2\u5728\u8054\u76DF\u5185\uFF0C\u5148\u9000\u51FA" };
    const a = this.alliances.get(id);
    if (!a) return { ok: false, error: "\u8054\u76DF\u4E0D\u5B58\u5728" };
    if (a.members.size >= 24) return { ok: false, error: "\u8054\u76DF\u5DF2\u6EE1\uFF0824\uFF09" };
    a.members.set(peerId, who);
    return { ok: true };
  }
  leave(peerId) {
    const a = this.allyOf(peerId);
    if (!a) return;
    const rec = this.alliances.get(a.id);
    rec.members.delete(peerId);
    if (!rec.members.size) this.alliances.delete(a.id);
  }
  addChat(ch, from, text, tag) {
    this.chatLog.push({ ch, from, tag, text: text.slice(0, 120), ts: Date.now() });
    if (this.chatLog.length > 80) this.chatLog.shift();
  }
  tradeOffers() {
    return [...this.offers.values()].sort((a, b) => b.at - a.at);
  }
  offer(peerId, from, team, ore) {
    if (!Number.isFinite(ore) || ore < 10 || ore > 5e3) return { ok: false, error: "\u4EA4\u6613\u77FF\u91CF 10\u20135000" };
    const id = `T${this.seq++}`;
    this.offers.set(id, { id, from, team, ore: Math.round(ore), at: Date.now() });
    this.owners.set(id, peerId);
    return { ok: true };
  }
  take(id, peerId) {
    const o = this.offers.get(id);
    if (!o) return { ok: false, error: "\u8BA2\u5355\u5DF2\u4E0D\u5B58\u5728" };
    if (this.owners.get(id) === peerId) return { ok: false, error: "\u4E0D\u80FD\u5403\u81EA\u5DF1\u7684\u6302\u5355" };
    this.offers.delete(id);
    this.owners.delete(id);
    return { ok: true, ore: o.ore, from: o.from };
  }
  cancel(id, peerId) {
    const o = this.offers.get(id);
    if (!o || this.owners.get(id) !== peerId) return null;
    this.offers.delete(id);
    this.owners.delete(id);
    return o;
  }
  /** 超过 10 分钟的挂单自动下架，矿退回原主 */
  expire(now, refund) {
    for (const [id, o] of this.offers) {
      if (now - o.at > 6e5) {
        const pid = this.owners.get(id) ?? -1;
        this.offers.delete(id);
        this.owners.delete(id);
        refund(o, pid);
      }
    }
  }
};

// server/src/room.ts
var STEP = 1 / TICK_HZ;
var LOBBY_GRACE = 2e4;
var Room = class {
  world;
  seed;
  peers = [];
  aiTimer = 0;
  tickTimer = 0;
  nextPeerId = 1;
  social = new Social();
  socialTimer = 0;
  chatAt = /* @__PURE__ */ new Map();
  constructor(seed = 20261205) {
    this.seed = seed;
    this.world = new World(seed);
    spawnScenario(this.world, seed);
    this.advance(0);
    this.advance(1);
  }
  /** 整块推进：保留开局间距整体平移，避免按舰长重排 line 阵把舰队拉成几公里 */
  advance(team) {
    const ships = this.world.ships.filter((s) => s.alive && s.team === team);
    if (!ships.length) return;
    const target = team === 0 ? -260 : 260;
    let cx = 0;
    let cz = 0;
    for (const s of ships) {
      cx += s.x;
      cz += s.z;
    }
    cx /= ships.length;
    cz /= ships.length;
    const dx = target - cx;
    if (Math.abs(dx) < 120) return;
    const heading = team === 0 ? 0 : Math.PI;
    for (const s of ships) {
      s.moveX = s.x + dx;
      s.moveZ = s.z + (0 - cz) * 0.5;
      s.hasMove = true;
      s.throttle = 1;
      s.heading = heading;
    }
  }
  /** 分配席位：有 token 且未过期就原座复归，否则给空位 */
  join(ws, token, name) {
    const now = Date.now();
    let peer = token ? this.peers.find((p) => p.token === token) : void 0;
    if (peer) {
      peer.ws = ws;
      peer.expires = 0;
      if (name) peer.name = name;
    } else {
      const free = [0, 1].find((t) => !this.peers.some((p) => p.team === t && p.ws !== null));
      const team = free ?? 0;
      peer = {
        id: this.nextPeerId++,
        team,
        token: `sf-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`,
        name,
        ws,
        expires: 0
      };
      this.peers = this.peers.filter((p) => p.ws !== null || p.expires > now);
      this.peers.push(peer);
    }
    this.send(peer, {
      t: "welcome",
      playerId: peer.id,
      team: peer.team,
      token: peer.token,
      seed: this.seed,
      tick: this.world.stats.tick,
      name: peer.name
    });
    this.sendSnapshot(peer);
    this.broadcastPeers();
    this.pushSocial(peer);
    this.send(peer, { t: "trades", list: this.social.tradeOffers() });
    for (const c of this.social.chatLog.slice(-12)) {
      this.send(peer, { t: "chat", ch: c.ch, from: c.from, tag: c.tag, text: c.text, ts: c.ts });
    }
    return peer;
  }
  leave(peer) {
    peer.ws = null;
    peer.expires = Date.now() + LOBBY_GRACE;
    this.broadcastPeers();
  }
  /** 客户端消息入口：所有指令都要先过"这是不是你的船"这一关 */
  onMessage(peer, msg) {
    if (msg.t === "ping") {
      this.send(peer, { t: "pong", ts: msg.ts });
      return;
    }
    if (msg.t === "social" || msg.t === "trade") {
      this.onSocial(peer, msg);
      return;
    }
    if (msg.t !== "cmd") return;
    this.applyCmd(peer, msg.c);
  }
  who(peer) {
    return peer.name ?? `PILOT-${peer.id}`;
  }
  /** 联盟 / 聊天 / 交易入口 */
  onSocial(peer, msg) {
    if (msg.t === "social") {
      if (msg.a === "chat") {
        const last = this.chatAt.get(peer.id) ?? 0;
        if (Date.now() - last < 700) return;
        this.chatAt.set(peer.id, Date.now());
        const text = msg.text.trim().slice(0, 120);
        if (!text) return;
        const ally = this.social.allyOf(peer.id);
        if (msg.ch === "alliance" && !ally) {
          this.send(peer, { t: "notice", text: "\u672A\u52A0\u5165\u8054\u76DF", kind: "warn" });
          return;
        }
        this.social.addChat(msg.ch, this.who(peer), text, ally?.tag);
        const line = { t: "chat", ch: msg.ch, from: this.who(peer), tag: ally?.tag, text, ts: Date.now() };
        for (const p of this.peers) {
          if (!p.ws || p.ws.readyState !== 1) continue;
          if (msg.ch === "alliance" && this.social.allyOf(p.id)?.id !== ally?.id) continue;
          this.send(p, line);
        }
      } else if (msg.a === "allyCreate") {
        const r = this.social.create(peer.id, msg.name, msg.tag, this.who(peer));
        this.send(peer, { t: "notice", text: r.ok ? `\u8054\u76DF ${msg.tag.toUpperCase()} \u5DF2\u5EFA\u7ACB` : r.error ?? "\u5931\u8D25", kind: r.ok ? "ok" : "warn" });
        this.broadcastSocial();
      } else if (msg.a === "allyJoin") {
        const r = this.social.join(peer.id, msg.id, this.who(peer));
        this.send(peer, { t: "notice", text: r.ok ? "\u5DF2\u52A0\u5165\u8054\u76DF" : r.error ?? "\u5931\u8D25", kind: r.ok ? "ok" : "warn" });
        this.broadcastSocial();
      } else {
        this.social.leave(peer.id);
        this.send(peer, { t: "notice", text: "\u5DF2\u9000\u51FA\u8054\u76DF", kind: "ok" });
        this.broadcastSocial();
      }
      return;
    }
    if (msg.a === "offer") {
      const ore = Math.round(msg.ore);
      if (!Number.isFinite(ore) || ore < 10 || ore > 5e3) {
        this.send(peer, { t: "notice", text: "\u77FF\u91CF 10\u20135000", kind: "warn" });
        return;
      }
      if ((this.world.economy.ore[peer.team] ?? 0) < ore) {
        this.send(peer, { t: "notice", text: "\u77FF\u8231\u4E0D\u8DB3", kind: "warn" });
        return;
      }
      this.world.economy.ore[peer.team] = (this.world.economy.ore[peer.team] ?? 0) - ore;
      const r = this.social.offer(peer.id, this.who(peer), peer.team, ore);
      if (!r.ok) {
        this.world.economy.ore[peer.team] = (this.world.economy.ore[peer.team] ?? 0) + ore;
        this.send(peer, { t: "notice", text: r.error ?? "\u5931\u8D25", kind: "warn" });
        return;
      }
      this.send(peer, { t: "notice", text: `\u6302\u5355 ${ore} ORE`, kind: "ok" });
      this.broadcastTrades();
    } else if (msg.a === "accept") {
      const r = this.social.take(msg.id, peer.id);
      if (!r.ok || r.ore === void 0) {
        this.send(peer, { t: "notice", text: r.error ?? "\u5931\u8D25", kind: "warn" });
        return;
      }
      this.world.economy.ore[peer.team] = (this.world.economy.ore[peer.team] ?? 0) + r.ore;
      this.send(peer, { t: "notice", text: `\u6536\u5230 ${r.ore} ORE\uFF08\u6765\u81EA ${r.from}\uFF09`, kind: "ok" });
      this.broadcastTrades();
    } else {
      const o = this.social.cancel(msg.id, peer.id);
      if (!o) {
        this.send(peer, { t: "notice", text: "\u4E0D\u662F\u4F60\u7684\u6302\u5355", kind: "warn" });
        return;
      }
      this.world.economy.ore[o.team] = (this.world.economy.ore[o.team] ?? 0) + o.ore;
      this.send(peer, { t: "notice", text: "\u6302\u5355\u5DF2\u64A4\u56DE", kind: "ok" });
      this.broadcastTrades();
    }
  }
  pushSocial(peer) {
    this.send(peer, { t: "social", me: this.social.allyOf(peer.id), alliances: this.social.listAllies() });
  }
  broadcastSocial() {
    for (const p of this.peers) if (p.ws && p.ws.readyState === 1) this.pushSocial(p);
  }
  broadcastTrades() {
    const raw = JSON.stringify({ t: "trades", list: this.social.tradeOffers() });
    for (const p of this.peers) if (p.ws && p.ws.readyState === 1) p.ws.send(raw);
  }
  mine(peer, ids) {
    const out = [];
    for (const id of ids) {
      const s = this.world.ships[id];
      if (s && s.alive && s.team === peer.team) out.push(s);
    }
    return out;
  }
  applyCmd(peer, c) {
    if (!("ids" in c)) return;
    const ships = this.mine(peer, c.ids);
    if (!ships.length) return;
    if (c.k === "move") {
      issueMove(ships, c.x, c.z, c.heading, c.formation);
      for (const s of ships) {
        s.throttle = 1;
      }
    } else if (c.k === "attack") {
      const t = this.world.ships[c.target];
      if (t && t.alive && t.team !== peer.team) issueAttack(ships, c.target);
    } else if (c.k === "stance") {
      for (const s of ships) applyStance([s], c.stance);
    } else if (c.k === "module") {
      const t = this.world.ships[c.target];
      if (t && t.alive && t.team !== peer.team) issueModule(ships, c.target, c.kind);
    } else if (c.k === "logi") {
      autoLogi(ships);
    } else if (c.k === "mine") {
      for (const s of ships) {
        if (s.variant !== "miner") continue;
        s.fieldId = c.field;
        s.minePhase = "toField";
      }
    } else if (c.k === "warp") {
      issueWarp(ships, c.x, c.z);
    }
  }
  /** 30Hz 权威步进；AI 每秒做一次索敌与阵位修正，2 秒补一次跃迁式推进 */
  step() {
    this.world.tick(STEP);
    this.socialTimer += STEP;
    if (this.socialTimer > 2) {
      this.socialTimer = 0;
      this.social.expire(Date.now(), (o) => {
        this.world.economy.ore[o.team] = (this.world.economy.ore[o.team] ?? 0) + o.ore;
        this.broadcastTrades();
      });
    }
    this.tickTimer += STEP;
    if (this.tickTimer >= 1 / 10) {
      this.tickTimer = 0;
      this.broadcastSnapshot();
    }
    this.aiTimer += STEP;
    if (this.aiTimer < 1) return;
    this.aiTimer = 0;
    this.autoTarget(0);
    this.autoTarget(1);
    if (Math.floor(this.world.now) % 3 !== 0) return;
    this.advance(1);
    this.aiEwar();
  }
  autoTarget(team) {
    for (const s of this.world.ships) {
      if (!s.alive || s.team !== team) continue;
      if (s.targetId >= 0 && this.world.ships[s.targetId]?.alive) continue;
      let best = -1;
      let bestD = Infinity;
      for (const o of this.world.ships) {
        if (!o.alive || o.team === team) continue;
        const d = (o.x - s.x) ** 2 + (o.z - s.z) ** 2;
        if (d < bestD) {
          bestD = d;
          best = o.id;
        }
      }
      s.targetId = best;
      if (best >= 0) issueAttack([s], best);
    }
  }
  /** 敌方 AI 的电子战：专挑我方重舰上 Web / ECM，让玩家的电容管理开始难受 */
  aiEwar() {
    const targets = this.world.ships.filter((s) => s.alive && s.team === 0);
    const heavy = targets.sort((a, b) => b.profile.length - a.profile.length)[0];
    if (!heavy) return;
    const ecm = this.world.ships.filter((s) => s.alive && s.team === 1 && s.modules.includes("ecm"));
    if (ecm.length) issueModule(ecm, heavy.id, "ecm");
    const web = this.world.ships.filter((s) => s.alive && s.team === 1 && s.modules.includes("web"));
    if (web.length) issueModule(web, heavy.id, "web");
    const logi = this.world.ships.filter((s) => s.alive && s.team === 1 && s.modules.includes("logi"));
    if (logi.length) autoLogi(logi);
  }
  send(peer, msg) {
    if (peer.ws && peer.ws.readyState === 1) peer.ws.send(JSON.stringify(msg));
  }
  sendSnapshot(peer) {
    if (!peer.ws || peer.ws.readyState !== 1) return;
    const snap = encode(this.world);
    peer.ws.send(JSON.stringify({ t: "snap", ...snap }));
  }
  broadcastSnapshot() {
    const snap = encode(this.world);
    const raw = JSON.stringify({ t: "snap", ...snap });
    for (const p of this.peers) {
      if (p.ws && p.ws.readyState === 1) p.ws.send(raw);
    }
  }
  broadcastPeers() {
    const online = this.peers.filter((p) => p.ws !== null).length;
    const raw = JSON.stringify({ t: "peers", n: online });
    for (const p of this.peers) {
      if (p.ws && p.ws.readyState === 1) p.ws.send(raw);
    }
  }
  status() {
    return { tick: this.world.stats.tick, peers: this.peers.filter((p) => p.ws !== null).length, ships: this.world.ships.length };
  }
};

// server/src/evedb.ts
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
var DIR = new URL("../data/", import.meta.url);
var FILE = new URL("pilots.json", DIR);
function ensure() {
  if (!existsSync(DIR)) mkdirSync(DIR, { recursive: true });
}
function load() {
  ensure();
  if (!existsSync(FILE)) return { pilots: [] };
  try {
    return JSON.parse(readFileSync(FILE, "utf8"));
  } catch {
    return { pilots: [] };
  }
}
function save(db) {
  ensure();
  const tmp = new URL("pilots.tmp", DIR);
  writeFileSync(tmp, JSON.stringify(db, null, 2));
  renameSync(tmp, FILE);
}
function pilotFor(name) {
  const db = load();
  const key2 = name.toLowerCase();
  let row = db.pilots.find((p) => p.name.toLowerCase() === key2);
  if (!row) {
    row = { name, isk: 9e5, ore: 0, ships: ["AH350"], active: "AH350", docked: true, sec: 0, kills: 0, deaths: 0 };
    db.pilots.push(row);
    save(db);
  }
  if (!row.ships.length) row.ships = ["AH350"];
  if (!row.active) row.active = row.ships[0] ?? null;
  return row;
}
function savePilot(row) {
  const db = load();
  const i = db.pilots.findIndex((p) => p.name.toLowerCase() === row.name.toLowerCase());
  if (i >= 0) db.pilots[i] = row;
  else db.pilots.push(row);
  save(db);
}
var SHIP_PRICE = (id) => MODELS[id].cost * 1e3;
var ORE_PRICE = 6;

// server/src/eve.ts
var STEP2 = 1 / TICK_HZ;
var STATION = { x: 0, z: 0 };
var BELTS = [
  { x: 1150, z: -880, r: 420, total: 6e4 },
  { x: -1280, z: 940, r: 470, total: 8e4 }
];
var RAT_MODELS = ["AH350", "AH350", "AH360", "KV091", "AH370"];
var EveRoom = class {
  world;
  seed = 20261206;
  peers = [];
  nextPeer = 1;
  social = new Social();
  snapTimer = 0;
  ratTimer = 0;
  chatAt = /* @__PURE__ */ new Map();
  stationId = 0;
  constructor() {
    this.world = new World(this.seed);
    this.world.nextPirateAt = 1e9;
    const station = new Ship(0, "carrier", STATION.x, STATION.z, 0, "combat", 0, "SC880");
    station.invulnerable = true;
    station.docked = true;
    station.throttle = 0;
    this.world.add(station);
    this.stationId = station.id;
    this.world.stations[0] = { team: 0, x: STATION.x, z: STATION.z };
    BELTS.forEach((b, i) => this.world.fields.push({ id: i, x: b.x, z: b.z, r: b.r, ore: b.total, total: b.total }));
    for (let i = 0; i < 4; i++) this.spawnRat(i);
  }
  spawnRat(i) {
    const belt = BELTS[i % 2];
    const a = i * 2.1 % (Math.PI * 2);
    const model = RAT_MODELS[i % RAT_MODELS.length];
    const hull = MODELS[model].hull;
    const s = new Ship(
      this.world.ships.length,
      hull,
      belt.x + Math.cos(a) * belt.r * 0.75,
      belt.z + Math.sin(a) * belt.r * 0.75,
      a,
      "combat",
      2,
      model
    );
    this.world.add(s);
  }
  join(ws, token, name) {
    const callsign = name ?? `CAPSULEER-${this.nextPeer}`;
    const pilot = pilotFor(callsign);
    pilot.docked = true;
    savePilot(pilot);
    let peer = this.peers.find((p) => p.name.toLowerCase() === callsign.toLowerCase() && p.ws === null);
    if (peer) {
      peer.ws = ws;
      const old = this.world.ships[peer.shipId];
      if (old && old.alive) {
        old.docked = true;
        old.invulnerable = true;
        old.x = STATION.x;
        old.z = STATION.z;
      }
      peer.pilot.docked = true;
      peer.dirty = true;
    } else {
      peer = { id: this.nextPeer++, name: callsign, ws, pilot, shipId: -1, wrecked: false, dirty: true };
      this.peers.push(peer);
      this.materialize(peer);
    }
    this.send(peer, {
      t: "welcome",
      playerId: peer.id,
      team: 0,
      token: `eve-${peer.id}-${Date.now().toString(36)}`,
      seed: this.seed,
      tick: this.world.stats.tick,
      name: peer.name,
      shipId: peer.shipId
    });
    this.sendPilot(peer);
    this.sendSnapshot(peer);
    for (const c of this.social.chatLog.slice(-12)) this.send(peer, { t: "chat", ch: c.ch, from: c.from, tag: c.tag, text: c.text, ts: c.ts });
    this.send(peer, { t: "social", me: this.social.allyOf(peer.id), alliances: this.social.listAllies() });
    return peer;
  }
  /** 把角色当前的活跃舰放进世界；停靠状态则在站内待命 */
  materialize(peer) {
    const model = peer.pilot.active;
    if (!model) {
      peer.shipId = -1;
      return;
    }
    const hull = MODELS[model].hull;
    const docked = peer.pilot.docked;
    const s = new Ship(
      this.world.ships.length,
      hull,
      STATION.x + (docked ? 0 : 250),
      STATION.z + (docked ? 0 : 330),
      0,
      "combat",
      0,
      model
    );
    s.manual = true;
    s.weaponsOn = false;
    s.docked = docked;
    s.invulnerable = docked;
    s.cargoMax = 1200;
    this.world.add(s);
    peer.shipId = s.id;
    peer.wrecked = false;
  }
  sendPilot(peer) {
    const p = {
      name: peer.pilot.name,
      isk: Math.round(peer.pilot.isk),
      ore: Math.round(peer.pilot.ore),
      active: peer.pilot.active,
      ships: peer.pilot.ships.slice(),
      docked: peer.pilot.docked,
      sec: peer.pilot.sec,
      kills: peer.pilot.kills,
      deaths: peer.pilot.deaths,
      systemSec: 0.4,
      home: { x: STATION.x, z: STATION.z },
      corp: this.social.allyOf(peer.id)?.tag,
      shipId: peer.shipId
    };
    this.send(peer, { t: "pilot", p });
    peer.dirty = false;
  }
  leave(peer) {
    peer.ws = null;
    const s = this.world.ships[peer.shipId];
    if (s && s.alive) {
      s.docked = true;
      s.invulnerable = true;
    }
  }
  onMessage(peer, msg) {
    if (msg.t === "ping") {
      this.send(peer, { t: "pong", ts: msg.ts });
      return;
    }
    if (msg.t === "social") {
      this.onSocial(peer, msg);
      return;
    }
    if (msg.t === "trade") {
      this.send(peer, { t: "notice", text: "\u5E02\u573A\u5DF2\u53D6\u4EE3\u73A9\u5BB6\u6302\u5355\uFF1A\u505C\u9760\u540E\u5728 MARKET \u9875\u4EA4\u6613", kind: "warn" });
      return;
    }
    if (msg.t !== "cmd") return;
    this.applyCmd(peer, msg.c);
    if (peer.dirty) this.sendPilot(peer);
  }
  onSocial(peer, msg) {
    if (msg.t === "trade") return;
    if (msg.a === "chat") {
      const last = this.chatAt.get(peer.id) ?? 0;
      if (Date.now() - last < 700) return;
      this.chatAt.set(peer.id, Date.now());
      const text = msg.text.trim().slice(0, 140);
      if (!text) return;
      const corp = this.social.allyOf(peer.id);
      if (msg.ch === "alliance" && !corp) {
        this.send(peer, { t: "notice", text: "\u5C1A\u672A\u52A0\u5165\u519B\u56E2", kind: "warn" });
        return;
      }
      this.social.addChat(msg.ch, peer.name, text, corp?.tag);
      const line = { t: "chat", ch: msg.ch, from: peer.name, tag: corp?.tag, text, ts: Date.now() };
      for (const p of this.peers) {
        if (!p.ws || p.ws.readyState !== 1) continue;
        if (msg.ch === "alliance" && this.social.allyOf(p.id)?.id !== corp?.id) continue;
        this.send(p, line);
      }
    } else if (msg.a === "allyCreate") {
      const r = this.social.create(peer.id, msg.name, msg.tag, peer.name);
      this.send(peer, { t: "notice", text: r.ok ? `\u519B\u56E2 [${msg.tag.toUpperCase()}] \u5DF2\u5EFA\u7ACB` : r.error ?? "\u5931\u8D25", kind: r.ok ? "ok" : "warn" });
      this.broadcastSocial();
    } else if (msg.a === "allyJoin") {
      const r = this.social.join(peer.id, msg.id, peer.name);
      this.send(peer, { t: "notice", text: r.ok ? "\u5DF2\u52A0\u5165\u519B\u56E2" : r.error ?? "\u5931\u8D25", kind: r.ok ? "ok" : "warn" });
      this.broadcastSocial();
    } else {
      this.social.leave(peer.id);
      this.send(peer, { t: "notice", text: "\u5DF2\u9000\u51FA\u519B\u56E2", kind: "ok" });
      this.broadcastSocial();
    }
  }
  broadcastSocial() {
    for (const p of this.peers) {
      if (!p.ws || p.ws.readyState !== 1) continue;
      this.send(p, { t: "social", me: this.social.allyOf(p.id), alliances: this.social.listAllies() });
      if (p.dirty) this.sendPilot(p);
      else this.sendPilot(p);
    }
  }
  ownShip(peer) {
    const s = this.world.ships[peer.shipId];
    return s && s.alive ? s : void 0;
  }
  applyCmd(peer, c) {
    const s = this.ownShip(peer);
    if (!s) {
      if (c.k === "undock") this.undock(peer);
      return;
    }
    if (c.k === "lock") {
      const t = this.world.ships[c.target];
      if (!t || !t.alive || t.docked || t.invulnerable || t.id === s.id) {
        this.send(peer, { t: "notice", text: "\u76EE\u6807\u65E0\u6548", kind: "warn" });
        return;
      }
      s.targetId = c.target;
      s.lockTarget = c.target;
      s.lockTimer = 0;
      s.lockedTarget = -1;
      s.weaponsOn = true;
    } else if (c.k === "weapons") {
      s.weaponsOn = c.on;
    } else if (c.k === "flight") {
      const t = this.world.ships[c.target];
      if (c.mode !== "stop" && (!t || !t.alive)) return;
      s.flightMode = c.mode;
      s.flightAnchor = c.target;
      s.flightRange = Math.max(120, Math.min(3500, c.range));
      s.hasMove = false;
      s.mining = false;
    } else if (c.k === "mining") {
      if (c.on && !this.nearBelt(s)) {
        this.send(peer, { t: "notice", text: "\u91C7\u77FF\u6FC0\u5149\u8D85\u51FA\u5C04\u7A0B\uFF1A\u5148\u98DE\u8FD1\u9668\u77F3\u5E26", kind: "warn" });
        return;
      }
      s.mining = c.on;
      if (c.on) {
        s.flightMode = "stop";
        s.throttle = 0.25;
      }
    } else if (c.k === "dock") {
      this.dock(peer);
    } else if (c.k === "undock") {
      this.undock(peer);
    } else if (c.k === "buyShip") {
      this.buyShip(peer, c.id);
    } else if (c.k === "activate") {
      this.activate(peer, c.id);
    } else if (c.k === "sellOre") {
      const amount = Math.max(0, Math.min(peer.pilot.ore, Math.round(c.amount)));
      if (amount <= 0) return;
      peer.pilot.ore -= amount;
      peer.pilot.isk += amount * ORE_PRICE;
      savePilot(peer.pilot);
      peer.dirty = true;
      this.send(peer, { t: "notice", text: `\u552E\u51FA ${amount} ORE \xB7 +${(amount * ORE_PRICE).toLocaleString()} ISK`, kind: "ok" });
    } else if (c.k === "repair") {
      if (!s.docked) return;
      s.shield = s.shieldMax;
      s.armor = s.armorMax;
      s.structure = s.structureMax;
      s.cap.cap = s.cap.capMax;
    } else if (c.k === "move") {
      if (s.docked) return;
      const ids = c.ids.filter((id) => id === s.id);
      if (!ids.length) return;
      s.flightMode = "stop";
      s.flightAnchor = -1;
      s.moveX = c.x;
      s.moveZ = c.z;
      s.hasMove = true;
      s.throttle = 1;
      s.mining = false;
    } else if (c.k === "attack") {
      const t = this.world.ships[c.target];
      if (t && t.alive && !t.docked && !t.invulnerable && t.id !== s.id) {
        s.targetId = c.target;
        s.lockTarget = c.target;
        s.lockTimer = 0;
        s.weaponsOn = true;
      }
    } else if (c.k === "warp") {
      if (!s.docked) issueWarp([s], c.x, c.z);
    }
  }
  nearBelt(s) {
    for (const f of this.world.fields) {
      if (f.ore > 0 && Math.hypot(s.x - f.x, s.z - f.z) - f.r < 260) return true;
    }
    return false;
  }
  dock(peer) {
    const s = this.ownShip(peer);
    if (!s) return;
    const d = Math.hypot(s.x - STATION.x, s.z - STATION.z);
    if (d > 320) {
      this.send(peer, { t: "notice", text: `\u8DDD\u7A7A\u95F4\u7AD9 ${(d / 1e3).toFixed(1)}km\uFF1A\u5148\u63A5\u8FD1\u5230 300m`, kind: "warn" });
      return;
    }
    s.docked = true;
    s.invulnerable = true;
    s.throttle = 0;
    s.flightMode = "stop";
    s.mining = false;
    s.weaponsOn = false;
    s.targetId = -1;
    s.lockTarget = -1;
    s.lockedTarget = -1;
    s.x = STATION.x;
    s.z = STATION.z;
    s.shield = s.shieldMax;
    s.armor = s.armorMax;
    s.structure = s.structureMax;
    s.cap.cap = s.cap.capMax;
    peer.pilot.docked = true;
    peer.pilot.ore += s.cargo;
    s.cargo = 0;
    savePilot(peer.pilot);
    peer.dirty = true;
    this.send(peer, { t: "notice", text: "DOCKED \xB7 \u8230\u8239\u5DF2\u4FEE\u590D\uFF0C\u77FF\u77F3\u8F6C\u5165\u7A7A\u95F4\u7AD9\u4ED3\u5E93", kind: "ok" });
  }
  undock(peer) {
    const model = peer.pilot.active;
    if (!model) {
      this.send(peer, { t: "notice", text: "\u673A\u5E93\u91CC\u6CA1\u6709\u8230\u8239\uFF1A\u5148\u4E70\u4E00\u8258", kind: "warn" });
      return;
    }
    const s = this.world.ships[peer.shipId];
    if (s && s.alive) {
      s.docked = false;
      s.invulnerable = false;
      s.x = STATION.x + 260;
      s.z = STATION.z + 340;
      s.flightMode = "stop";
      s.throttle = 0;
      s.heading = 0;
      s.weaponsOn = false;
      s.lockTarget = -1;
      s.lockedTarget = -1;
    } else {
      this.materialize(peer);
      const n = this.world.ships[peer.shipId];
      if (n) {
        n.docked = false;
        n.invulnerable = false;
        n.x = STATION.x + 260;
        n.z = STATION.z + 340;
      }
    }
    peer.pilot.docked = false;
    peer.wrecked = false;
    savePilot(peer.pilot);
    peer.dirty = true;
    this.send(peer, { t: "notice", text: "UNDOCKED \xB7 \u8230\u8239\u79BB\u5F00\u7A7A\u95F4\u7AD9", kind: "ok" });
  }
  buyShip(peer, id) {
    if (!peer.pilot.docked) {
      this.send(peer, { t: "notice", text: "\u53EA\u80FD\u5728\u7A7A\u95F4\u7AD9\u5185\u8D2D\u4E70\u8230\u8239", kind: "warn" });
      return;
    }
    if (!(id in MODELS)) return;
    const price = SHIP_PRICE(id);
    if (peer.pilot.isk < price) {
      this.send(peer, { t: "notice", text: `ISK \u4E0D\u8DB3\uFF1A\u9700\u8981 ${price.toLocaleString()}`, kind: "warn" });
      return;
    }
    peer.pilot.isk -= price;
    peer.pilot.ships.push(id);
    if (!peer.pilot.active) peer.pilot.active = id;
    savePilot(peer.pilot);
    peer.dirty = true;
    this.send(peer, { t: "notice", text: `\u5DF2\u8D2D\u5165 ${MODELS[id].name}`, kind: "ok" });
  }
  activate(peer, id) {
    if (!peer.pilot.docked) {
      this.send(peer, { t: "notice", text: "\u53EA\u80FD\u5728\u7A7A\u95F4\u7AD9\u5185\u6362\u8239", kind: "warn" });
      return;
    }
    if (!peer.pilot.ships.includes(id)) {
      this.send(peer, { t: "notice", text: "\u673A\u5E93\u91CC\u6CA1\u6709\u8FD9\u8258\u8239", kind: "warn" });
      return;
    }
    const old = this.world.ships[peer.shipId];
    if (old && old.alive) old.alive = false;
    peer.pilot.active = id;
    this.materialize(peer);
    const s = this.world.ships[peer.shipId];
    if (s) s.docked = true;
    savePilot(peer.pilot);
    peer.dirty = true;
    this.sendPilot(peer);
    this.send(peer, { t: "notice", text: `ACTIVE SHIP \xB7 ${MODELS[id].name}`, kind: "ok" });
  }
  /** 玩家舰被击毁：爆船、掉货、回站克隆，舰船从机库消失 */
  settleWreck(peer) {
    if (peer.wrecked) return;
    const s = this.world.ships[peer.shipId];
    if (!s || s.alive) return;
    peer.wrecked = true;
    peer.pilot.deaths++;
    const lost = peer.pilot.active;
    if (lost) {
      const idx = peer.pilot.ships.indexOf(lost);
      if (idx >= 0) peer.pilot.ships.splice(idx, 1);
    }
    peer.pilot.ore = 0;
    peer.pilot.docked = true;
    if (!peer.pilot.ships.length) peer.pilot.ships.push("AH350");
    peer.pilot.active = peer.pilot.ships[0] ?? null;
    savePilot(peer.pilot);
    this.send(peer, { t: "notice", text: `SHIP LOST \xB7 \u514B\u9686\u5728\u7A7A\u95F4\u7AD9\u82CF\u9192\uFF0C${lost ? MODELS[lost].name : "\u8230\u8239"} \u5DF2\u635F\u6BC1`, kind: "warn" });
    this.materialize(peer);
    const n = this.world.ships[peer.shipId];
    if (n) {
      n.docked = true;
      n.invulnerable = true;
    }
    this.sendPilot(peer);
  }
  step() {
    this.world.tick(STEP2);
    this.snapTimer += STEP2;
    this.ratTimer += STEP2;
    if (this.ratTimer > 25) {
      this.ratTimer = 0;
      const rats = this.world.ships.filter((s) => s.alive && s.team === 2).length;
      if (rats < 3) this.spawnRat(this.world.ships.length);
    }
    for (const p of this.peers) {
      const s = this.world.ships[p.shipId];
      if (s && !s.alive) this.settleWreck(p);
      const seen = p.seen ?? 0;
      for (let i = seen; i < this.world.deathLog.length; i++) {
        const e = this.world.deathLog[i];
        if (e.v === p.shipId) continue;
        const killer = this.world.ships[e.k];
        if (killer && killer.team === 0 && killer.id === p.shipId) {
          p.pilot.kills++;
          p.pilot.isk += 15e3;
          p.dirty = true;
          savePilot(p.pilot);
        }
      }
      p.seen = this.world.deathLog.length;
    }
    if (this.snapTimer >= 1 / 10) {
      this.snapTimer = 0;
      const snap = encode(this.world);
      const raw = JSON.stringify({ t: "snap", ...snap });
      for (const p of this.peers) if (p.ws && p.ws.readyState === 1) p.ws.send(raw);
      for (const p of this.peers) if (p.dirty && p.ws && p.ws.readyState === 1) this.sendPilot(p);
    }
  }
  send(peer, msg) {
    if (peer.ws && peer.ws.readyState === 1) peer.ws.send(JSON.stringify(msg));
  }
  sendSnapshot(peer) {
    if (!peer.ws || peer.ws.readyState !== 1) return;
    peer.ws.send(JSON.stringify({ t: "snap", ...encode(this.world) }));
  }
  status() {
    return { tick: this.world.stats.tick, peers: this.peers.filter((p) => p.ws !== null).length, ships: this.world.ships.length };
  }
};

// server/src/auth.ts
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { existsSync as existsSync2, mkdirSync as mkdirSync2, readFileSync as readFileSync2, renameSync as renameSync2, writeFileSync as writeFileSync2 } from "node:fs";
var DIR2 = new URL("../data/", import.meta.url);
var FILE2 = new URL("accounts.json", DIR2);
var SECRET_FILE = new URL("secret", DIR2);
var TTL = 7 * 24 * 3600 * 1e3;
function ensureDir() {
  if (!existsSync2(DIR2)) mkdirSync2(DIR2, { recursive: true });
}
function load2() {
  ensureDir();
  if (!existsSync2(FILE2)) return { accounts: [] };
  try {
    return JSON.parse(readFileSync2(FILE2, "utf8"));
  } catch {
    return { accounts: [] };
  }
}
function save2(db) {
  ensureDir();
  const tmp = new URL("accounts.tmp", DIR2);
  writeFileSync2(tmp, JSON.stringify(db, null, 2));
  renameSync2(tmp, FILE2);
}
var secret = "";
function key() {
  if (secret) return secret;
  ensureDir();
  if (existsSync2(SECRET_FILE)) {
    secret = readFileSync2(SECRET_FILE, "utf8").trim();
  } else {
    secret = randomBytes(32).toString("hex");
    writeFileSync2(SECRET_FILE, secret, { mode: 384 });
  }
  return secret;
}
var hashPass = (pass, salt) => scryptSync(pass, salt, 64, { N: 16384, r: 8, p: 1 }).toString("hex");
var sign = (payload) => createHmac("sha256", key()).update(payload).digest("base64url").slice(0, 32);
function issueToken(acc) {
  const exp = Date.now() + TTL;
  const payload = `${acc.id}.${exp}`;
  return `${payload}.${sign(payload)}`;
}
function verifyToken(token) {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [id, exp, sig] = parts;
  if (Number(exp) < Date.now()) return null;
  const expect = sign(`${id}.${exp}`);
  if (sig.length !== expect.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expect))) return null;
  return load2().accounts.find((a) => a.id === id) ?? null;
}
function markActive(acc) {
  const db = load2();
  const row = db.accounts.find((a) => a.id === acc.id);
  if (!row) return;
  row.lastLogin = Date.now();
  row.battles++;
  save2(db);
}
var NAME_RE = /^[A-Za-z0-9_\-\u4e00-\u9fa5]{3,16}$/;
function send(res, code, obj) {
  res.writeHead(code, {
    "content-type": "application/json",
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "content-type, authorization"
  });
  res.end(JSON.stringify(obj));
}
async function readBody(req) {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 4096) throw new Error("BODY_TOO_LARGE");
  }
  try {
    return JSON.parse(raw || "{}");
  } catch {
    return {};
  }
}
function publicView(a, token) {
  return { name: a.name, battles: a.battles, createdAt: a.createdAt, ...token ? { token } : {} };
}
async function route(req, res) {
  const url = (req.url ?? "/").split("?")[0];
  if (!url.startsWith("/auth/")) return false;
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "content-type, authorization",
      "access-control-allow-methods": "GET, POST, OPTIONS"
    });
    res.end();
    return true;
  }
  if (req.method === "POST" && (url === "/auth/register" || url === "/auth/login")) {
    const body = await readBody(req);
    const name = String(body.name ?? "").trim();
    const pass = String(body.password ?? "");
    if (!NAME_RE.test(name)) {
      send(res, 400, { error: "CALLSIGN 3-16 \u5B57\u7B26\uFF1A\u5B57\u6BCD/\u6570\u5B57/_/-/\u6C49\u5B57" });
      return true;
    }
    if (pass.length < 6 || pass.length > 64) {
      send(res, 400, { error: "\u5BC6\u7801\u9700 6-64 \u4F4D" });
      return true;
    }
    const db = load2();
    const exists = db.accounts.find((a) => a.name.toLowerCase() === name.toLowerCase());
    if (url === "/auth/register") {
      if (exists) {
        send(res, 409, { error: "\u547C\u53F7\u5DF2\u88AB\u5360\u7528" });
        return true;
      }
      const salt = randomBytes(16).toString("hex");
      const acc = {
        id: randomBytes(8).toString("hex"),
        name,
        salt,
        hash: hashPass(pass, salt),
        createdAt: Date.now(),
        lastLogin: Date.now(),
        battles: 0
      };
      db.accounts.push(acc);
      save2(db);
      send(res, 201, publicView(acc, issueToken(acc)));
      return true;
    }
    if (!exists || !timingSafeEqual(Buffer.from(exists.hash), Buffer.from(hashPass(pass, exists.salt)))) {
      send(res, 401, { error: "\u547C\u53F7\u6216\u5BC6\u7801\u9519\u8BEF" });
      return true;
    }
    exists.lastLogin = Date.now();
    exists.battles++;
    save2(db);
    send(res, 200, publicView(exists, issueToken(exists)));
    return true;
  }
  if (req.method === "GET" && url === "/auth/me") {
    const bearer = (req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
    const acc = verifyToken(bearer);
    if (!acc) {
      send(res, 401, { error: "TOKEN EXPIRED" });
      return true;
    }
    send(res, 200, publicView(acc));
    return true;
  }
  send(res, 404, { error: "NOT FOUND" });
  return true;
}
function handleAuth(req, res) {
  if (!(req.url ?? "").startsWith("/auth/")) return false;
  void route(req, res).catch(() => send(res, 400, { error: "BAD REQUEST" }));
  return true;
}

// server/src/index.ts
var PORT = Number(process.env.PORT ?? 8787);
var room = new Room();
var eve = new EveRoom();
var peers = /* @__PURE__ */ new WeakMap();
var evePeers = /* @__PURE__ */ new WeakMap();
var http = createServer((req, res) => {
  if (handleAuth(req, res)) return;
  if (req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true, rts: room.status(), eve: eve.status(), hz: TICK_HZ }));
    return;
  }
  res.writeHead(404).end();
});
var wss = new WebSocketServer({ server: http });
wss.on("connection", (ws, req) => {
  const isEve = (req.url ?? "").startsWith("/eve");
  let peer = null;
  let epeer = null;
  ws.on("message", (buf) => {
    let msg;
    try {
      msg = JSON.parse(String(buf));
    } catch {
      return;
    }
    if (msg.t === "hello") {
      const acc = verifyToken(msg.auth);
      if (acc) markActive(acc);
      if (isEve) {
        epeer = eve.join(ws, msg.token, acc?.name);
        evePeers.set(ws, epeer);
      } else {
        peer = room.join(ws, msg.token, acc?.name);
        peers.set(ws, peer);
      }
      return;
    }
    if (epeer) eve.onMessage(epeer, msg);
    else if (peer) room.onMessage(peer, msg);
  });
  ws.on("close", () => {
    const p = peers.get(ws);
    if (p) room.leave(p);
    const ep = evePeers.get(ws);
    if (ep) eve.leave(ep);
  });
  ws.on("error", () => {
  });
});
var step = 1e3 / TICK_HZ;
var next = performance.now();
setInterval(() => {
  room.step();
  eve.step();
  next += step;
  const lag = performance.now() - next;
  if (lag > step * 3) next = performance.now();
}, step);
http.listen(PORT, () => {
  console.log(`[starfall] authoritative server on ws://0.0.0.0:${PORT} @ ${TICK_HZ}Hz`);
});
