import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createBattleScene } from '../battle/scene';
import { createMaterials } from '../showcase/materials';
import { loadPrototypes, createView, updateLod, decimateGroup, type ShipView, type HullProto } from '../battle/fleet';
import { World } from '../../../shared/src/sim/world';
import { MODELS, type ModelId, type HullClass } from '../../../shared/src/balance';
import { Fx } from '../battle/fx';
import { FxBus } from '../battle/fxbus';
import { BeltLayer, loadRockGeometry } from '../battle/beltview';
import { NetClient } from '../battle/net';
import { Perf } from '../battle/perf';
import { gate } from '../auth';
import { apply as applySnap, type Snap } from '../../../shared/src/net/snapshot';
import type { Cmd, PilotState, AllyInfo } from '../../../shared/src/net/protocol';

const W = window.innerWidth;
const H = window.innerHeight;
const scene = createBattleScene(W, H);
const camera = scene.stage.camera;
const lib = createMaterials(scene.stage.renderer);
const fx = new Fx(scene.stage.scene);
const bus = new FxBus();
const world = new World(20261206);
const net = new NetClient(`ws://${location.hostname}:8787/eve`);
const views = new Map<number, ShipView>();
const protos: { value: Record<HullClass, HullProto> | null } = { value: null };
const perf: { value: Perf | null } = { value: null };
let belt: BeltLayer | null = null;
let myId = -1;
let pilot: PilotState | null = null;
let target: Target | null = null;
let stationView: ShipView | null = null;
let stationRoot: THREE.Object3D | null = null;
let social: AllyInfo[] = [];
let meCorp: AllyInfo | null = null;
const keys = new Set<string>();

interface Target { kind: 'ship' | 'station' | 'belt'; id: number; x: number; z: number; name: string }

const BELTS = [
  { x: 1150, z: -880, r: 420, total: 60000 },
  { x: -1280, z: 940, r: 470, total: 80000 },
];
BELTS.forEach((b, i) => world.fields.push({ id: i, x: b.x, z: b.z, r: b.r, ore: b.total, total: b.total }));
world.stations[0] = { team: 0, x: 0, z: 0 };

const cam = { yaw: Math.PI / 2, pitch: 0.30, dist: 360, focus: new THREE.Vector3(0, 0, 0) };
const loading = document.getElementById('loading') as HTMLElement;
const toastEl = document.getElementById('toast') as HTMLElement;
let toastTimer = 0;

function toast(text: string): void {
  toastEl.textContent = text;
  toastEl.style.opacity = '1';
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { toastEl.style.opacity = '0'; }, 1600);
}

function fmt(n: number): string { return Math.round(n).toLocaleString('en-US'); }
function dist(a: { x: number; z: number }, b: { x: number; z: number }): number { return Math.hypot(a.x - b.x, a.z - b.z); }
function km(d: number): string { return d > 999 ? `${(d / 1000).toFixed(1)} KM` : `${Math.round(d)} M`; }
function esc(s: string): string { return s.replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c] ?? c)); }
function myShip() { return world.ships[myId]; }
function stationId(): number { return 0; }

function send(c: Cmd): void { net.send(c); }

/* ---------------- 视图 ---------------- */

function makeView(id: number): void {
  const s = world.ships[id];
  if (!s || views.has(id)) return;
  const proto = protos.value?.[s.hull];
  if (!proto) return;
  const v = createView(proto, id, s.team === 2 ? 'enemy' : 'player');
  v.root.position.set(s.x, 0, s.z);
  v.root.rotation.y = -s.heading;
  scene.stage.scene.add(v.root);
  views.set(id, v);
}

function syncViews(): void {
  for (const [id, v] of views) {
    const s = world.ships[id];
    if (!s) continue;
    const hidden = !s.alive || s.docked;
    v.root.visible = !hidden;
    if (hidden) continue;
    v.root.position.set(s.x, 0, s.z);
    v.root.rotation.y = -s.heading;
    updateLod(v, camera.position.distanceTo(v.root.position));
    const sel = target?.kind === 'ship' && target.id === id;
    const mat = v.ring.material as THREE.MeshBasicMaterial;
    v.ring.visible = sel || s.team === 2;
    mat.color.setHex(sel ? 0xffb000 : 0xff4d3d);
    mat.opacity = sel ? 0.4 : 0.14;
  }
  for (const s of world.ships) if (s && !views.has(s.id)) makeView(s.id);
}

function updateCamera(): void {
  const own = myShip();
  const focus = own && !own.docked
    ? { x: own.x, z: own.z }
    : { x: 0, z: 0 };
  cam.focus.x += (focus.x - cam.focus.x) * 0.18;
  cam.focus.z += (focus.z - cam.focus.z) * 0.18;
  const cp = Math.cos(cam.pitch);
  camera.position.set(
    cam.focus.x + Math.cos(cam.yaw) * cp * cam.dist,
    Math.sin(cam.pitch) * cam.dist + 30,
    cam.focus.z + Math.sin(cam.yaw) * cp * cam.dist,
  );
  camera.lookAt(cam.focus.x, 0, cam.focus.z);
}

