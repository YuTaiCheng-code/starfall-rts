import * as THREE from 'three';
import { issueAttack, issueMove } from '../../../shared/src/sim/orders';
import { HULLS, type Formation, type Stance, type ModuleKind } from '../../../shared/src/balance';
import type { Cmd } from '../../../shared/src/net/protocol';
import type { World } from '../../../shared/src/sim/world';
import type { Ship } from '../../../shared/src/sim/ship';
import type { CameraRig } from './scene';
import type { ShipView } from './fleet';
import type { Fx } from './fx';
import type { Hud } from './hud';

export interface InputDeps {
  rig: CameraRig;
  camera: THREE.PerspectiveCamera;
  world: World;
  views: Map<number, ShipView>;
  width: number;
  height: number;
  hud: Hud;
  fx: Fx;
  selectIds(ids: number[]): void;
  selected(): Ship[];
  formation(): Formation;
  setFormation(f: Formation): void;
  setStance(s: Stance): void;
  onModule(k: ModuleKind): void;
  /** 联机时把指令镜像给权威服务器 */
  onOrder?: (c: Cmd) => void;
  /** 右键优先判陨石：命中矿带返回 true，右键就变成采矿指令 */
  onMine(x: number, y: number): boolean;
  toast(t: string): void;
  isPlayer(id: number): boolean;
}

const FORM_KEYS: Record<string, Formation> = { '1': 'line', '2': 'wedge', '3': 'sphere', '4': 'column' };
const STANCE_KEYS: Record<string, Stance> = { q: 'evade', w: 'siege', e: 'orbit', r: 'standard' };
const MODULE_KEYS: Record<string, ModuleKind> = { z: 'web', x: 'paint', c: 'ecm', v: 'logi' };

