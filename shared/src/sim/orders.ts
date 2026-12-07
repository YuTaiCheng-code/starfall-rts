import { FORMATION_GAP, type Formation, type Stance } from '../balance';
import type { Ship } from './ship';

/** 一个槽位：相对集结点、沿舰队朝向的局部坐标（fx = 前向，rx = 右向） */
export interface Slot {
  fx: number;
  rx: number;
}

/**
 * 阵型槽位生成。返回的偏移是局部坐标，由调用方按舰队朝向旋转成世界坐标。
 * 间距按编队里最长舰的舰长 × FORMATION_GAP 算，保证大船不会叠在一起。
 */
export function computeSlots(count: number, formation: Formation, unitLength: number, out: Slot[] = []): Slot[] {
  out.length = 0;
  const gap = unitLength * FORMATION_GAP;
  for (let i = 0; i < count; i++) {
    if (formation === 'line') {
      // 线列：一字横排，火力面最大
      out.push({ fx: 0, rx: (i - (count - 1) / 2) * gap });
    } else if (formation === 'column') {
      // 纵队：前后排队，适合穿过狭窄航道
      out.push({ fx: -i * gap, rx: 0 });
    } else if (formation === 'wedge') {
      // 楔形：旗舰在最前，两翼依次后撤，冲锋用
      const rank = Math.ceil(i / 2);
      const side = i === 0 ? 0 : i % 2 === 1 ? -1 : 1;
      out.push({ fx: -rank * gap * 0.8, rx: side * rank * gap * 1.05 });
    } else {
      // 球形：环绕旗舰一圈，全方位防御
      const r = Math.max(gap, (gap * count) / (Math.PI * 2));
      const a = (i / count) * Math.PI * 2;
      out.push({ fx: Math.cos(a) * r, rx: Math.sin(a) * r });
    }
  }
  return out;
}

/** 跃迁：直线冲刺，速度 ×8，落点误差把整个舰队摊开在目标点周围 */
export function issueWarp(ships: Ship[], targetX: number, targetZ: number): number {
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
    // 以 8 倍巡航速度算到达时间，同时留出 0.5s 加速段
    s.warpT = d / (s.profile.speed * 8) + 0.5;
    s.hasMove = false;
    s.throttle = 0;
    s.targetId = -1;
    n++;
  });
  return n;
}

/** 把局部槽位旋到世界坐标（heading = 舰队朝向） */
export function slotToWorld(
  slot: Slot, heading: number, cx: number, cz: number,
): { x: number; z: number } {
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);
  return {
    x: cx + slot.fx * cos - slot.rx * sin,
    z: cz + slot.fx * sin + slot.rx * cos,
  };
}

export interface MoveOrderResult {
  formation: Formation;
  heading: number;
}

/**
 * 下达移动指令：以目标点为集结点，按阵型给每艘舰分配槽位。
 * 这就是"框选一个军团右键点地面"的全部逻辑 —— 客户端只发一条指令，服务器算出每舰落点。
 */
export function issueMove(
  ships: Ship[], targetX: number, targetZ: number, heading: number,
  formation: Formation = 'line',
): MoveOrderResult {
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

/** 协同攻击：整队锁定同一个目标，火力自动按舰船朝向分配 */
export function issueAttack(ships: Ship[], targetId: number, keepMove = false): number {
  let n = 0;
  for (const s of ships) {
    if (!s.alive) continue;
    s.targetId = targetId;
    if (!keepMove) s.hasMove = false;
    n++;
  }
  return n;
}

/** 姿态切换（全员） */
export function applyStance(ships: Ship[], stance: Stance): void {
  for (const s of ships) if (s.alive) s.stance = stance;
}

/** 停火但不移动（保持阵位） */
export function holdFire(ships: Ship[]): void {
  for (const s of ships) if (s.alive) s.targetId = -1;
}
