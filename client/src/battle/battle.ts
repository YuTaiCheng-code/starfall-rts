import * as THREE from 'three';
import { World } from '../../../shared/src/sim/world';
import { createFieldOrders } from './fieldorder';
import { gate, signOut } from '../auth';
import { loadProgress } from '../progression';
import { createPanels } from './panels';
import { createSocial } from './social';
import type { Formation, Stance, HullClass, ModelId } from '../../../shared/src/balance';
import { createDebug } from './debug';
import { createMaterials } from '../showcase/materials';
import { createBattleScene } from './scene';
import { loadPrototypes, createView, updateLod, setProxyMode, type ShipView, type HullProto } from './fleet';
import { Fx } from './fx';
import { FxBus } from './fxbus';
import { Hud } from './hud';
import { bindInput } from './input';
import { DroneLayer } from './droneview';
import { BeltLayer, loadRockGeometry } from './beltview';
import { StarMap } from './starmap';
import { PlanetSystem } from './planet';
import { Perf } from './perf';
import { Ship } from '../../../shared/src/sim/ship';
import { issueAttack, issueMove } from '../../../shared/src/sim/orders';

let perf: Perf;
import { createCommands } from './commands';
import { spawnScenario } from '../../../shared/src/sim/scenario';
import { apply as applySnap } from '../../../shared/src/net/snapshot';
import { NetClient } from './net';
import type { Cmd } from '../../../shared/src/net/protocol';

const W = window.innerWidth;
const H = window.innerHeight;
const STEP = 1 / 30;

const bscene = createBattleScene(W, H);
const lib = createMaterials(bscene.stage.renderer);
{
  // 战场是远景群舰，展示台的镜面强度会糊成一片白，压低金属反射与曝光
  const hm = lib.mats.hullMetal as THREE.MeshStandardMaterial;
  hm.color.setHex(0x7f8b98); hm.envMapIntensity = 1.05; hm.roughness = 0.38; hm.metalness = 0.72;
  const ap = lib.mats.armorPlate as THREE.MeshStandardMaterial;
  ap.color.setHex(0x3b4550); ap.envMapIntensity = 0.7;
  bscene.stage.renderer.toneMappingExposure = 0.95;
}
const scene = bscene.stage.scene;
const camera = bscene.stage.camera;
const fx = new Fx(scene);
const bus = new FxBus();
const droneLayer = new DroneLayer(scene);
let belt: BeltLayer | null = null;
let planet: PlanetSystem | null = null;
const starmap = new StarMap();
const hud = new Hud();
const world = new World(20261205);
const ndc = new THREE.Vector2();
const streak = new THREE.Vector3();
const tip = new THREE.Vector3();
const laserFrom = new THREE.Vector3();
const laserTip = new THREE.Vector3();
const ray = new THREE.Raycaster();
const views = new Map<number, ShipView>();
const faction = new Map<number, 'player' | 'enemy'>();
let selected: number[] = [];
let formation: Formation = 'line';
let stance: Stance = 'standard';
let keys: Set<string> = new Set();
let fallbackShown = false;
let lockedLod: 0 | 1 | 2 | null = null;
let protos: Record<HullClass, HullProto> | null = null;
let panels: ReturnType<typeof createPanels> | null = null;
let social: ReturnType<typeof createSocial> | null = null;
const NET = new URLSearchParams(location.search).has('net');
let net: NetClient | null = NET ? new NetClient(`ws://${location.hostname}:8787`) : null;
const SCN_SEED = 20261205;
const fieldOrders = createFieldOrders({
  world, selected: selectedShips, fx, toast, sendCmd,
  belt: () => belt, camera, ray, ndc, width: W, height: H,
});

