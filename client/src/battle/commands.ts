import { autoLogi, issueModule } from '../../../shared/src/sim/modules';
import { applyStance, issueMove } from '../../../shared/src/sim/orders';
import type { Ship } from '../../../shared/src/sim/ship';
import type { World } from '../../../shared/src/sim/world';
import type { Cmd } from '../../../shared/src/net/protocol';
import type { Formation, Stance, ModuleKind } from '../../../shared/src/balance';
import type { Fx } from './fx';
import type { Hud } from './hud';

export interface CommandDeps {
  world: World;
  selectedShips(): Ship[];
  isPlayer(id: number): boolean;
  hud: Hud;
  fx: Fx;
  hoverId(): number;
  getFormation(): Formation;
  setFormationState(f: Formation): void;
  setStanceState(s: Stance): void;
  /** 联机时把同一份指令发给权威服务器；单机模式是空实现 */
  send(c: Cmd): void;
  toast(t: string): void;
}

/** 玩家指令层：本地表现 + 服务器权威指令共用同一份"意图" */
export function createCommands(d: CommandDeps) {
  function nearestEnemy(sel: Ship[]): number {
    let best = -1;
    let bestD = Infinity;
    for (const o of d.world.ships) {
      if (!o.alive || d.isPlayer(o.id)) continue;
      for (const s of sel) {
        const dd = (o.x - s.x) ** 2 + (o.z - s.z) ** 2;
        if (dd < bestD) { bestD = dd; best = o.id; }
      }
    }
    return best;
  }

  function setFormation(f: Formation): void {
    d.setFormationState(f);
    d.hud.setFormation(f);
    const ships = d.selectedShips();
    if (!ships.length) { d.toast(`FORMATION · ${f.toUpperCase()}`); return; }
    let cx = 0; let cz = 0;
    for (const s of ships) { cx += s.x; cz += s.z; }
    issueMove(ships, cx / ships.length, cz / ships.length, 0, f);
    d.send({ k: 'move', ids: ships.map((s) => s.id), x: cx / ships.length, z: cz / ships.length, heading: 0, formation: f });
    d.toast(`FORMATION · ${f.toUpperCase()}`);
  }

  function setStance(s: Stance): void {
    d.setStanceState(s);
    d.hud.setStance(s);
    const ships = d.selectedShips();
    for (const sh of ships) applyStance([sh], s);
    d.send({ k: 'stance', ids: ships.map((sh) => sh.id), stance: s });
    d.toast(`STANCE · ${s.toUpperCase()}`);
  }

  /** 对悬停/最近的敌舰施放模块；后勤则自动挑最需要救的友舰 */
  function useModule(kind: ModuleKind): void {
    const ships = d.selectedShips();
    if (!ships.length) { d.toast('NO UNITS SELECTED'); return; }
    if (kind === 'logi') {
      const n = autoLogi(ships);
      d.send({ k: 'logi', ids: ships.map((s) => s.id) });
      d.toast(n ? `LOGI LINK · ${n} SHIP(S)` : 'NO LOGI MODULE');
      return;
    }
    let target = d.hoverId();
    if (target < 0) target = nearestEnemy(ships);
    if (target < 0) { d.toast('NO TARGET'); return; }
    const n = issueModule(ships, target, kind);
    if (!n) { d.toast(`NO ${kind.toUpperCase()} MODULE`); return; }
    d.send({ k: 'module', ids: ships.map((s) => s.id), target, kind });
    const t = d.world.ships[target];
    if (t) d.fx.spawnRing(t.x, t.z, kind === 'web' ? 0x35d0c0 : 0xff4d3d, t.profile.length * 0.6, 0.6);
    d.toast(`${kind.toUpperCase()} ⟶ ${t ? t.hull.toUpperCase() : 'TARGET'} (${n})`);
  }

  return { setFormation, setStance, useModule };
}
