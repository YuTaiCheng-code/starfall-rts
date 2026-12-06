import type { TurretProfile } from '../balance';

/**
 * 命中判定 —— 全项目最不直观、也最关键的一块。
 *
 * 采用 EVE 的经典双项衰减：
 *   chance = 0.5 ^ ( angularTerm² + rangeTerm² )
 *   angularTerm = (transversal / (distance * tracking)) * (turretSigRes / targetSig)
 *   rangeTerm   = max(0, distance - optimal) / falloff
 *
 * 物理含义：
 * - 目标横向速度越大、距离越近 → 角速度越大 → 炮塔转不过来 → 命中暴跌；
 * - 大炮塔（sigRes 1200）打小目标（sig 45）→ 角度项再放大 26 倍；
 * - 超出最佳射程后进入失准区，命中率按高斯尾部继续衰减。
 *
 * 结论：重型舰用主炮打贴脸环绕的护卫舰基本是「擦伤或未命中」，
 * 这就是玩家必须上护卫舰/驱逐舰护航，并且必须手动集火的原因。
 */
export function angularVelocity(distance: number, transversal: number): number {
  if (distance <= 1e-6) return 0;
  return transversal / distance;
}

/**
 * 命中率。参数全部为标量 —— 战斗循环每秒要调用上千次，
 * 这里刻意不接收上下文对象，避免在 30Hz 更新里产生垃圾。
 */
export function hitChance(
  turret: TurretProfile, distance: number, transversal: number,
  targetSig: number, locked = true,
): number {
  if (!locked) return 0;
  const a = angularVelocity(distance, transversal);
  const sigRatio = turret.sigRes / Math.max(1e-6, targetSig);
  const angularTerm = (a / Math.max(1e-6, turret.tracking)) * sigRatio;
  const rangeTerm = Math.max(0, distance - turret.optimal) / Math.max(1e-6, turret.falloff);
  const exponent = angularTerm * angularTerm + rangeTerm * rangeTerm;
  return Math.pow(0.5, exponent);
}

/** 临界角速度：命中率跌到 50% 时的横向角速度（用于 UI 的"跟踪能力"提示） */
export function trackingLimit(turret: TurretProfile, targetSig: number): number {
  return turret.tracking * (targetSig / turret.sigRes);
}

/**
 * 命中后的伤害品质系数：0.5^(u²·k)。
 * 高命中率时抽样偏向高值，低命中率时大量低值擦伤 —— 与"擦伤"手感一致。
 */
export function damageQuality(roll: number, chance: number): number {
  // 命中率越高，抽样越偏向满伤；低命中率时大量低值擦伤
  const u = roll * (0.35 + 0.65 * (1 - chance));
  return Math.pow(0.5, u * u * 2.2);
}

/** 二维横向速度：视线单位向量与相对速度的叉积绝对值 */
export function transversalOf(
  dx: number, dz: number, distance: number,
  vx: number, vz: number,
): number {
  if (distance <= 1e-6) return 0;
  const ux = dx / distance;
  const uz = dz / distance;
  return Math.abs(vx * uz - vz * ux);
}
