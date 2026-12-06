import { LOGISTICS, MODULE, type ModuleKind } from '../balance';
import { spend } from '../combat/capacitor';
import { applyPaint, applyWeb, tryJam } from '../combat/ewar';
import type { Rng } from '../rng';
import type { Ship } from './ship';

function dist2(a: Ship, b: Ship): number {
  return (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
}

/** 给选中的舰下达模块指令（它们没有这个模块就自动跳过） */
export function issueModule(ships: Ship[], targetId: number, kind: ModuleKind): number {
  let n = 0;
  for (const s of ships) {
    if (!s.alive || !s.modules.includes(kind)) continue;
    if (kind === 'web') s.webTarget = targetId;
    else if (kind === 'paint') s.paintTarget = targetId;
    else if (kind === 'ecm') s.ecmTarget = targetId;
    else s.logiTarget = targetId;
    n++;
  }
  return n;
}

/** 后勤：找编队里"血最少"的友舰（含护盾与装甲的百分比） */
export function pickLogiTarget(ships: Ship[], self: Ship): number {
  let best = -1;
  let worst = 1.0;
  for (const o of ships) {
    if (!o.alive || o === self) continue;
    if (dist2(o, self) > LOGISTICS.range ** 2) continue;
    const worstSelf = Math.min(
      o.shield / o.profile.shield,
      (o.armor + o.structure) / (o.profile.armor + o.profile.structure),
    );
    if (worstSelf < worst) { worst = worstSelf; best = o.id; }
  }
  return best;
}

function targetOf(ships: Ship[], id: number): Ship | null {
  const t = ships[id];
  return t && t.alive ? t : null;
}

/**
 * 每 tick 推进一条舰的模块状态机：
 * web/paint 持续挂状态，ECM 按冷却掷骰，后勤按循环修盾/修甲/传电。
 * 电容不足时模块不生效但保留目标，来电后自动续上 —— 这就是"电容管理"的压力点。
 */
export function tickModules(ships: Ship[], s: Ship, dt: number, rng: Rng): void {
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
        t.shield = Math.min(t.profile.shield, t.shield + LOGISTICS.shieldRepair * c);
        t.armor = Math.min(t.profile.armor, t.armor + LOGISTICS.armorRepair * c);
        t.cap.cap = Math.min(t.cap.capMax, t.cap.cap + LOGISTICS.capTransfer * c);
        s.logiTimer = LOGISTICS.cycle;
      }
    }
  }
}

/** 一键：给编队里的后勤舰自动指定"最该救的友舰" */
export function autoLogi(ships: Ship[]): number {
  let n = 0;
  for (const s of ships) {
    if (!s.alive || !s.modules.includes('logi')) continue;
    const t = pickLogiTarget(ships, s);
    if (t >= 0) { s.logiTarget = t; n++; }
  }
  return n;
}

export const MODULE_LABEL: Record<ModuleKind, string> = {
  web: 'WEB', paint: 'PAINT', ecm: 'ECM', logi: 'LOGI',
};