/* ---------------- 选择 / 目标 ---------------- */

function targetFrom(kind: Target['kind'], id: number): Target | null {
  if (kind === 'ship') {
    const s = world.ships[id];
    if (!s || !s.alive) return null;
    return { kind, id, x: s.x, z: s.z, name: MODELS[s.modelId].name };
  }
  if (kind === 'station') return { kind, id, x: 0, z: 0, name: 'KOR-7 VII // STATION' };
  const f = world.fields[id];
  if (!f) return null;
  return { kind, id, x: f.x, z: f.z, name: `ASTEROID BELT ${id === 0 ? 'ALPHA' : 'BETA'}` };
}

function selectTarget(t: Target | null): void {
  target = t;
  renderTarget();
}

const proj = new THREE.Vector3();
function screenOf(x: number, z: number): { x: number; y: number; ok: boolean } {
  proj.set(x, 0, z).project(camera);
  return { x: (proj.x + 1) / 2 * W, y: (1 - proj.y) / 2 * H, ok: proj.z < 1 };
}

function pick(px: number, py: number): Target | null {
  let best: Target | null = null; let bestD = 1e9;
  for (const s of world.ships) {
    if (!s || !s.alive || s.docked || s.id === 0) continue;
    const q = screenOf(s.x, s.z);
    if (!q.ok) continue;
    const d = Math.hypot(q.x - px, q.y - py);
    if (d < 34 && d < bestD) { bestD = d; best = targetFrom('ship', s.id); }
  }
  const st = screenOf(0, 0);
  if (st.ok && Math.hypot(st.x - px, st.y - py) < 70 && 70 < bestD) best = targetFrom('station', 0);
  return best;
}

/* ---------------- 指令 ---------------- */

function lockOn(t: Target): void {
  if (t.kind !== 'ship') { toast('锁定只对舰船有效'); return; }
  send({ k: 'lock', target: t.id });
  toast(`LOCKING ⟶ ${t.name}`);
}

function fly(mode: 'approach' | 'orbit' | 'keep'): void {
  if (!target) { toast('先选择目标'); return; }
  if (target.kind === 'belt') {
    const s = myShip(); if (!s) return;
    const f = world.fields[target.id]!;
    const a = Math.atan2(s.z - f.z, s.x - f.x);
    const px = f.x + Math.cos(a) * f.r * 0.92;
    const pz = f.z + Math.sin(a) * f.r * 0.92;
    send({ k: 'move', ids: [myId], x: px, z: pz, heading: 0, formation: 'line' });
    toast(`APPROACH ⟶ ${target.name}`);
    return;
  }
  const anchor = target.kind === 'station' ? stationId() : target.id;
  const range = mode === 'orbit' ? 500 : mode === 'keep' ? 900 : 250;
  send({ k: 'flight', mode, target: anchor, range });
  toast(`${mode.toUpperCase()} ⟶ ${target.name}`);
}

function toggleWeapons(): void {
  const s = myShip(); if (!s) return;
  const on = !s.weaponsOn;
  send({ k: 'weapons', on });
  s.weaponsOn = on;
  if (on && target?.kind === 'ship' && s.lockedTarget !== target.id) lockOn(target);
  toast(on ? 'TURRETS ONLINE · F1' : 'TURRETS OFFLINE');
}

function toggleMine(): void {
  const s = myShip(); if (!s) return;
  const on = !s.mining;
  send({ k: 'mining', on });
  s.mining = on;
  toast(on ? 'MINING LASER ACTIVE · 采矿激光已开' : 'MINING LASER OFF');
}

function dockAction(): void {
  if (pilot?.docked) { send({ k: 'undock' }); return; }
  const own = myShip(); if (!own) return;
  if (dist(own, { x: 0, z: 0 }) > 320) { fly('approach'); toast('距离过远：先接近空间站'); return; }
  send({ k: 'dock' });
}

/* ---------------- 主循环 ---------------- */

let last = performance.now();
let acc = 0;
let frames = 0; let fpsT = 0; let fps = 0;
let simT = 0; let hudT = 0; let mineFx = 0;
let wasDocked = true;
const STEP = 1 / 30;