function sendCmd(c: Cmd): void { net?.send(c); }
/** 收到权威快照：先记住上一定位（供插值），再把服务器状态整体覆盖本地 */
function applyRemote(snap: import('../../../shared/src/net/snapshot').Snap): void {
  for (const v of views.values()) {
    const s = world.ships[v.id];
    if (s) { v.px = s.x; v.pz = s.z; }
  }
  applySnap(world, snap);
  for (let i = 0; i < snap.ev.length && i < world.events.length; i++) {
    const e = snap.ev[i]; const ev = world.events[i];
    if (!e || !ev) continue;
    ev.fromId = e[0] as number; ev.toId = e[1] as number; ev.hit = e[2] === 1;
    ev.quality = ev.hit ? 1 : 0;
  }
  world.eventCount = Math.min(snap.ev.length, world.events.length);
  bus.shots(world, fx, camera.position);
}
/** 右上角链路行：RTT 是客户端实测，tick 是服务器权威时钟 */
function updateNetLine(): void {
  if (!net) return;
  if (net.status === 'online') {
    hud.updateNet(`LINK 30Hz · ${net.ping}ms RTT · T${net.tick} · ${net.peers}P`, true);
  } else {
    hud.updateNet(`LINK ${net.status.toUpperCase()} …`, net.status === 'connecting');
  }
}
function isPlayer(id: number): boolean {
  return faction.get(id) === 'player';
}

function selectedShips(): Ship[] {
  const out: Ship[] = [];
  for (const id of selected) {
    const s = world.ships[id];
    if (s && s.alive) out.push(s);
  }
  return out;
}
function selectIds(ids: number[]): void {
  selected = ids.filter((id) => {
    const s = world.ships[id];
    return !!s && s.alive && isPlayer(id);
  });
  hud.renderSelection(selectedShips());
  const first = selected[0];
  if (first !== undefined) {
    const s = world.ships[first];
    if (s) fx.spawnOrder(s.x, s.z, false);
  }
}

function commandFleet(): Ship[] {
  let ships = selectedShips();
  if (!ships.length) {
    const ids: number[] = [];
    for (const s of world.ships) if (s.alive && isPlayer(s.id) && s.variant === 'combat') ids.push(s.id);
    selectIds(ids);
    ships = selectedShips();
    if (ships.length) toast(`AUTO-SELECT ${ships.length} COMBAT UNITS`);
  }
  return ships;
}

function radarLock(id: number): void {
  const t = world.ships[id];
  if (!t || !t.alive) return;
  hud.showTarget(t);
  fx.spawnRing(t.x, t.z, 0xffb000, t.profile.length * 0.22, 0.8);
  toast(`RADAR LOCK · ${MODEL_LABEL(t)}`);
}

function radarEngage(id: number): void {
  const ships = commandFleet();
  const t = world.ships[id];
  if (!ships.length || !t || !t.alive) return;
  if (net) sendCmd({ k: 'attack', ids: ships.map((s) => s.id), target: id });
  else issueAttack(ships, id);
  hud.showTarget(t);
  fx.spawnOrder(t.x, t.z, true);
  toast(`ENGAGE · ${ships.length} UNITS → ${MODEL_LABEL(t)}`);
}

function radarIntercept(id: number): void {
  const ships = commandFleet();
  const t = world.ships[id];
  if (!ships.length || !t || !t.alive) return;
  let mx = 0; let mz = 0;
  for (const s of ships) { mx += s.x; mz += s.z; }
  mx /= ships.length; mz /= ships.length;
  let reach = Infinity;
  for (const s of ships) reach = Math.min(reach, s.gunRange);
  const standoff = Math.max(700, Math.min(3200, reach * 0.72));
  const dx = mx - t.x; const dz = mz - t.z; const d = Math.hypot(dx, dz) || 1;
  const px = t.x + dx / d * standoff;
  const pz = t.z + dz / d * standoff;
  const heading = Math.atan2(t.z - pz, t.x - px);
  if (net) {
    sendCmd({ k: 'move', ids: ships.map((s) => s.id), x: px, z: pz, heading, formation });
    sendCmd({ k: 'attack', ids: ships.map((s) => s.id), target: id, keepMove: true });
  } else {
    issueMove(ships, px, pz, heading, formation);
    issueAttack(ships, id, true);
  }
  hud.showTarget(t);
  fx.spawnOrder(px, pz, false);
  toast(`INTERCEPT VECTOR · CLOSING TO ${Math.round(standoff)}M`);
}

function MODEL_LABEL(s: Ship): string {
  return `${s.modelId} #${String(s.id).padStart(2, '0')}`;
}

