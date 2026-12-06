import { describe, expect, it } from 'vitest';
import {
  HULLS, TURRET, SIGNATURE, TICK_HZ,
  applyDamage, createBreakdown,
  hitChance, trackingLimit, damageQuality,
  createCapacitor, rechargeRate, spend,
  World, Ship, mulberry32,
} from '../src/index';

describe('三层防御', () => {
  it('护盾吃满后溢出到装甲，再溢出到结构', () => {
    const t = { shield: 100, armor: 200, structure: 300, lastHitAt: 0 };
    const bd = createBreakdown();
    applyDamage(t, 500, 'kinetic', 0, bd);

    // 护盾 100% 吃动能 → 100 点进护盾
    expect(t.shield).toBe(0);
    expect(bd.shield).toBeCloseTo(100, 6);

    // 剩余 400 原始伤害；装甲抗动能 0.82 → 328，装甲只有 200 → 吃满 200
    expect(t.armor).toBe(0);
    expect(bd.armor).toBeCloseTo(200, 6);

    // 溢出按抗性反算：400 - 200/0.82 = 156.1，全部进结构
    expect(t.structure).toBeCloseTo(300 - (400 - 200 / 0.82), 6);
    expect(bd.leakToStructure).toBe(true);
  });

  it('电磁打盾被抗性吸收（0.72），打甲不衰减', () => {
    const shieldOnly = { shield: 1000, armor: 1000, structure: 1000, lastHitAt: 0 };
    const bd = createBreakdown();
    applyDamage(shieldOnly, 100, 'em', 0, bd);
    expect(bd.shield).toBeCloseTo(72, 6);
    expect(bd.armor).toBe(0);

    const armorOnly = { shield: 0, armor: 100, structure: 100, lastHitAt: 0 };
    applyDamage(armorOnly, 50, 'em', 0, bd);
    expect(bd.armor).toBeCloseTo(50, 6);
  });
});

describe('角速度命中判定', () => {
  const frigateSig = SIGNATURE.frigate;

  it('战列巡洋舰主炮打贴身高横向的护卫舰：几乎必然未命中', () => {
    const c = hitChance(TURRET.capital, 3000, 700, frigateSig);
    expect(c).toBeLessThan(0.001);
  });

  it('同一条护卫舰换小口径炮塔：命中率正常', () => {
    const c = hitChance(TURRET.small, 3000, 700, frigateSig);
    expect(c).toBeGreaterThan(0.55);
  });

  it('目标静止时，在最佳射程内命中率为 1', () => {
    const c = hitChance(TURRET.large, 3000, 0, SIGNATURE.cruiser);
    expect(c).toBeCloseTo(1, 6);
  });

  it('超出最佳射程后进入失准区，命中率单调下降', () => {
    const opt = TURRET.large.optimal;
    const a = hitChance(TURRET.large, opt + 1000, 0, SIGNATURE.cruiser);
    const b = hitChance(TURRET.large, opt + 2000, 0, SIGNATURE.cruiser);
    expect(a).toBeLessThan(1);
    expect(b).toBeLessThan(a);
  });

  it('被 ECM 锁死时命中率为 0', () => {
    const c = hitChance(TURRET.small, 3000, 0, frigateSig, false);
    expect(c).toBe(0);
  });

  it('跟踪极限：50% 命中对应的角速度与解析式一致', () => {
    const limit = trackingLimit(TURRET.small, frigateSig);
    const dist = 2000;
    const c = hitChance(TURRET.small, dist, limit * dist, frigateSig);
    // 角度项 = 1 → 0.5^1 = 0.5
    expect(c).toBeCloseTo(0.5, 3);
  });

  it('伤害品质系数在 0..1 之间且高命中率更集中', () => {
    expect(damageQuality(0.5, 1)).toBeLessThanOrEqual(1);
    expect(damageQuality(0.5, 1)).toBeGreaterThan(damageQuality(0.5, 0.1));
  });
});

describe('电容', () => {
  it('回充曲线峰值在 25% 附近', () => {
    const c = createCapacitor(1000, 26);
    const rates: Array<[number, number]> = [];
    for (const r of [0.05, 0.15, 0.25, 0.5, 0.9, 1]) {
      c.cap = 1000 * r;
      rates.push([r, rechargeRate(c)]);
    }
    const peak = rates.reduce((best, cur) => (cur[1] > best[1] ? cur : best), rates[0]!);
    expect(peak[0]).toBeCloseTo(0.25, 2);
  });

  it('电不够时不会半扣，直接哑火', () => {
    const c = createCapacitor(100, 10);
    c.cap = 5;
    expect(spend(c, 26)).toBe(false);
    expect(c.cap).toBe(5);
    c.cap = 30;
    expect(spend(c, 26)).toBe(true);
    expect(c.cap).toBe(4);
  });
});

describe('世界模拟（30Hz 权威）', () => {
  it('同 seed 同输入 → 完全一致的战报（回放基础）', () => {
    const runOnce = () => {
      const w = new World(42);
      const a = w.add(new Ship(0, 'battlecruiser', 0, 0));
      const b = w.add(new Ship(1, 'cruiser', 6000, 0));
      const a2 = w.add(new Ship(2, 'frigate', 300, 500));
      a.targetId = 1; b.targetId = 0; a2.targetId = 0;
      w.run(20);
      return w.stats;
    };
    const s1 = runOnce();
    const s2 = runOnce();
    expect(s1.shots).toBe(s2.shots);
    expect(s1.hits).toBe(s2.hits);
    expect(s1.damage).toBeCloseTo(s2.damage, 6);
  });

  it('护卫舰打不动战巡：单舰对射 60 秒，战巡结构几乎不掉', () => {
    const w = new World(7);
    const bc = w.add(new Ship(0, 'battlecruiser', 0, 0));
    const fr = w.add(new Ship(1, 'frigate', 1800, 0));
    bc.targetId = 1; fr.targetId = 0;
    w.run(60);
    expect(fr.alive).toBe(false);
    expect(bc.structure).toBeGreaterThan(HULLS.battlecruiser.structure * 0.6);
  });

  it('巡洋舰持续开火会打空电容（强调电量管理）', () => {
    const w = new World(9);
    const cr = w.add(new Ship(0, 'cruiser', 0, 0));
    const target = w.add(new Ship(1, 'battlecruiser', 5000, 0));
    cr.targetId = 1;
    w.run(120);
    expect(cr.cap.cap).toBeLessThan(cr.cap.capMax * 0.4);
    expect(w.stats.capStarvedTicks).toBeGreaterThan(0);
  });

  it('确定性随机数：同 seed 序列相同', () => {
    const a = mulberry32(99);
    const b = mulberry32(99);
    for (let i = 0; i < 5; i++) expect(a()).toBe(b());
  });

  it('tick 频率常量有效', () => {
    expect(1 / TICK_HZ).toBeCloseTo(0.0333, 4);
  });
});
