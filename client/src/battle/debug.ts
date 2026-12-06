import * as THREE from 'three';
import { Ship } from '../../../shared/src/sim/ship';
import { issueAttack } from '../../../shared/src/sim/orders';
import type { HullClass, ModelId } from '../../../shared/src/balance';
import type { World } from '../../../shared/src/sim/world';
import type { Stage } from '../showcase/stage';
import { createView, type ShipView, type HullProto } from './fleet';
import { setProxyMode } from './fleet';
import type { Perf } from './perf';
import type { StarMap } from './starmap';
import type { Hud } from './hud';
import type { PlanetSystem } from './planet';

/* eslint-disable @typescript-eslint/no-explicit-any */

export interface DebugDeps {
  world: World;
  views: Map<number, ShipView>;
  selected: () => Ship[];
  selectIds: (ids: number[]) => void;
  cmd: { setFormation: (f: any) => void; setStance: (s: any) => void; useModule: (m: any) => void };
  stance: () => string;
  protos: () => Record<HullClass, HullProto> | null;
  faction: Map<number, 'player' | 'enemy'>;
  scene: THREE.Scene;
  hud: Hud;
  stage: Stage;
  camera: THREE.PerspectiveCamera;
  rig: any;
  width: number;
  height: number;
  perf: Perf;
  starmap: StarMap;
  planet: () => PlanetSystem | null;
  openPlanet: () => void;
  planetSurface: (on: boolean) => void;
  planetLaunch: () => void;
  fxDemo: () => void;
  net: any;
  isPlayer: (id: number) => boolean;
  autoTarget: () => void;
  stepSim: () => void;
  warp: (x: number, z: number) => void;
  setPaused: (on: boolean) => void;
  setNet: (v: null) => void;
  openDock: (id?: ModelId) => void;
  openBP: (id?: ModelId) => void;
  grantTP: (n: number) => void;
  unlockAll: () => void;
  fps: () => number;
}

/** 调试/压测入口，挂在 window.__battle 上；生产构建也不会误删，便于线上排障 */
export function createDebug(d: DebugDeps): Record<string, any> {
  const api = {
    world: d.world,
    views: d.views,
    get selected() { return d.selected(); },
    selectIds: d.selectIds,
    setFormation: d.cmd.setFormation,
    setStance: d.cmd.setStance,
    getStance: d.stance,
    module: d.cmd.useModule,
    launchDrones: () => d.world.drones.spawnSquadron(
      d.world.ships.find((s) => s.hull === 'carrier' && d.isPlayer(s.id)) ?? d.world.ships[0],
    ),
    orderAttack: (id: number) => issueAttack(
      d.selected(), id,
    ),
    focus: (x: number, z: number, dist: number, pitch?: number) => {
      d.rig.target.set(x, 0, z);
      d.rig.dist = dist;
      if (pitch !== undefined) d.rig.pitch = pitch;
    },
    focusSel: (dist: number, pitch: number) => {
      const ships = d.selected();
      if (!ships.length) return;
      let cx = 0; let cz = 0;
      for (const s of ships) { cx += s.x; cz += s.z; }
      d.rig.target.set(cx / ships.length, 0, cz / ships.length);
      d.rig.dist = dist;
      d.rig.pitch = pitch;
    },
    stress: (extra: number) => {
      const protos = d.protos();
      if (!protos) return 0;
      const hulls: HullClass[] = ['frigate', 'destroyer', 'cruiser', 'battlecruiser', 'carrier'];
      for (let i = 0; i < extra; i++) {
        const hull = hulls[i % 5] as HullClass;
        const side = i % 2 === 0 ? 'player' : 'enemy';
        const a = i * 2.399;
        const r = 420 + (i % 10) * 72;
        const x = (side === 'player' ? -1 : 1) * (430 + (i % 4) * 150) + Math.cos(a) * r * 0.35;
        const z = Math.sin(a) * r;
        const s = d.world.add(new Ship(d.world.ships.length, hull, x, z, side === 'player' ? 0 : Math.PI));
        s.throttle = 0;
        d.faction.set(s.id, side);
        const v = createView(protos[hull], s.id, side);
        v.root.position.set(x, 0, z);
        v.root.rotation.y = side === 'player' ? 0 : -Math.PI;
        v.px = x; v.pz = z;
        d.scene.add(v.root);
        d.views.set(s.id, v);
      }
      d.autoTarget();
      return d.world.ships.length;
    },
    offline: () => { if (d.net) { d.net.dispose(); d.net = null; d.setNet(null); } },
    fastForward: (sec: number) => {
      const n = Math.round(sec * 30);
      for (let i = 0; i < n; i++) { d.stepSim(); d.world.eventCount = 0; }
    },
    cam: () => ({
      t: [d.rig.target.x, d.rig.target.z], d: d.rig.dist, p: d.rig.pitch,
      pos: [d.camera.position.x, d.camera.position.y, d.camera.position.z],
    }),
    proxy: (on: boolean, minDist = 2400) => { setProxyMode(on, minDist); return on; },
    pause: (on: boolean) => { d.setPaused(on); return on; },
    qualityState: () => ({
      qScale: d.perf.scale, qBloom: d.perf.bloom, qLod: d.perf.lod, qName: d.perf.name, fps: d.fps(),
    }),
    quality: (scale: number, bloomOn: boolean, lodLevel: number) => {
      d.perf.auto = false;
      d.perf.apply(scale, bloomOn, lodLevel);
      return { qScale: d.perf.scale, qBloom: d.perf.bloom, qLod: d.perf.lod };
    },
    stats: () => ({
      calls: d.stage.renderer.info.render.calls,
      tris: d.stage.renderer.info.render.triangles,
      fps: d.fps(),
    }),
    renderOnce: () => {
      if (d.perf.plain) d.stage.renderer.render(d.stage.scene, d.camera);
      else d.stage.composer.render();
    },
    selectMiners: () => {
      const ids = d.world.ships.filter((s) => s.alive && s.team === 0 && s.variant === 'miner').map((s) => s.id);
      d.selectIds(ids);
      return ids;
    },
    ore: () => ({ mine: d.world.economy.ore[0], foe: d.world.economy.ore[1], wreck: d.world.wrecks.length }),
    openMap: () => d.starmap.toggle(d.world, 0, d.selected().map((s) => s.id)),
    warp: (x: number, z: number) => d.warp(x, z),
    netState: () => ({
      status: d.net?.status ?? 'offline', ping: d.net?.ping ?? 0, peers: d.net?.peers ?? 1, tick: d.net?.tick ?? 0,
    }),
    netDrop: () => d.net?.drop(),
    inspect: (id: number) => {
      const s = d.world.ships[id];
      if (s) d.hud.showTarget(s);
    },
    planet: () => d.planet(),
    openPlanet: () => d.openPlanet(),
    planetSurface: (on: boolean) => d.planetSurface(on),
    planetLaunch: () => d.planetLaunch(),
    fxDemo: () => d.fxDemo(),
    openDock: (id?: ModelId) => d.openDock(id),
    openBP: (id?: ModelId) => d.openBP(id),
    grantTP: (n: number) => d.grantTP(n),
    unlockAll: () => d.unlockAll(),
    selectAll: () => {
      const ids: number[] = [];
      for (const s of d.world.ships) if (s.alive && d.isPlayer(s.id)) ids.push(s.id);
      d.selectIds(ids);
    },
  };
  (window as unknown as { __battle: Record<string, any> }).__battle = api;
  return api;
}