function frame(): void {
  const now = performance.now();
  const realDt = Math.max(0.0001, (now - last) / 1000);
  const dt = Math.min(0.12, realDt);
  last = now;

  // 键盘平移（EVE 相机也可以 WASD 微调）
  if (keys.has('a')) cam.yaw += 0.9 * dt;
  if (keys.has('d')) cam.yaw -= 0.9 * dt;
  if (keys.has('w')) cam.dist = Math.max(160, cam.dist - 420 * dt);
  if (keys.has('s')) cam.dist = Math.min(1400, cam.dist + 420 * dt);
  updateCamera();

  // 网络模式：快照已经由 worker 推进；单人离线仍走本地 tick
  if (!net.status || net.status !== 'online') {
    acc += dt;
    while (acc >= STEP) { world.tick(STEP); acc -= STEP; }
  }

  // 尾迹/采矿激光
  mineFx += dt;
  const own = myShip();
  if (mineFx > 0.11) {
    mineFx = 0;
    if (own && own.alive && !own.docked && own.mining) {
      let best = -1; let bd = Infinity;
      for (const f of world.fields) {
        const d = Math.hypot(own.x - f.x, own.z - f.z) - f.r;
        if (d < 260 && d < bd) { bd = d; best = f.id; }
      }
      if (best >= 0) {
        const f = world.fields[best]!;
        const a = Math.atan2(own.z - f.z, own.x - f.x);
        const from = new THREE.Vector3(own.x, 0, own.z);
        const to = new THREE.Vector3(f.x + Math.cos(a) * f.r * 0.92, 0, f.z + Math.sin(a) * f.r * 0.92);
        fx.spawnShot(from, to, true, camera.position, 0x9ff5ff, 0.1, 2.2);
      }
    }
    if (own && own.alive && !own.docked && own.flightMode !== 'stop') {
      const tail = new THREE.Vector3(own.x - Math.cos(own.heading) * 55, 1, own.z - Math.sin(own.heading) * 55);
      const tip = new THREE.Vector3(own.x, 1, own.z);
      fx.spawnWarp(tail, tip, camera.position);
    }
  }

  // 弹道事件 → 特效
  bus.shots(world, fx, camera.position);
  bus.ewar(world.ships as never, fx, camera.position, dt);
  fx.update(dt);

  syncViews();
  if (stationRoot) { stationRoot.rotation.y += dt * 0.004; stationRoot.visible = !document.body.classList.contains('docked'); }
  belt?.update(dt);
  if (document.body.classList.contains('docked')) {
    // 站内界面是纯 DOM：停靠时冻结 3D 渲染并清空画布，把帧率留给 UI
    scene.stage.renderer.info.reset();
    scene.stage.renderer.clear();
  } else if (perf.value) {
    // EVE 视角重在舰船与 HUD：关掉 Bloom/ACES 合成，直接走轻量前向渲染
    scene.stage.renderer.info.reset();
    scene.stage.renderer.render(scene.stage.scene, camera);
    perf.value.autoAdjust(fps, realDt);
  } else {
    scene.stage.renderer.render(scene.stage.scene, camera);
  }

  simT += dt; hudT += dt;
  frames++; fpsT += realDt;
  if (fpsT >= 1) { fps = frames / fpsT; frames = 0; fpsT = 0; }
  if (hudT > 0.18) { hudT = 0; renderHud(); }
  if (simT > 2) {
    simT = 0;
    // 客户端也要给 NPC 补目标（服务器才是权威，但本地预览需要）
    if (net.status !== 'online') autoTargetLocal();
  }
  (document.getElementById('fps') as HTMLElement).textContent =
    `${fps.toFixed(0)} FPS · ${(perf.value ? perf.value.scale.toFixed(2) + 'x · ' : '')}${scene.stage.renderer.info.render.calls} CALLS`;
  requestAnimationFrame(frame);
}

function autoTargetLocal(): void {
  for (const s of world.ships) {
    if (!s.alive || s.team !== 2) continue;
    if (s.targetId >= 0 && world.ships[s.targetId]?.alive) continue;
    let best = -1; let bd = Infinity;
    for (const o of world.ships) {
      if (!o.alive || o.team === 2 || o.docked) continue;
      const d = (o.x - s.x) ** 2 + (o.z - s.z) ** 2;
      if (d < bd) { bd = d; best = o.id; }
    }
    s.targetId = best;
  }
}

/* ---------------- HUD ---------------- */

