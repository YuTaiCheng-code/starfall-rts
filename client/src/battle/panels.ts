import type * as THREE from 'three';
import type { HullClass } from '../../../shared/src/balance';
import type { World } from '../../../shared/src/sim/world';
import { createDock } from './dock';
import { createBlueprints } from './blueprint';
import type { ShipView, HullProto } from './fleet';
import type { Hud } from './hud';
import type { ModelId } from '../../../shared/src/balance';
import { unlockAll, addTP } from '../progression';

export interface PanelDeps {
  world: World;
  protos: () => Record<HullClass, HullProto> | null;
  views: Map<number, ShipView>;
  scene: THREE.Scene;
  faction: Map<number, 'player' | 'enemy'>;
  toast: (t: string) => void;
  hud: Hud;
}

/** B = 造船厂，P = 蓝图强化；两个面板都是覆盖层，不占渲染预算 */
export function createPanels(d: PanelDeps) {
  const dock = createDock({
    world: d.world, protos: d.protos, views: d.views, scene: d.scene, faction: d.faction,
    toast: d.toast, onSelect: (id) => d.hud.showModel(id),
  });
  const bp = createBlueprints();
  const onKey = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    const k = e.key.toLowerCase();
    if (k === 'b') { bp.close(); dock.toggle(); }
    if (k === 'p') { dock.close(); bp.toggle(); }
    if (k === 'escape') { dock.close(); bp.close(); }
  };
  window.addEventListener('keydown', onKey);
  document.getElementById('dockX')?.addEventListener('click', () => dock.close());
  document.getElementById('bpX')?.addEventListener('click', () => bp.close());

  return {
    dock, bp,
    update: (dt: number) => dock.update(dt),
    openDock: (id?: ModelId) => { bp.close(); dock.toggle(true); if (id) d.hud.showModel(id); },
    openBP: (id?: ModelId) => { dock.close(); if (id) bp.openAt(id); else bp.toggle(true); },
    grant: (n: number) => { addTP(n); bp.refresh(); },
    unlockAll: () => { unlockAll(); dock.refresh(); bp.refresh(); },
    dispose: () => window.removeEventListener('keydown', onKey),
  };
}