/** 框选 / 右键指令 / 相机 / 阵型热键 —— 全部走原生指针事件，无 OrbitControls */
export function bindInput(d: InputDeps): Set<string> {
  const keys = new Set<string>();
  const canvas = document.getElementById('viewport') ?? document.querySelector('canvas');
  if (!canvas) return keys;

  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();
  const probe = new THREE.Vector3();

  const screenOf = (v: ShipView): { x: number; y: number; ok: boolean } => {
    probe.set(v.root.position.x, 0, v.root.position.z).project(d.camera);
    return { x: (probe.x + 1) / 2 * d.width, y: (1 - probe.y) / 2 * d.height, ok: probe.z < 1 };
  };

  const pickEnemy = (px: number, py: number): ShipView | null => {
    let best: ShipView | null = null;
    let bestD = 1e9;
    const slack = Math.max(22, 42 - d.rig.dist / 70);
    for (const v of d.views.values()) {
      if (v.faction !== 'enemy' || v.dead) continue;
      const s = screenOf(v);
      if (!s.ok) continue;
      const dist = Math.hypot(s.x - px, s.y - py);
      if (dist < slack && dist < bestD) { bestD = dist; best = v; }
    }
    return best;
  };

  let dragging = false;
  let panning = false;
  let sx = 0; let sy = 0;
  let cx = 0; let cy = 0;

  const box = document.getElementById('box');

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture?.(e.pointerId);
    if (e.button === 1) { panning = true; sx = e.clientX; sy = e.clientY; return; }
    if (e.button !== 0) return;
    dragging = true;
    sx = e.clientX; sy = e.clientY; cx = sx; cy = sy;
  });

  window.addEventListener('pointermove', (e) => {
    if (panning) {
      const k = d.rig.dist / d.height * 1.05;
      d.rig.panWorld(-(e.clientX - sx) * k, -(e.clientY - sy) * k * 0.85);
      sx = e.clientX; sy = e.clientY;
      return;
    }
    if (dragging) {
      cx = e.clientX; cy = e.clientY;
      if (box) {
        const x0 = Math.min(sx, cx); const y0 = Math.min(sy, cy);
        box.style.display = 'block';
        box.style.left = `${x0}px`; box.style.top = `${y0}px`;
        box.style.width = `${Math.abs(cx - sx)}px`; box.style.height = `${Math.abs(cy - sy)}px`;
      }
      return;
    }
    if (d.onMine(e.clientX, e.clientY)) return;
    const v = pickEnemy(e.clientX, e.clientY);
    d.hud.showTarget(v ? d.world.ships[v.id] ?? null : null);
  });

  canvas.addEventListener('pointerup', (e) => {
    if (e.button === 1) { panning = false; return; }
    if (e.button !== 0) return;
    if (!dragging) return;
    dragging = false;
    if (box) box.style.display = 'none';

    const w = Math.abs(cx - sx); const h = Math.abs(cy - sy);
    if (w < 6 && h < 6) {
      const ids: number[] = [];
      for (const v of d.views.values()) {
        if (v.faction !== 'player' || v.dead) continue;
        const s = screenOf(v);
        if (s.ok && Math.hypot(s.x - cx, s.y - cy) < Math.max(26, 34 - d.rig.dist / 80)) ids.push(v.id);
      }
      if (e.shiftKey) d.selectIds([...d.selected().map((s) => s.id), ...ids]);
      else d.selectIds(ids);
      return;
    }

    const x0 = Math.min(sx, cx); const x1 = Math.max(sx, cx);
    const y0 = Math.min(sy, cy); const y1 = Math.max(sy, cy);
    const ids: number[] = [];
    for (const v of d.views.values()) {
      if (v.faction !== 'player' || v.dead) continue;
      const s = screenOf(v);
      if (s.x >= x0 && s.x <= x1 && s.y >= y0 && s.y <= y1) ids.push(v.id);
    }
    if (e.shiftKey) d.selectIds([...d.selected().map((s) => s.id), ...ids]);
    else d.selectIds(ids);
    if (ids.length) d.toast(`${ids.length} UNITS SELECTED`);
  });

  canvas.addEventListener('pointerup', (e) => {
    if (e.button !== 2) return;
    const ships = d.selected();
    if (!ships.length) { d.toast('NO UNITS SELECTED'); return; }

    if (d.onMine(e.clientX, e.clientY)) return;
    const v = pickEnemy(e.clientX, e.clientY);
    if (v) {
      issueAttack(ships, v.id);
      d.onOrder?.({ k: 'attack', ids: ships.map((s) => s.id), target: v.id });
      d.fx.spawnOrder(v.root.position.x, v.root.position.z, true);
      d.hud.showTarget(d.world.ships[v.id] ?? null);
      d.toast(`FOCUS FIRE ⟶ ${HULLS[v.hull].label}`);
      return;
    }

    ndc.set((e.clientX / d.width) * 2 - 1, -(e.clientY / d.height) * 2 + 1);
    ray.setFromCamera(ndc, d.camera);
    if (!ray.ray.intersectPlane(plane, hit)) return;

    let mx = 0; let mz = 0;
    for (const s of ships) { mx += s.x; mz += s.z; }
    mx /= ships.length; mz /= ships.length;
    const heading = Math.abs(hit.x - mx) + Math.abs(hit.z - mz) > 4
      ? Math.atan2(hit.z - mz, hit.x - mx) : 0;
    issueMove(ships, hit.x, hit.z, heading, d.formation());
    d.onOrder?.({ k: 'move', ids: ships.map((s) => s.id), x: hit.x, z: hit.z, heading, formation: d.formation() });
    d.fx.spawnOrder(hit.x, hit.z, false);
    d.toast('MOVE ORDER ACK');
  });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    d.rig.zoom(e.deltaY > 0 ? 1.12 : 0.89);
  }, { passive: false });

  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    keys.add(k);
    if (FORM_KEYS[e.key]) d.setFormation(FORM_KEYS[e.key] as Formation);
    if (STANCE_KEYS[k]) d.setStance(STANCE_KEYS[k] as Stance);
    if (MODULE_KEYS[k]) d.onModule(MODULE_KEYS[k] as ModuleKind);
    if (k === 'f') {
      const ships = d.selected();
      if (!ships.length) return;
      let best = -1; let bestD = Infinity;
      for (const o of d.world.ships) {
        if (!o.alive || d.isPlayer(o.id)) continue;
        let dist = Infinity;
        for (const s of ships) dist = Math.min(dist, (o.x - s.x) ** 2 + (o.z - s.z) ** 2);
        if (dist < bestD) { bestD = dist; best = o.id; }
      }
      if (best >= 0) {
        issueAttack(ships, best);
        d.onOrder?.({ k: 'attack', ids: ships.map((s) => s.id), target: best });
        d.fx.spawnOrder(d.world.ships[best]?.x ?? 0, d.world.ships[best]?.z ?? 0, true);
        d.toast('FOCUS FIRE · NEAREST');
      }
    }
    if (k === 'a' || k === 'd' || k === 'w' || k === 's') e.preventDefault();
  });

  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());

  // 相机平移在渲染循环里按帧速度积分，避免按住键时靠 keydown 重复触发
  return keys;
}