function toast(text: string): void {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = text;
  el.style.opacity = '1';
  window.setTimeout(() => { el.style.opacity = '0'; }, 900);
}
const cmd = createCommands({
  world, selectedShips, isPlayer, hud, fx,
  hoverId: () => hud.hoverId,
  getFormation: () => formation,
  setFormationState: (f) => { formation = f; },
  setStanceState: (s) => { stance = s; },
  send: sendCmd,
  toast,
});
/** AI 点名：1Hz 补充无目标的舰，玩家与敌方使用同一套规则 */
function autoTarget(): void {
  for (const s of world.ships) {
    if (!s.alive) continue;
    if (s.targetId >= 0) {
      const cur = world.ships[s.targetId];
      if (cur && cur.alive) continue;
    }
    let best = -1; let bestD = Infinity;
    for (const o of world.ships) {
      if (!o.alive || isPlayer(o.id) === isPlayer(s.id)) continue;
      const d = (o.x - s.x) ** 2 + (o.z - s.z) ** 2;
      if (d < bestD) { bestD = d; best = o.id; }
    }
    s.targetId = best;
  }
}
/* ---------------- 模拟步进 ---------------- */

let autoTimer = 0;

function stepSim(): void {
  for (const v of views.values()) {
    const s = world.ships[v.id];
    if (!s) continue;
    v.px = s.x;
    v.pz = s.z;
  }
  if (net || paused) return;
  world.tick(STEP);

  bus.shots(world, fx, camera.position);
  autoTimer += STEP;
  if (autoTimer >= 1) { autoTimer = 0; autoTarget(); }
}

/* ---------------- 渲染 ---------------- */
let hudTimer = 0;
let warpFxTimer = 0;
let last = performance.now();
let acc = 0;
let startedAt = performance.now();
let frames = 0;
let fpsT = 0;
let paused = false;
let fps = 0;
function syncViews(alpha: number): void {
  for (const v of views.values()) {
    const s = world.ships[v.id];
    if (!s) continue;
    if (!s.alive) {
      if (!v.dead) { v.dead = true; v.root.visible = false; v.bars.style.display = 'none'; }
      continue;
    }
    v.root.position.set(v.px + (s.x - v.px) * alpha, 0, v.pz + (s.z - v.pz) * alpha);
    v.root.rotation.y = -s.heading;
    if (lockedLod === null) updateLod(v, camera.position.distanceTo(v.root.position));

    const sel = selected.includes(v.id);
    const mat = v.ring.material as THREE.MeshBasicMaterial;
    if (sel) {
      v.ring.visible = true;
      mat.color.setHex(0xffb000);
      mat.opacity = 0.34 + 0.16 * Math.sin(performance.now() * 0.006);
    } else if (v.faction === 'enemy') {
      v.ring.visible = true;
      mat.color.setHex(0xff4d3d);
      mat.opacity = 0.14;
    } else {
      v.ring.visible = false;
    }
  }
}

