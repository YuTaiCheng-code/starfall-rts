import * as THREE from 'three';
import { issueWarp } from '../../../shared/src/sim/orders';
import type { Ship } from '../../../shared/src/sim/ship';
import type { World } from '../../../shared/src/sim/world';
import type { Cmd } from '../../../shared/src/net/protocol';
import type { Fx } from './fx';
import type { BeltLayer } from './beltview';

export interface FieldOrderDeps {
  world: World;
  selected: () => Ship[];
  fx: Fx;
  toast: (t: string) => void;
  sendCmd: (c: Cmd) => void;
  belt: () => BeltLayer | null;
  camera: THREE.PerspectiveCamera;
  ray: THREE.Raycaster;
  ndc: THREE.Vector2;
  width: number;
  height: number;
}

/** 星图/右键的"矿带-跃迁"落点指令：本地立即生效，联机时同一条指令发给权威服务器 */
export function createFieldOrders(d: FieldOrderDeps) {
  const warp = (x: number, z: number): void => {
    const ships = d.selected().filter((s) => s.variant !== 'miner');
    if (!ships.length) { d.toast('NO WARSHIP SELECTED'); return; }
    const n = issueWarp(ships, x, z);
    d.sendCmd({ k: 'warp', ids: ships.map((s) => s.id), x, z });
    d.fx.spawnOrder(x, z, false);
    d.toast(`WARP DRIVE ⟶ ${Math.round(x)}, ${Math.round(z)} · ${n} SHIP(S)`);
  };

  const mine = (fieldId: number): void => {
    const miners = d.selected().filter((s) => s.variant === 'miner');
    if (!miners.length) { d.toast('NO MINING BARGE SELECTED'); return; }
    for (const m of miners) { m.fieldId = fieldId; m.minePhase = 'toField'; }
    const f = d.world.fields[fieldId];
    if (f) d.fx.spawnRing(f.x, f.z, 0xffb000, f.r, 0.8);
    d.toast(`MINING ORDER ⟶ FIELD ${fieldId} · ${miners.length} BARGE(S)`);
  };

  const pick = (cx: number, cy: number): number => {
    const belt = d.belt();
    if (!belt) return -1;
    d.ndc.set((cx / d.width) * 2 - 1, -(cy / d.height) * 2 + 1);
    d.ray.setFromCamera(d.ndc, d.camera);
    const hits = d.ray.intersectObjects(belt.pickables, false);
    const id = hits[0]?.object.userData.fieldId;
    return typeof id === 'number' ? id : -1;
  };

  return { warp, mine, pick };
}