function renderHud(): void {
  const p = pilot;
  if (p) {
    (document.getElementById('pName') as HTMLElement).textContent = p.name.toUpperCase();
    (document.getElementById('pCorp') as HTMLElement).textContent = meCorp ? `[${meCorp.tag}] ${meCorp.name}` : 'NO CORPORATION';
    (document.getElementById('pSec') as HTMLElement).textContent = p.sec.toFixed(1);
    (document.getElementById('pIsk') as HTMLElement).textContent = fmt(p.isk);
    (document.getElementById('pOre') as HTMLElement).textContent = fmt(p.ore);
    const md = p.active ? MODELS[p.active] : null;
    (document.getElementById('pShip') as HTMLElement).textContent = md ? md.name : 'POD ONLY';
    (document.getElementById('pKills') as HTMLElement).textContent = String(p.kills);
    (document.getElementById('pDeaths') as HTMLElement).textContent = String(p.deaths);
      if (p.docked) { wasDocked = true; openDock(); document.body.classList.add('docked'); if (cam.dist > 700) cam.dist = 900; }
    else {
      closeDock(); document.body.classList.remove('docked'); cam.dist = 240;
      if (wasDocked) {
        wasDocked = false;
        const s = p.shipId !== undefined ? world.ships[p.shipId] : undefined;
        if (s) cam.focus.set(s.x, 0, s.z);
      }
    }
  }
  const own = myShip();
  if (own) {
    const md = MODELS[own.modelId];
    (document.getElementById('shipName') as HTMLElement).innerHTML =
      `${esc(md.name)} <small>${esc(md.role)} // ${esc(md.tag)}</small>`;
    bar('sh', own.shield / own.shieldMax, `${Math.round(own.shield / own.shieldMax * 100)}%`);
    bar('ar', own.armor / own.armorMax, `${Math.round(own.armor / own.armorMax * 100)}%`);
    bar('hu', own.structure / own.structureMax, `${Math.round(own.structure / own.structureMax * 100)}%`);
    (document.getElementById('capRing') as HTMLElement).style.setProperty('--c', String(own.capPercent));
    (document.getElementById('capV') as HTMLElement).textContent = String(Math.round(own.capPercent * 100));
    (document.getElementById('cargoTxt') as HTMLElement).textContent = `CARGO ${Math.round(own.cargo)}/${own.cargoMax}`;
    setMod('guns', own.weaponsOn);
    setMod('mine', own.mining);
    setMod('approach', own.flightMode === 'approach');
    setMod('orbit', own.flightMode === 'orbit');
    const lock = document.getElementById('lk0') as HTMLElement;
    const locked = own.lockedTarget >= 0;
    lock.className = `lock ${locked ? 'on' : own.lockTarget >= 0 ? 'cur' : ''}`;
    lock.innerHTML = locked ? 'LOCKED<i style="width:100%"></i>' :
      own.lockTarget >= 0 ? `LOCK ${Math.min(99, Math.round(own.lockTimer / 1.6 * 100))}%<i style="width:${Math.min(100, own.lockTimer / 1.6 * 100)}%"></i>` : 'LOCK<i></i>';
    const tl = document.getElementById('tgtLine') as HTMLElement;
    if (own.lockedTarget >= 0) {
      const t = world.ships[own.lockedTarget];
      tl.innerHTML = `LOCKED · <b>${t ? esc(MODELS[t.modelId].name) : '—'}</b> · ${t ? km(dist(own, t)) : ''} · CAP ${Math.round(own.capPercent * 100)}%`;
    } else if (own.lockTarget >= 0) {
      tl.innerHTML = `LOCKING · ${Math.round(own.lockTimer / 1.6 * 100)}%`;
    } else {
      tl.textContent = own.mining ? 'MINING LASER ACTIVE · 矿石进入货舱' : 'NO TARGET · 从 OVERVIEW 选择目标';
    }
  }
  renderOverview();
  renderTarget();
  if (target) renderTargetPanel();
}

function bar(id: string, pct: number, text: string): void {
  (document.getElementById(id + 'Bar') as HTMLElement).style.width = `${Math.max(0, Math.min(1, pct)) * 100}%`;
  (document.getElementById(id + 'Txt') as HTMLElement).textContent = text;
}
function setMod(m: string, on: boolean): void {
  const el = document.querySelector(`.mod[data-mod="${m}"]`);
  el?.classList.toggle('on', on);
}

function renderOverview(): void {
  const own = myShip();
  const rows: Array<{ t: Target; d: number; type: string; hostile: boolean }> = [];
  for (const s of world.ships) {
    if (!s || s.id === 0 || !s.alive || s.id === myId) continue;
    if (s.docked && s.team !== 2) continue;
    const md = MODELS[s.modelId];
    rows.push({ t: { kind: 'ship', id: s.id, x: s.x, z: s.z, name: md.name }, d: own ? dist(own, s) : 0, type: s.team === 2 ? 'HOSTILE' : 'FRIENDLY', hostile: s.team === 2 });
  }
  rows.push({ t: { kind: 'station', id: 0, x: 0, z: 0, name: 'KOR-7 VII // STATION' }, d: own ? dist(own, { x: 0, z: 0 }) : 0, type: 'STATION', hostile: false });
  for (const f of world.fields) rows.push({ t: { kind: 'belt', id: f.id, x: f.x, z: f.z, name: `ASTEROID BELT ${f.id === 0 ? 'ALPHA' : 'BETA'}` }, d: own ? dist(own, f) : 0, type: `ORE ${fmt(f.ore)}`, hostile: false });
  rows.sort((a, b) => a.d - b.d);
  const el = document.getElementById('ovRows') as HTMLElement;
  el.innerHTML = rows.slice(0, 14).map((r) => {
    const sel = target && target.kind === r.t.kind && target.id === r.t.id;
    const ic = r.t.kind === 'station' ? '◈' : r.t.kind === 'belt' ? '◍' : r.hostile ? '▲' : '▼';
    return `<div class="row ${sel ? 'sel' : ''} ${r.hostile ? 'hostile' : ''} k-${r.t.kind}" data-k="${r.t.kind}" data-id="${r.t.id}">
      <span class="ic">${ic}</span><span class="nm">${esc(r.t.name)}</span><span class="ds">${km(r.d)}</span><span class="ty">${r.type}</span></div>`;
  }).join('');
  (document.getElementById('ovCount') as HTMLElement).textContent = `${rows.length} CONTACTS`;
  for (const row of Array.from(el.querySelectorAll<HTMLElement>('.row'))) {
    row.onclick = () => { selectTarget(targetFrom(row.dataset.k as Target['kind'], Number(row.dataset.id))); };
    row.oncontextmenu = (e) => { e.preventDefault(); const t = targetFrom(row.dataset.k as Target['kind'], Number(row.dataset.id)); if (t) { selectTarget(t); showMenu(e.clientX, e.clientY, t); } };
  }
}

