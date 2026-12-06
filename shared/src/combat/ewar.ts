import { EWAR } from '../balance';
import type { Rng } from '../rng';

/**
 * 电子战状态机。所有效果都带剩余时间，服务器按 tick 递减，
 * 客户端只读这些字段渲染 HUD（不需要自己算）。
 */
export interface EwarState {
  /** 被 ECM 干扰导致的锁定失效剩余秒数 */
  jammed: number;
  /** 停滞缠绕剩余秒数 */
  webbed: number;
  /** 目标标记剩余秒数 */
  painted: number;
}

export function createEwar(): EwarState {
  return { jammed: 0, webbed: 0, painted: 0 };
}

export function tickEwar(e: EwarState, dt: number): void {
  e.jammed = Math.max(0, e.jammed - dt);
  e.webbed = Math.max(0, e.webbed - dt);
  e.painted = Math.max(0, e.painted - dt);
}

/** ECM：一次干扰尝试，成功则打断锁定 6 秒（无法锁定目标，但可以盲射/移动） */
export const ECM_DURATION = 6;
export const WEB_DURATION = 5;
export const PAINT_DURATION = 8;

export function tryJam(e: EwarState, rng: Rng): boolean {
  if (rng() > EWAR.ecmLockBreakChance) return false;
  e.jammed = ECM_DURATION;
  return true;
}

export function applyWeb(e: EwarState): void {
  e.webbed = WEB_DURATION;
}

export function applyPaint(e: EwarState): void {
  e.painted = PAINT_DURATION;
}

/** 是否被锁死（被 ECM 时不能开火） */
export function isJammed(e: EwarState): boolean {
  return e.jammed > 0;
}

/** 停滞缠绕后的速度乘数 */
export function speedMultiplier(e: EwarState): number {
  return e.webbed > 0 ? EWAR.webSpeedFactor : 1;
}

/** 目标标记后的信号半径乘数（放大器：让大炮塔更容易打中） */
export function signatureMultiplier(e: EwarState): number {
  return e.painted > 0 ? 1 + EWAR.targetPaintBonus : 1;
}