function frame(): void {
  const now = performance.now();
  const realDt = Math.max(0.0001, (now - last) / 1000);
  const dt = Math.min(0.12, realDt);
  last = now;
  acc += dt;
  while (acc >= STEP) { stepSim(); acc -= STEP; }

  if (!paused) belt?.update(dt);
  planet?.update(realDt);
  if (planet?.isSurface) { requestAnimationFrame(frame); return; }
  if (starmap.visible) {
    starmap.setPlanet(planet?.mapInfo() ?? null);
    starmap.draw(world, selected, 0);
    requestAnimationFrame(frame);
    return;
  }
  warpFxTimer += dt;
  if (warpFxTimer > 0.08) {
    warpFxTimer = 0;
    for (const s of world.ships) {
      if (!s.alive || s.variant !== 'miner' || s.minePhase !== 'mining') continue;
      const f = world.fields[s.fieldId];
      if (!f) continue;
      laserTip.set(s.x - (s.x - f.x) * 0.42, 0, s.z - (s.z - f.z) * 0.42);
      laserFrom.set(s.x, 0, s.z);
      fx.spawnShot(laserFrom, laserTip, true, camera.position, 0x9ff5ff, 0.14, 5.2);
    }
    for (const s of world.ships) {
      if (!s.alive || s.warpT <= 0) continue;
      streak.set(s.x - Math.cos(s.heading) * 95, 0, s.z - Math.sin(s.heading) * 95);
      streak.y = 2.5;
      tip.set(s.x, 2.5, s.z);
      fx.spawnWarp(streak, tip, camera.position);
    }
  }

  const pan = bscene.rig.dist * dt * 1.5;
  if (keys.has('a')) bscene.rig.panWorld(-pan, 0);
  if (keys.has('d')) bscene.rig.panWorld(pan, 0);
  if (keys.has('s')) bscene.rig.panWorld(0, pan);
  if (keys.has('w')) bscene.rig.panWorld(0, -pan);
  bscene.rig.apply(camera);

  syncViews(acc / STEP);
  droneLayer.update(world.drones);
  bus.ewar(world.ships, fx, camera.position, dt);
  if (!paused) fx.update(dt);
  bscene.stage.renderer.info.reset();
  if (perf.plain) bscene.stage.renderer.render(bscene.stage.scene, camera);
  else bscene.stage.composer.render();
  hud.syncBars(views, world, camera, selected, W, H);
  if (panels) panels.update(realDt);
  social?.update();

  hudTimer += dt;
  frames++; fpsT += realDt;
  if (fpsT >= 1) { fps = frames / fpsT; frames = 0; fpsT = 0; }
  if (hudTimer > 0.2) {
    hudTimer = 0;
    let fr = 0; let ho = 0;
    for (const s of world.ships) {
      if (!s.alive) continue;
      if (isPlayer(s.id)) fr++; else ho++;
    }
    hud.updateForce(fr, ho, 14, 14);
    hud.updateDrones(world.drones.aliveCount(), world.drones.drones.length);
    let mining = 0;
    for (const s of world.ships) if (s.alive && s.variant === 'miner' && s.minePhase === 'mining') mining++;
    hud.updateOre(world.economy.ore[0]!, world.economy.ore[1]!, mining * 18);
    starmap.setPlanet(planet?.mapInfo() ?? null);
    hud.updateClock((now - startedAt) / 1000);
    hud.renderSelection(selectedShips());
    if (hud.hoverId >= 0) hud.showTarget(world.ships[hud.hoverId] ?? null);
    if (net) updateNetLine();
    const tag = document.getElementById('fps');
    if (tag) {
      tag.textContent = `${fps.toFixed(0)} FPS · ${perf.scale.toFixed(2)}x · ${perf.name} · ${(world.stats.tick / 30).toFixed(1)}S SIM`;
    }
    perf.autoAdjust(fps, 0);
  }

  requestAnimationFrame(frame);
}

/* ---------------- 启动 ---------------- */