function renderTarget(): void {
  const panel = document.getElementById('tgtPanel') as HTMLElement;
  if (!target) { panel.classList.remove('on'); return; }
  panel.classList.add('on');
  const t = target;
  (document.getElementById('tName') as HTMLElement).textContent = t.name;
  let type = 'STATION'; let hostile = false;
  if (t.kind === 'ship') { const s = world.ships[t.id]; type = s ? `${MODELS[s.modelId].hull.toUpperCase()} · ${s.team === 2 ? 'HOSTILE' : 'FRIENDLY'}` : '—'; hostile = s?.team === 2; }
  else if (t.kind === 'belt') type = 'ASTEROID BELT';
  (document.getElementById('tType') as HTMLElement).textContent = type;
  for (const b of Array.from(document.querySelectorAll<HTMLElement>('#tgtPanel [data-act]'))) {
    const a = b.dataset.act ?? '';
    if (a === 'lock' || a === 'weapons') b.style.display = t.kind === 'ship' ? '' : 'none';
  }
  (document.getElementById('tName') as HTMLElement).style.color = hostile ? '#ff8f83' : '#ffb000';
  const s = t.kind === 'ship' ? world.ships[t.id] : null;
  if (s) {
    (document.getElementById('tSh') as HTMLElement).style.width = `${s.shield / s.shieldMax * 100}%`;
    (document.getElementById('tAr') as HTMLElement).style.width = `${s.armor / s.armorMax * 100}%`;
    (document.getElementById('tHu') as HTMLElement).style.width = `${s.structure / s.structureMax * 100}%`;
    (document.getElementById('tCap') as HTMLElement).textContent = `CAP ${Math.round(s.capPercent * 100)}%`;
    (document.getElementById('tSig') as HTMLElement).textContent = `SIG ${Math.round(s.signature)}M`;
  } else {
    (document.getElementById('tSh') as HTMLElement).style.width = '0%';
    (document.getElementById('tAr') as HTMLElement).style.width = '0%';
    (document.getElementById('tHu') as HTMLElement).style.width = '0%';
    (document.getElementById('tCap') as HTMLElement).textContent = t.kind === 'belt' ? 'ORE FIELD' : 'NO FIRE';
    (document.getElementById('tSig') as HTMLElement).textContent = '';
  }
}
function renderTargetPanel(): void {
  const own = myShip();
  (document.getElementById('tDist') as HTMLElement).textContent = own && target ? km(dist(own, target)) : '—';
}

/* ---------------- 右键菜单 ---------------- */

function showMenu(x: number, y: number, t: Target): void {
  const menu = document.getElementById('menu') as HTMLElement;
  const opts: Array<[string, string, string]> = [];
  if (t.kind === 'ship') {
    opts.push(['锁定目标', 'LOCK', 'lock'], ['接近', 'APPROACH', 'approach'], ['环绕 500m', 'ORBIT', 'orbit'], ['保持 900m', 'KEEP', 'keep']);
  } else if (t.kind === 'station') {
    opts.push(['接近空间站', 'APPROACH', 'approach'], ['停靠', 'DOCK', 'dock']);
  } else {
    opts.push(['接近矿带', 'APPROACH', 'approach'], ['开启采矿激光', 'MINE', 'mine']);
  }
  menu.innerHTML = opts.map(([a, b, k]) => `<button data-m="${k}">${a}<small>${b}</small></button>`).join('');
  menu.style.left = `${Math.min(W - 230, x)}px`;
  menu.style.top = `${Math.min(H - opts.length * 34 - 20, y)}px`;
  menu.classList.add('on');
  for (const btn of Array.from(menu.querySelectorAll<HTMLElement>('button'))) {
    btn.onclick = () => { menu.classList.remove('on'); act(btn.dataset.m ?? '', t); };
  }
}
document.addEventListener('click', (e) => {
  const menu = document.getElementById('menu') as HTMLElement;
  if (!(e.target as HTMLElement).closest('#menu')) menu.classList.remove('on');
});

function act(a: string, t: Target = target ?? targetFrom('station', 0)!): void {
  selectTarget(t);
  if (a === 'lock') lockOn(t);
  else if (a === 'approach') fly('approach');
  else if (a === 'orbit') fly('orbit');
  else if (a === 'keep') fly('keep');
  else if (a === 'dock') { if (pilot?.docked) send({ k: 'undock' }); else dockAction(); }
  else if (a === 'mine') { send({ k: 'mining', on: true }); toast('MINING LASER ACTIVE'); }
  else if (a === 'weapons') toggleWeapons();
}

