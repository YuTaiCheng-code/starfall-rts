import type { ShipSpec } from './builder';

/**
 * 五型舰体蓝图。尺寸单位为米，与 shared/balance.ts 的 HullProfile 对齐。
 * 设计约束：禁止"圆柱+圆锥"或"单一长条+对称机翼"构图，
 * 每型必须同时具备：倒角分段的工业剖面、错位分层的装甲带、外露桁架、
 * 外挂模块、负空间、2-4 喷口成组的引擎簇。
 */
export const SPECS: Record<string, ShipSpec> = {
  'Frigate_AH350': {
    key: 'Frigate_AH350',
    length: 62,
    seed: 0x51a3,
    sections: [
      { t: 0, w: 2.6, h: 3.2 },
      { t: 0.1, w: 9.4, h: 8.6, y: 0.4 },
      { t: 0.3, w: 11.6, h: 10.2, y: 0.2 },
      { t: 0.55, w: 9.8, h: 9.4 },
      { t: 0.82, w: 8.2, h: 8.8, y: -0.3 },
      { t: 1, w: 7.4, h: 8.4, y: -0.2 },
    ],
    tower: { t: 0.27, w: 6.2, h: 13, y: 0, steps: 3 },
    outrigger: { t: 0.66, span: 22, w: 3.6, h: 3.2, y: 1.8 },
    engine: { count: 2, radius: 2.6, spread: 6.4 },
    turrets: [
      { t: 0.16, scale: 2.4, y: 0 },
      { t: 0.38, scale: 2.8, y: 0 },
      { t: 0.56, scale: 2.4, y: 0 },
      { t: 0.74, scale: 2.2, y: 0 },
    ],
    masts: [{ t: 0.09, height: 11, y: 0 }, { t: 0.46, height: 7.5, y: 0 }],
    pods: [{ t: 0.84, w: 5.6, h: 3, d: 7, y: 3.4, tubes: 8 }],
    greebles: 280,
  },

  'Destroyer_KV091': {
    key: 'Destroyer_KV091',
    length: 104,
    seed: 0x9c17,
    sections: [
      { t: 0, w: 3.4, h: 3.8 },
      { t: 0.08, w: 13, h: 10.5, y: 0.5 },
      { t: 0.34, w: 15.2, h: 12.4, y: 0.2 },
      { t: 0.6, w: 14, h: 12, y: -0.2 },
      { t: 0.84, w: 12.4, h: 11.4, y: -0.5 },
      { t: 1, w: 10.6, h: 10.4, y: -0.4 },
    ],
    tower: { t: 0.23, w: 7, h: 17, y: 0, steps: 4 },
    engine: { count: 3, radius: 3.2, spread: 9 },
    turrets: [
      { t: 0.13, scale: 3.2, y: 0 },
      { t: 0.3, scale: 3, y: 0 },
      { t: 0.44, scale: 3, y: 0 },
      { t: 0.58, scale: 3, y: 0 },
      { t: 0.72, scale: 2.8, y: 0 },
      { t: 0.86, scale: 2.6, y: 0 },
    ],
    masts: [{ t: 0.07, height: 13, y: 0 }],
    pods: [
      { t: 0.38, w: 8, h: 4.2, d: 10, y: 4.6, tubes: 12 },
      { t: 0.52, w: 8, h: 4.2, d: 10, y: 4.6, tubes: 12 },
    ],
    greebles: 380,
  },

  'Cruiser_NX770': {
    key: 'Cruiser_NX770',
    length: 138,
    seed: 0x77e1,
    sections: [
      { t: 0, w: 5, h: 6 },
      { t: 0.07, w: 20, h: 15, y: 1 },
      { t: 0.28, w: 30, h: 18.5, y: 0.4 },
      { t: 0.5, w: 32.5, h: 19.5, y: 0 },
      { t: 0.74, w: 27, h: 18, y: -0.5 },
      { t: 1, w: 23, h: 16.5, y: -0.6 },
    ],
    tower: { t: 0.3, w: 9.4, h: 24, y: 0, steps: 4 },
    outrigger: { t: 0.56, span: 46, w: 7, h: 5.4, y: 2.6 },
    engine: { count: 3, radius: 4.4, spread: 12 },
    turrets: [
      { t: 0.1, scale: 4.2, y: 0 },
      { t: 0.18, scale: 3.2, y: 0 },
      { t: 0.3, scale: 3.2, y: 0 },
      { t: 0.4, scale: 3.2, y: 0 },
      { t: 0.5, scale: 3.4, y: 0 },
      { t: 0.6, scale: 3.2, y: 0 },
      { t: 0.7, scale: 3.2, y: 0 },
      { t: 0.8, scale: 3, y: 0 },
      { t: 0.88, scale: 2.8, y: 0 },
      { t: 0.94, scale: 2.6, y: 0 },
    ],
    masts: [{ t: 0.1, height: 15, y: 0 }, { t: 0.44, height: 10, y: 0 }],
    pods: [{ t: 0.64, w: 10, h: 5, d: 12, y: 4.2, tubes: 16 }],
    greebles: 560,
  },

  'Battlecruiser_DR500': {
    key: 'Battlecruiser_DR500',
    length: 214,
    seed: 0xd500,
    sections: [
      { t: 0, w: 6, h: 7 },
      { t: 0.05, w: 24, h: 18, y: 1 },
      { t: 0.2, w: 37, h: 26, y: 0.6 },
      { t: 0.45, w: 44, h: 30, y: 0 },
      { t: 0.7, w: 40, h: 28, y: -0.8 },
      { t: 1, w: 34, h: 26, y: -1 },
    ],
    tower: { t: 0.36, w: 12.4, h: 33, y: 0, steps: 5 },
    outrigger: { t: 0.62, span: 62, w: 9.4, h: 7, y: 3.4 },
    engine: { count: 4, radius: 5.4, spread: 18 },
    turrets: [
      { t: 0.11, scale: 7.4, y: 0 },
      { t: 0.19, scale: 7.4, y: 0 },
      { t: 0.28, scale: 3.6, y: 0 },
      { t: 0.36, scale: 3.6, y: 0 },
      { t: 0.44, scale: 3.6, y: 0 },
      { t: 0.52, scale: 3.6, y: 0 },
      { t: 0.6, scale: 3.6, y: 0 },
      { t: 0.68, scale: 3.4, y: 0 },
      { t: 0.76, scale: 3.4, y: 0 },
      { t: 0.84, scale: 3.2, y: 0 },
    ],
    masts: [{ t: 0.06, height: 19, y: 0 }, { t: 0.52, height: 13, y: 0 }],
    pods: [
      { t: 0.48, w: 12, h: 6, d: 16, y: 6, tubes: 20 },
      { t: 0.62, w: 12, h: 6, d: 16, y: 6, tubes: 20 },
    ],
    greebles: 920,
  },

  'Carrier_SC880': {
    key: 'Carrier_SC880',
    length: 186,
    seed: 0x8801,
    sections: [
      { t: 0, w: 8, h: 8 },
      { t: 0.1, w: 34, h: 15, y: 1.2 },
      { t: 0.3, w: 56, h: 17.5, y: 0.6 },
      { t: 0.62, w: 58, h: 18, y: 0 },
      { t: 0.86, w: 48, h: 16.5, y: -0.4 },
      { t: 1, w: 42, h: 16, y: -0.4 },
    ],
    tower: { t: 0.24, w: 10, h: 20, y: 4, steps: 4 },
    hangar: { t: 0.42, w: 34, h: 10, y: 3.6, depth: 12 },
    engine: { count: 4, radius: 5, spread: 17 },
    turrets: [
      { t: 0.14, scale: 3.4, y: 0 },
      { t: 0.34, scale: 3.2, y: 0 },
      { t: 0.78, scale: 3.2, y: 0 },
      { t: 0.86, scale: 3, y: 0 },
      { t: 0.93, scale: 2.8, y: 0 },
      { t: 0.98, scale: 2.6, y: 0 },
    ],
    masts: [{ t: 0.08, height: 14, y: 0 }, { t: 0.68, height: 12, y: 0 }],
    pods: [{ t: 0.74, w: 14, h: 5, d: 14, y: 5, tubes: 18 }],
    greebles: 640,
  },
};

/** 舰种对照：用于分类报告与 HUD 展示 */
export const CLASS_MATRIX: Array<{ key: string; cls: string; role: string; note: string }> = [
  { key: 'Frigate_AH350', cls: '护卫舰 FRIGATE', role: '侦察 / 电子战 / 开视野', note: '紧凑舰体，双喷口，桅杆阵列明显' },
  { key: 'Destroyer_KV091', cls: '驱逐舰 DESTROYER', role: '导弹压制 / 点防御', note: '修长舰体，脊背双导弹舱，三喷口' },
  { key: 'Cruiser_NX770', cls: '巡洋舰 CRUISER', role: '线列火力 / 侧舷炮击', note: '宽大装甲带，舷侧炮塔基座密集' },
  { key: 'Battlecruiser_DR500', cls: '战列巡洋舰 BATTLECRUISER', role: '突破 / 主炮集火', note: '超长舰体，分层装甲，双主炮 + 四喷口' },
  { key: 'Carrier_SC880', cls: '航空母舰 CARRIER', role: '舰载机投放 / 机库补给', note: '扁平宽体，巨型机库开口，飞行甲板' },
];