async function boot(): Promise<void> {
  const loading = document.getElementById('loading');
  protos = await loadPrototypes(lib, (done, total, key) => {
    if (loading) loading.textContent = `LINKING SENSOR GRID … ${done}/${total} ${key}`;
  });
  if (loading) loading.style.display = 'none';
  await gate();
  document.getElementById('signOut')?.addEventListener('click', signOut);

  loadProgress();
  spawnScenario(world, SCN_SEED);
  const rockGeo = await loadRockGeometry();
  belt = new BeltLayer(scene, world, lib.mats.hullMetal, lib.mats.armorPlate, rockGeo);
  planet = new PlanetSystem(world);
  await planet.init(scene, protos, rockGeo);
  starmap.setWorld(world, 0);
  starmap.setPlanet(planet.mapInfo());
  starmap.onSelect = (ids) => selectIds(ids);
  starmap.onWarp = fieldOrders.warp;
  starmap.onPlanet = () => { starmap.close(); planet?.openPanel(); };
  social = createSocial(() => net, world, toast);
  panels = createPanels({
    world, protos: () => protos, views, scene, faction, toast, hud, camera, rig: bscene.rig, mine: fieldOrders.mine,
    selected: selectedShips, onRadarLock: radarLock, onRadarEngage: radarEngage, onRadarIntercept: radarIntercept,
  });
  for (const s of world.ships) faction.set(s.id, s.team === 0 ? 'player' : 'enemy');

  for (const s of world.ships) {
    const v = createView(protos[s.hull], s.id, faction.get(s.id) ?? 'player');
    v.root.position.set(s.x, 0, s.z);
    v.root.rotation.y = -s.heading;
    v.px = s.x; v.pz = s.z;
    scene.add(v.root);
    views.set(s.id, v);
  }
  autoTarget();

  hud.bindOrders(cmd.setFormation, cmd.setStance, cmd.useModule);
  hud.bindSelectAll(() => {
    const ids: number[] = [];
    for (const s of world.ships) if (s.alive && isPlayer(s.id)) ids.push(s.id);
    selectIds(ids);
    toast('ALL UNITS SELECTED');
  });

  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    e.preventDefault();
    const open = starmap.toggle(world, 0, selected);
    toast(open ? 'TACTICAL MAP · TAB TO RETURN' : 'RETURN TO BRIDGE');
  });

  keys = bindInput({
    rig: bscene.rig, camera, world, views, width: W, height: H,
    hud, fx, selectIds, selected: selectedShips,
    formation: () => formation, setFormation: cmd.setFormation, setStance: cmd.setStance,
    onModule: cmd.useModule, onOrder: sendCmd,
    onMine: (cx, cy) => { const f = fieldOrders.pick(cx, cy); if (f < 0) return false; fieldOrders.mine(f); return true; },
    toast, isPlayer,
  });

  // 单机演示：双方压上。联机时由权威服务器下达推进指令
  if (!net) {
    for (const s of world.ships) {
      s.moveX = s.x + (isPlayer(s.id) ? 430 : -430);
      s.moveZ = s.z;
      s.hasMove = true;
      s.throttle = 1;
    }
  } else {
    net.onSnap = applyRemote;
    net.onStatus = updateNetLine;
    social?.rebind();
    net.connect();
  }
  bscene.rig.target.set(0, 0, 0);
  bscene.rig.dist = 1550;
  perf = new Perf(bscene.stage, W, H, views, (v) => { lockedLod = v; });

  // 软渲染（SwiftShader/llvmpipe）直接进低配档，别拿 CPU 硬啃 3A 光效
  if (perf.detect()) setProxyMode(true);

  const api = createDebug({
    world, views, selected: selectedShips, selectIds, cmd, stance: () => stance,
    protos: () => protos, faction, scene, hud, stage: bscene.stage, camera, rig: bscene.rig,
    width: W, height: H, perf, starmap, net, isPlayer, autoTarget, stepSim,
    warp: fieldOrders.warp, setPaused: (on) => { paused = on; }, fps: () => fps,
    setNet: (v) => { net = v; },
    planet: () => planet,
    openPlanet: () => { starmap.close(); planet?.openPanel(); },
    planetSurface: (on: boolean) => planet?.showSurface(on),
    planetLaunch: () => planet?.launchPods(),
    fxDemo: () => {
      const cam = camera.position;
      const m1 = new THREE.Vector3(700, 10, -20), m2 = new THREE.Vector3(1080, 10, -20);
      fx.spawnMissile(m1, m2, true);
      const r1 = new THREE.Vector3(700, 10, 140), r2 = new THREE.Vector3(1000, 10, 140);
      fx.spawnRail(r1, r2, true);
      fx.update(0.1);
      const a = new THREE.Vector3(700, 10, -180), b = new THREE.Vector3(1020, 10, -180);
      fx.spawnPulse(a, b, true, cam);
      bscene.rig.target.set(900, 0, 0); bscene.rig.dist = 600; bscene.rig.pitch = 0.95;
      paused = true;
    },
    openDock: (id?: ModelId) => panels?.openDock(id),
    openBP: (id?: ModelId) => panels?.openBP(id),
    grantTP: (n: number) => panels?.grant(n),
    unlockAll: () => panels?.unlockAll(),
  });
  const extra = api as unknown as Record<string, unknown>;
  extra.mother = () => { panels?.motherCam(); hud.showMother(); };
  extra.motherLoaded = () => { const ok = panels?.motherLoaded(); toast(ok ? 'MOTHERSHIP ASSET ONLINE' : 'MOTHERSHIP ASSET LOADING'); };
  extra.report = () => panels?.reportForce();
  extra.social = (m: unknown) => net?.social(m as never);
  extra.openSocial = () => social?.toggle(true);
  (window as unknown as { __battle: typeof api }).__battle = api;

  const ready = () => {
    if (fallbackShown) return;
    fallbackShown = true;
    (window as unknown as { __ready: boolean }).__ready = true;
  };
  ready();
  (window as unknown as { __fps: () => number }).__fps = () => fps;
  requestAnimationFrame(frame);
}

void boot().catch((err: unknown) => {
  const loading = document.getElementById('loading');
  if (loading) loading.textContent = `BOOT FAILURE: ${String(err)}`;
  console.error(err);
});