/* ---------------- 停靠界面 ---------------- */

let dockOpen = false;
let dockTab = 'hangar';
function openDock(): void {
  if (dockOpen) { renderDock(); return; }
  dockOpen = true;
  (document.getElementById('dock') as HTMLElement).classList.add('on');
  renderDock();
}
function closeDock(): void {
  if (!dockOpen) return;
  dockOpen = false;
  (document.getElementById('dock') as HTMLElement).classList.remove('on');
}
function renderDock(): void {
  if (!pilot) return;
  const P = pilot;
  (document.getElementById('dockIsk') as HTMLElement).textContent = `ISK ${fmt(P.isk)}`;
  (document.getElementById('mktOre') as HTMLElement).textContent = fmt(P.ore);
  (document.getElementById('clDeaths') as HTMLElement).textContent = String(P.deaths);
  (document.getElementById('clKills') as HTMLElement).textContent = String(P.kills);
  const hangar = document.getElementById('hangarList') as HTMLElement;
  const act = P.active ? MODELS[P.active] : null;
  const stats = act ? `<div class="dockmsg" style="margin:10px 0 4px">ACTIVE FIT // ${esc(act.name)}
    <div class="kv"><span>SHIELD / ARMOR / STRUCT</span><b>${act.shield} / ${act.armor} / ${act.structure}</b></div>
    <div class="kv"><span>CAPACITOR · RECHARGE</span><b>${act.capacitor} · ${act.recharge}s</b></div>
    <div class="kv"><span>SPEED · RANGE</span><b>${act.speed} m/s · ${(act.range / 1000).toFixed(1)} km</b></div>
    <div class="kv"><span>TURRETS</span><b>${act.turrets} × ${act.turret.toUpperCase()}</b></div>
    <div class="kv"><span>FITTED MODULES</span><b>${act.modules.length ? act.modules.join(' / ').toUpperCase() : 'NONE'}</b></div></div>` : '';
  hangar.innerHTML = stats + P.ships.map((id) => {
    const m = MODELS[id];
    return `<div class="shiprow"><div class="nm"><b>${esc(m.name)}</b><i>${esc(m.role)} // ${esc(m.tag)}</i></div>
      <span class="${P.active === id ? 'data' : ''}">${P.active === id ? 'ACTIVE' : 'IN HANGAR'}</span>
      <button class="btn" data-activate="${id}" ${P.active === id ? 'disabled' : ''}>SET ACTIVE</button></div>`;
  }).join('') + `<div class="dockmsg">共 ${P.ships.length} 艘 · 每艘船独立损失</div>`;
  for (const b of Array.from(hangar.querySelectorAll<HTMLElement>('[data-activate]'))) {
    b.onclick = () => send({ k: 'activate', id: b.dataset.activate as ModelId });
  }
  const mkt = document.getElementById('marketList') as HTMLElement;
  const ids: ModelId[] = ['AH350', 'AH360', 'AH370', 'KV091', 'KV095', 'NX770', 'NX780', 'DR500', 'SC880', 'SC890'];
  mkt.innerHTML = ids.map((id) => {
    const m = MODELS[id]; const price = m.cost * 1000;
    return `<div class="buyrow"><div class="nm"><b>${esc(m.name)}</b><i>${esc(m.role)} // ${esc(m.tag)}</i></div>
      <span class="lbl">${fmt(price)} ISK</span><button class="btn" data-buy="${id}" ${P.isk < price ? 'disabled' : ''}>BUY</button></div>`;
  }).join('');
  for (const b of Array.from(mkt.querySelectorAll<HTMLElement>('[data-buy]'))) {
    b.onclick = () => send({ k: 'buyShip', id: b.dataset.buy as ModelId });
  }
  const corp = document.getElementById('corpInfo') as HTMLElement;
  corp.innerHTML = meCorp
    ? `<div class="kv"><span>CORP</span><b>[${esc(meCorp.tag)}] ${esc(meCorp.name)}</b></div><div class="kv"><span>MEMBERS</span><b>${meCorp.members.length}</b></div><button class="btn rd" id="corpLeave" style="margin-top:9px">LEAVE CORP</button>`
    : '<div class="dockmsg">尚未加入军团。创建军团或加入现有军团，聊天输入 /c 进入军团频道。</div>';
  const cl = document.getElementById('corpLeave');
  if (cl) cl.onclick = () => net.social({ t: 'social', a: 'allyLeave' });
  const list = document.getElementById('corpList') as HTMLElement;
  list.innerHTML = social.filter((a) => !meCorp || a.id !== meCorp.id).map((a) => `<div class="buyrow"><div class="nm"><b>[${esc(a.tag)}] ${esc(a.name)}</b><i>${a.members.length} MEMBERS</i></div><button class="btn" data-join="${a.id}">JOIN</button></div>`).join('');
  for (const b of Array.from(list.querySelectorAll<HTMLElement>('[data-join]'))) b.onclick = () => net.social({ t: 'social', a: 'allyJoin', id: b.dataset.join! });
}

/* ---------------- 输入 ---------------- */

