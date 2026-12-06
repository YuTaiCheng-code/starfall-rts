import { RESIST, type DamageType } from '../balance';

/** 三层防御的可变状态（舰船只暴露这些字段给战斗系统） */
export interface Damageable {
  shield: number;
  armor: number;
  structure: number;
  /** 最后一次被击中的模拟时间，用于护盾回充延迟 */
  lastHitAt: number;
}

export interface DamageBreakdown {
  /** 三层各扣掉的血量（已计入抗性） */
  shield: number;
  armor: number;
  structure: number;
  /** 进入结构层的部分才会触发爆炸倒计时 */
  leakToStructure: boolean;
}

export function createBreakdown(): DamageBreakdown {
  return { shield: 0, armor: 0, structure: 0, leakToStructure: false };
}

export function resetBreakdown(b: DamageBreakdown): void {
  b.shield = 0;
  b.armor = 0;
  b.structure = 0;
  b.leakToStructure = false;
}

/**
 * 三层伤害结算：护盾 → 装甲 → 结构，逐层吃满再溢出。
 * 抗性表是「伤害乘数」：kinetic 打甲 0.82（装甲抗动能），em 打盾 0.72（护盾偏抗电磁）。
 * 结构层无抗性，所以打穿装甲之后伤害不再衰减 —— 这也是"打穿即崩"的设计。
 */
export function applyDamage(
  target: Damageable,
  amount: number,
  type: DamageType,
  now: number,
  out: DamageBreakdown,
): DamageBreakdown {
  resetBreakdown(out);
  if (amount <= 0) return out;

  target.lastHitAt = now;
  let remaining = amount;

  if (target.shield > 0) {
    const raw = remaining * RESIST.shield[type];
    const absorbed = Math.min(target.shield, raw);
    target.shield -= absorbed;
    out.shield = absorbed;
    // 溢出量要按抗性反算回「原始伤害」，否则每层都会重复打折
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

/** 当前处于哪一层（UI 分段血条用） */
export function layerOf(t: Damageable): 'shield' | 'armor' | 'structure' | 'dead' {
  if (t.structure <= 0) return 'dead';
  if (t.armor <= 0) return 'structure';
  if (t.shield <= 0) return 'armor';
  return 'shield';
}

/** 有效生命值（按各层抗性折算成"原始伤害"口径），用于平衡表对比 */
export function effectiveHp(t: Damageable, type: DamageType): number {
  return t.shield / RESIST.shield[type] + t.armor / RESIST.armor[type] + t.structure;
}
