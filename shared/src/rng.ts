/**
 * 确定性随机数（mulberry32）。服务器权威模拟必须可回放：
 * 相同 seed + 相同输入序列 → 相同结果，这也是后面断线重连做状态校验的基础。
 */
export type Rng = () => number;

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return function next(): number {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 两个闭区间内的均匀分布 */
export function range(rng: Rng, lo: number, hi: number): number {
  return lo + (hi - lo) * rng();
}