const canvas = document.getElementById('viewport') ?? document.querySelector('canvas')!;
let drag = false; let sx = 0; let sy = 0; let moved = 0; let downTarget: Target | null = null;

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  drag = true; sx = e.clientX; sy = e.clientY; moved = 0; downTarget = pick(e.clientX, e.clientY);
});
window.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const dx = e.clientX - sx; const dy = e.clientY - sy;
  moved += Math.abs(dx) + Math.abs(dy);
  if (moved > 6) {
    cam.yaw -= dx * 0.005;
    cam.pitch = Math.min(1.25, Math.max(0.06, cam.pitch - dy * 0.004));
  }
  sx = e.clientX; sy = e.clientY;
});
canvas.addEventListener('pointerup', (e) => {
  if (e.button !== 0 || !drag) return;
  drag = false;
  if (moved < 8) selectTarget(downTarget ?? pick(e.clientX, e.clientY));
});
canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  const t = pick(e.clientX, e.clientY) ?? target;
  if (t) { selectTarget(t); showMenu(e.clientX, e.clientY, t); }
});
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  cam.dist = Math.min(1400, Math.max(160, cam.dist * (e.deltaY > 0 ? 1.09 : 0.92)));
}, { passive: false });

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'enter' && document.activeElement?.id !== 'chatIn') { (document.getElementById('chatIn') as HTMLInputElement).focus(); e.preventDefault(); return; }
  keys.add(k);
  if (k === 'f1') { e.preventDefault(); toggleWeapons(); }
  if (k === 'f2') { e.preventDefault(); toggleMine(); }
  if (k === 'f3') { e.preventDefault(); fly('approach'); }
  if (k === 'f4') { e.preventDefault(); fly('orbit'); }
  if (k === 'w') { e.preventDefault(); dockAction(); }
  if (k === 'escape') { (document.getElementById('menu') as HTMLElement).classList.remove('on'); const ci = document.getElementById('chatIn') as HTMLInputElement; ci.blur(); }
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

// 模块按钮
for (const b of Array.from(document.querySelectorAll<HTMLElement>('.mod'))) {
  b.onclick = () => {
    const m = b.dataset.mod ?? '';
    if (m === 'guns') toggleWeapons();
    else if (m === 'mine') toggleMine();
    else if (m === 'approach') fly('approach');
    else if (m === 'orbit') fly('orbit');
  };
}
(document.getElementById('btnDock') as HTMLElement).onclick = dockAction;
(document.getElementById('btnStop') as HTMLElement).onclick = () => { send({ k: 'flight', mode: 'stop', target: -1, range: 0 }); toast('ALL STOP'); };
(document.getElementById('undock') as HTMLElement).onclick = () => send({ k: 'undock' });
for (const b of Array.from(document.querySelectorAll<HTMLElement>('[data-act]'))) b.onclick = () => act(b.dataset.act ?? '');
for (const t of Array.from(document.querySelectorAll<HTMLElement>('.tab'))) {
  t.onclick = () => {
    dockTab = t.dataset.tab ?? 'hangar';
    for (const x of Array.from(document.querySelectorAll<HTMLElement>('.tab'))) x.classList.toggle('on', x === t);
    for (const p of Array.from(document.querySelectorAll<HTMLElement>('[data-pane]'))) p.classList.toggle('on', p.dataset.pane === dockTab);
  };
}
(document.getElementById('sellAll') as HTMLElement).onclick = () => send({ k: 'sellOre', amount: pilot?.ore ?? 0 });
(document.getElementById('sellHalf') as HTMLElement).onclick = () => send({ k: 'sellOre', amount: Math.floor((pilot?.ore ?? 0) / 2) });
(document.getElementById('corpMake') as HTMLElement).onclick = () => {
  const name = (document.getElementById('corpName') as HTMLInputElement).value.trim();
  const tag = (document.getElementById('corpTag') as HTMLInputElement).value.trim();
  if (!name || !tag) { toast('军团名与 TAG 必填'); return; }
  net.social({ t: 'social', a: 'allyCreate', name, tag });
};

function chatSend(): void {
  const input = document.getElementById('chatIn') as HTMLInputElement;
  const raw = input.value.trim();
  if (!raw) return;
  input.value = '';
  const corp = raw.startsWith('/c ');
  const text = corp ? raw.slice(3) : raw;
  net.social({ t: 'social', a: 'chat', ch: corp ? 'alliance' : 'global', text });
}
(document.getElementById('chatSend') as HTMLElement).onclick = chatSend;
(document.getElementById('chatIn') as HTMLElement).addEventListener('keydown', (e) => {
  e.stopPropagation();
  if ((e as KeyboardEvent).key === 'Enter') { e.preventDefault(); chatSend(); (document.getElementById('chatIn') as HTMLInputElement).blur(); }
});

