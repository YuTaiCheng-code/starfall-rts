/**
 * 电容（Capacitor）—— 所有主动动作的公共资源，也是本作的核心张力来源：
 * 开火、开启抗性硬化、远程维修、跃迁全部从这里扣电，电尽即哑火。
 *
 * 回充曲线采用 EVE 的经典形状：dC/dt ∝ sqrt(r) - r，峰值出现在充电量 25% 处。
 * 含义：满电时不回充（没有余量），空电时也不回充（电势差为 0），
 * 所以"打空电容"的舰船会长时间瘫痪 —— 玩家必须提前留电、或让后勤舰传电。
 */
export interface CapacitorState {
  cap: number;
  capMax: number;
  /** 峰值回充速率 GJ/s（对应 HULLS 里的 capRecharge） */
  capRecharge: number;
}

export function createCapacitor(capMax: number, capRecharge: number): CapacitorState {
  return { cap: capMax, capMax, capRecharge };
}

/** 当前回充速率（GJ/s） */
export function rechargeRate(c: CapacitorState): number {
  if (c.capMax <= 0) return 0;
  const r = Math.min(1, Math.max(0, c.cap / c.capMax));
  return 4 * c.capRecharge * (Math.sqrt(r) - r);
}

/** 推进一个 tick（dt 秒），返回实际回充量 */
export function recharge(c: CapacitorState, dt: number): number {
  const before = c.cap;
  c.cap = Math.min(c.capMax, c.cap + rechargeRate(c) * dt);
  return c.cap - before;
}

/** 尝试扣电：够则扣并返回 true，不够则完全不动（不做半扣） */
export function spend(c: CapacitorState, amount: number): boolean {
  if (amount <= 0) return true;
  if (c.cap < amount) return false;
  c.cap -= amount;
  return true;
}

/** 0..1 的电容百分比，UI 用 */
export function capRatio(c: CapacitorState): number {
  return c.capMax <= 0 ? 0 : c.cap / c.capMax;
}

/** 连续耗电下还能撑多少秒（现金流视角，用于估算"火力持续力"） */
export function endurance(c: CapacitorState, drainPerSec: number): number {
  if (drainPerSec <= 0) return Infinity;
  let cap = c.cap;
  const dt = 0.1;
  let t = 0;
  while (cap > 0 && t < 3600) {
    const r = cap / c.capMax;
    cap += 4 * c.capRecharge * (Math.sqrt(Math.max(0, r)) - r) * dt;
    cap -= drainPerSec * dt;
    t += dt;
  }
  return t;
}