function chatLine(text: string, from?: string, tag?: string, sys = false): void {
  const log = document.getElementById('chatLog') as HTMLElement;
  const line = document.createElement('div');
  line.className = `ln${sys ? ' sys' : ''}`;
  line.innerHTML = sys ? `<b>›</b> ${text}` : `<b>${esc(tag ? `[${tag}] ` : '')}${esc(from ?? '')}:</b> ${esc(text)}`;
  log.appendChild(line);
  while (log.children.length > 40) log.removeChild(log.firstChild!);
  log.scrollTop = log.scrollHeight;
}

/* ---------------- 网络 ---------------- */

function applyRemote(snap: Snap): void {
  const first = !views.size;
  applySnap(world, snap);
  if (first || net.shipId !== myId) {
    myId = net.shipId;
    const own = world.ships[myId];
    if (own) { const h = own.heading; cam.yaw = h + Math.PI; }
  }
  for (const s of world.ships) if (s && !views.has(s.id)) makeView(s.id);
  net.status = 'online';
}

net.onSnap = applyRemote;
net.onStatus = () => {
  const el = document.getElementById('linkline') as HTMLElement;
  el.textContent = net.status === 'online'
    ? `LINK ONLINE · ${net.ping}MS · T${net.tick} · ${net.peers}P`
    : `LINK ${net.status.toUpperCase()} …`;
  el.style.color = net.status === 'online' ? '#35d0c0' : '#ffb000';
};
net.onPilot = (p) => {
  pilot = p;
  if (p.shipId !== undefined) { net.shipId = p.shipId; myId = p.shipId; }
  if (p.docked) { openDock(); document.body.classList.add('docked'); }
  else { closeDock(); document.body.classList.remove('docked'); }
  renderHud();
};
net.onNotice = (text, kind) => { toast(text); chatLine(text, undefined, undefined, true); if (kind === 'warn') chatLine(text, undefined, undefined, true); };
net.onChat = (m) => chatLine(m.text, m.from, m.tag, false);
net.onSocial = (me, all) => { meCorp = me; social = all; if (dockOpen) renderDock(); };

/* ---------------- 启动 ---------------- */

async function boot(): Promise<void> {
  await gate();
  document.getElementById('signOut')?.addEventListener('click', () => location.reload());
  protos.value = await loadPrototypes(lib, (done, total, key) => {
    loading.textContent = `STREAMING HULLS … ${done}/${total} ${key}`;
  });
  loading.style.display = 'none';

  belt = new BeltLayer(scene.stage.scene, world, lib.mats.hullMetal, lib.mats.armorPlate, await loadRockGeometry());

  // 空间站：使用外网下载的 Mothership_MS001.glb（不再用任何几何体拼装）
  const stationDoc = await new GLTFLoader().loadAsync('./assets/models/runtime/Mothership_MS001.glb');
  const stationRootObj = stationDoc.scene;
  const box = new THREE.Box3().setFromObject(stationRootObj);
  const size = box.getSize(new THREE.Vector3());
  const k = 470 / Math.max(size.x, size.z, 1e-6);
  stationRootObj.scale.setScalar(k);
  stationRootObj.updateMatrixWorld(true);
  const b2 = new THREE.Box3().setFromObject(stationRootObj);
  const c = new THREE.Vector3(); b2.getCenter(c);
  stationRootObj.position.set(-c.x, -c.y + 30, -c.z);
  stationRootObj.rotation.y = 0.4;
  decimateGroup(stationRootObj, 0.14);
  stationRootObj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const src = Array.isArray(m.material) ? m.material[0] : m.material;
    if (src && (src as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
      const mat = src as THREE.MeshStandardMaterial;
      mat.color.multiplyScalar(0.55);
      mat.emissive = new THREE.Color(0x0a1418);
      mat.emissiveIntensity = 0.55;
    }
  });
  scene.stage.scene.add(stationRootObj);
  stationRoot = stationRootObj;

  scene.rig.dist = 400;

  net.onSnap = applyRemote;
  net.onStatus?.();
  net.connect();

  perf.value = new Perf(scene.stage, W, H, views, () => { for (const q of views.values()) { q.hi.visible = false; q.mid.visible = false; q.far.visible = false; } });
  perf.value.detect();

  const api = {
    world, net, views, get pilot() { return pilot; }, get myId() { return myId; },
    get target() { return target; },
    send, act, selectTarget, openDock, closeDock,
    focus: (x: number, z: number, d = 420) => { cam.focus.set(x, 0, z); cam.dist = d; },
    cam, fps: () => fps, quality: (s: number, bloom: boolean) => perf.value?.apply(s, bloom, -1), renderOnce: () => scene.stage.composer.render(),
    station: () => stationView,
  };
  (window as unknown as { __eve: typeof api }).__eve = api;
  (window as unknown as { __ready: boolean }).__ready = true;

  // 默认先选空间站，玩家一进来就知道该干什么
  selectTarget(targetFrom('station', 0));
  chatLine('欢迎登舰。右键目标 → LOCK / APPROACH / ORBIT；F1 武器组，F2 采矿激光。', undefined, undefined, true);
  requestAnimationFrame(frame);
}

void boot().catch((err) => {
  loading.textContent = `BOOT FAILURE: ${String(err)}`;
  console.error(err);
});
