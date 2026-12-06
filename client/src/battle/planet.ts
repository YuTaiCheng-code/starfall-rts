import * as THREE from 'three';
import type { World } from '../../../shared/src/sim/world';
import type { HullClass } from '../../../shared/src/balance';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { decimateGroup, type HullProto } from './fleet';

export interface PlanetMapInfo { x: number; z: number; name: string; territory: number; }
type Side = 0 | 1;

const NODE_DEF = [
  { name: 'REFINERY A', x: -250, z: -150 },
  { name: 'AA BATTERY', x: 260, z: -160 },
  { name: 'REFINERY B', x: -255, z: 170 },
  { name: 'SHIELD ARRAY', x: 255, z: 165 },
];
const POD_COST = 1200;
const AMBER = 0xffb000, RED = 0xff4d3d, CYAN = 0x35d0c0;

interface GroundNode { name: string; x: number; z: number; cap: number; owner: Side | null; ring: THREE.Mesh; beam: THREE.Mesh; label: THREE.Sprite; }
interface GroundUnit {
  id: number; side: Side; node: number; x: number; z: number; mesh: THREE.Object3D;
  shield: number; armor: number; hull: number; smax: number; amax: number; hmax: number;
  cd: number; alive: boolean;
}
interface Pod { mesh: THREE.Object3D; node: number; side: Side; y: number; t: number; delay: number; glow: THREE.Sprite; }

const CSS = `
.pxpanel{position:fixed;right:22px;top:92px;width:392px;z-index:55;background:linear-gradient(180deg,rgba(8,15,22,.97),rgba(5,9,14,.97));border:1px solid rgba(255,176,0,.55);box-shadow:0 0 0 1px rgba(0,0,0,.6),0 18px 60px rgba(0,0,0,.6);color:#c9d6df;font:12px/1.5 "DejaVu Sans Mono",ui-monospace,monospace;display:none;clip-path:polygon(0 0,calc(100% - 18px) 0,100% 18px,100% 100%,18px 100%,0 calc(100% - 18px))}
.pxpanel.on{display:block}
.pxhead{display:flex;justify-content:space-between;align-items:center;padding:12px 16px;border-bottom:1px solid rgba(255,176,0,.3);background:rgba(255,176,0,.06)}
.pxhead b{color:#ffb000;letter-spacing:.16em;font-size:12px}.pxhead i{font-style:normal;color:#5f7383;font-size:10px}
.pxb{padding:12px 16px}.pxname{font-size:18px;color:#e9f1f5;letter-spacing:.1em}.pxsub{color:#5f7383;font-size:10.5px;letter-spacing:.14em;margin-top:3px}
.pxstat{display:flex;justify-content:space-between;margin-top:10px;font-size:10.5px;color:#7d8f9e}.pxstat b{color:#35d0c0}
.pxbar{height:12px;border:1px solid rgba(255,176,0,.32);margin:6px 0 2px;background:#060b11;position:relative;overflow:hidden}
.pxbar i{display:block;height:100%;background:linear-gradient(90deg,#8a5a00,#ffb000);width:0;transition:width .2s}
.pxn{display:flex;flex-direction:column;gap:5px;margin-top:9px}
.pxnrow{border:1px solid rgba(255,255,255,.08);padding:7px 9px;background:rgba(255,255,255,.015)}
.pxnrow .nm{display:flex;justify-content:space-between;font-size:10.5px;letter-spacing:.08em}.pxnrow .cp{font-size:9.5px;color:#5f7383;margin-top:3px}
.pxnrow .pb{height:5px;background:#0a1118;margin-top:4px;border:1px solid rgba(255,255,255,.08)}.pxnrow .pb i{display:block;height:100%;width:0;background:#35d0c0}
.pxbtn{display:flex;gap:8px;padding:12px 16px;border-top:1px solid rgba(255,176,0,.24)}
.pxbtn button{flex:1;background:rgba(255,176,0,.09);border:1px solid rgba(255,176,0,.5);color:#ffb000;font:inherit;font-size:10.5px;letter-spacing:.12em;padding:9px 6px;cursor:pointer}
.pxbtn button:disabled{opacity:.35;cursor:not-allowed}
.pxbtn button.ghost{color:#35d0c0;border-color:rgba(53,208,192,.5);background:rgba(53,208,192,.07)}
#surface{position:fixed;inset:0;z-index:70;display:none;background:#05080b}
#surface.on{display:block}
#surfaceCanvas{position:absolute;inset:0;width:100%;height:100%}
.surfTop{position:absolute;left:22px;top:18px;right:22px;display:flex;justify-content:space-between;align-items:flex-start;pointer-events:none}
.surfBox{background:rgba(6,11,16,.88);border:1px solid rgba(255,176,0,.45);padding:12px 16px;min-width:300px;clip-path:polygon(0 0,calc(100% - 12px) 0,100% 12px,100% 100%,12px 100%,0 calc(100% - 12px))}
.surfBox h2{font:700 13px/1 "DejaVu Sans Mono",monospace;color:#ffb000;letter-spacing:.18em}.surfBox .v{font:700 30px/1 "DejaVu Sans Mono",monospace;color:#eaf2f6;margin-top:8px}
.surfBox small{display:block;color:#5f7383;font:10px "DejaVu Sans Mono",monospace;letter-spacing:.14em;margin-top:6px}
.surfRight{width:300px;background:rgba(6,11,16,.9);border:1px solid rgba(53,208,192,.35);padding:12px;color:#c9d6df;font:11px "DejaVu Sans Mono",monospace}
.surfRight h3{font:700 11px/1 monospace;color:#35d0c0;letter-spacing:.16em;margin-bottom:9px}
.urow{border-top:1px solid rgba(255,255,255,.07);padding:7px 0}
.urow b{font-size:10px;color:#dde7ee}.urow span{float:right;color:#5f7383;font-size:9px}
.ub{height:4px;margin-top:4px;background:#0a1118}.ub i{display:block;height:100%;width:100%}
.ub.sh i{background:#35d0c0}.ub.ar i{background:#ffb000}.ub.hu i{background:#ff4d3d}
.surfFoot{position:absolute;left:22px;bottom:20px;display:flex;gap:10px;z-index:2}
.surfFoot button{background:rgba(255,176,0,.1);border:1px solid rgba(255,176,0,.55);color:#ffb000;padding:10px 18px;font:10.5px monospace;letter-spacing:.14em;cursor:pointer}
.surfFoot button.ghost{color:#35d0c0;border-color:rgba(53,208,192,.5)}
.surfFoot .hint{color:#5f7383;font:10px monospace;align-self:center}
`;

export class PlanetSystem {
  readonly x = -2280; readonly z = 1780; readonly name = 'KEPLER-7B';
  private world: World;
  private nodes: GroundNode[] = [];
  private units: GroundUnit[] = [];
  private pods: Pod[] = [];
  private nextUnit = 1;
  private deployCount = 0;
  private counterCd = 0;
  private panel!: HTMLElement;
  private territory = 0;
  private held = false;
  private oreAcc = 0;
  private orbitBlocked = false;
  private protos!: Record<HullClass, HullProto>;
  private tank: THREE.Group | null = null;
  private surfaceScene: THREE.Scene | null = null;
  private surfaceCam: THREE.PerspectiveCamera | null = null;
  private surfaceRenderer: THREE.WebGLRenderer | null = null;
  private surfaceOn = false;
  private tracer: THREE.LineSegments | null = null;
  private tracerBuf = new Float32Array(120 * 6);
  private tracerLife = 0;
  private lastDom = 0;
  private labelsDirty = true;

  constructor(world: World) { this.world = world; }

  async init(parent: THREE.Object3D, protos: Record<HullClass, HullProto>, rockGeo: THREE.BufferGeometry): Promise<void> {
    this.protos = protos;
    this.buildDom();
    // 外网素材：TesseraRTS 公开仓库的重型坦克 GLB（10k tris，贴图 PBR）
    try {
      const g = await new GLTFLoader().loadAsync('assets/models/runtime/Tank_Heavy.glb');
      const t = g.scene;
      decimateGroup(t, 0.5);
      this.tank = t;
    } catch (e) { console.warn('tank asset failed', e); }
    // 轨道上的行星体：用外网 Bennu 扫描模型放大，不做球体拼装
    const planetMesh = new THREE.Mesh(rockGeo, new THREE.MeshStandardMaterial({
      color: 0x2b3640, roughness: 0.95, metalness: 0.08, emissive: 0x071018, emissiveIntensity: 0.5,
    }));
    planetMesh.scale.setScalar(300);
    planetMesh.position.set(this.x, 0, this.z);
    planetMesh.rotation.set(0.25, 1.1, 0.2);
    parent.add(planetMesh);
    // 表面层独立场景
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x05080b);
    this.surfaceScene = scene;
    this.surfaceCam = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 1, 6000);
    this.surfaceCam.position.set(0, 300, 690);
    this.surfaceCam.lookAt(0, -25, 0);
    scene.add(new THREE.AmbientLight(0xb7cad8, 2.8));
    const sun = new THREE.DirectionalLight(0xffe6bf, 4.0);
    sun.position.set(-320, 500, -180);
    scene.add(sun);
    this.surfaceRenderer = new THREE.WebGLRenderer({ canvas: document.getElementById('surfaceCanvas') as HTMLCanvasElement, antialias: false, powerPreference: 'high-performance' });
    this.surfaceRenderer.setPixelRatio(1);
    this.surfaceRenderer.setSize(Math.round(window.innerWidth * 0.62), Math.round(window.innerHeight * 0.62), false);
    this.surfaceRenderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.surfaceRenderer.toneMappingExposure = 1.0;

    // 地面：Bennu 巨石铺成的岩盘 + 网格
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(1500, 1500, 1, 1), new THREE.MeshStandardMaterial({ color: 0x35434d, roughness: 1, metalness: 0.04, emissive: 0x0b1218, emissiveIntensity: 0.5 }));
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);
    const grid = new THREE.GridHelper(1500, 30, 0x2a4a50, 0x173036);
    (grid.material as THREE.Material).transparent = true; (grid.material as THREE.Material).opacity = 0.35;
    scene.add(grid);
    const rocks = new THREE.InstancedMesh(rockGeo, new THREE.MeshStandardMaterial({ color: 0x485761, roughness: 0.95 }), 14);
    const m4 = new THREE.Matrix4(); const q = new THREE.Quaternion(); const p = new THREE.Vector3(); const sc = new THREE.Vector3();
    for (let i = 0; i < 10; i++) {
      const a = i / 14 * Math.PI * 2 + 0.2; const r = 520 + (i % 4) * 80;
      p.set(Math.cos(a) * r, 8 + (i % 3) * 8, Math.sin(a) * r);
      sc.setScalar(34 + (i % 5) * 12);
      q.setFromEuler(new THREE.Euler(i * 0.6, i * 1.1, i * 0.3));
      m4.compose(p, q, sc); rocks.setMatrixAt(i, m4);
    }
    rocks.frustumCulled = false; scene.add(rocks);

    // 节点
    for (const def of NODE_DEF) {
      const g = new THREE.Group(); g.position.set(def.x, 0, def.z); scene.add(g);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(34, 1.6, 6, 40), new THREE.MeshBasicMaterial({ color: CYAN, transparent: true, opacity: 0.75 }));
      ring.rotation.x = -Math.PI / 2; ring.position.y = 2; g.add(ring);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(10, 26, 95, 10, 1, true), new THREE.MeshBasicMaterial({ color: CYAN, transparent: true, opacity: 0.10, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
      beam.position.y = 47; g.add(beam);
      const label = this.label(def.name); label.position.set(0, 72, 0); g.add(label);
      this.nodes.push({ name: def.name, x: def.x, z: def.z, cap: 0, owner: null, ring, beam, label });
    }

    // 敌方先占两个节点
    for (let i = 0; i < 4; i++) this.spawnUnit(1, 2 + (i % 2), 'destroyer');
    this.nodes[2].cap = -100; this.nodes[3].cap = -100;

    this.tracer = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffd08a, transparent: true, opacity: 1, blending: THREE.AdditiveBlending }));
    const attr = new THREE.BufferAttribute(this.tracerBuf, 3); attr.setUsage(THREE.DynamicDrawUsage);
    this.tracer.geometry.setAttribute('position', attr);
    scene.add(this.tracer);

    window.addEventListener('resize', () => { if (this.surfaceRenderer) this.surfaceRenderer.setSize(Math.round(window.innerWidth * 0.62), Math.round(window.innerHeight * 0.62), false); });
  }

  private label(text: string): THREE.Sprite {
    const c = document.createElement('canvas'); c.width = 512; c.height = 96;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = 'rgba(4,8,12,.82)'; ctx.fillRect(0, 0, 512, 96);
    ctx.strokeStyle = 'rgba(255,176,0,.55)'; ctx.strokeRect(1, 1, 509, 93);
    ctx.fillStyle = '#ffb000'; ctx.font = '700 34px monospace'; ctx.fillText(text, 18, 60);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    sp.scale.set(120, 22, 1);
    return sp;
  }

  private buildDom(): void {
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    this.panel = document.createElement('div'); this.panel.className = 'pxpanel';
    this.panel.innerHTML = `<div class="pxhead"><b>PLANETARY ASSAULT</b><i>ORBITAL COMMAND</i></div>
      <div class="pxb"><div class="pxname">${this.name} <span style="font-size:10px;color:#5f7383">// M-CLASS</span></div>
      <div class="pxsub" id="pxSub">UNCLAIMED TERRITORY · 4 STRATEGIC NODES</div>
      <div class="pxstat"><span>ORBITAL CONTROL</span><b id="pxOrbit">CLEAR</b></div>
      <div class="pxstat"><span>TERRITORY HELD</span><b id="pxPct">0%</b></div>
      <div class="pxbar"><i id="pxFill"></i></div>
      <div class="pxn" id="pxNodes"></div>
      <div class="pxstat" style="margin-top:8px"><span>LANDING PODS</span><b id="pxPods">0 / 12</b></div>
      <div class="pxstat"><span>GROUND ASSETS</span><b id="pxUnits">0</b></div>
      <div class="pxstat"><span>GLOBAL BUFF</span><b id="pxBuff">INACTIVE</b></div>
      </div>
      <div class="pxbtn"><button id="pxLaunch">LAUNCH PODS · 1200 ORE</button><button id="pxSurface" class="ghost">SURFACE VIEW</button><button id="pxClose" class="ghost">CLOSE</button></div>`;
    document.body.appendChild(this.panel);
    const surface = document.createElement('div'); surface.id = 'surface';
    surface.innerHTML = `<canvas id="surfaceCanvas"></canvas>
      <div class="surfTop"><div class="surfBox"><h2>PLANETARY SURFACE // ${this.name}</h2><div class="v" id="sfPct">0%</div><small>TERRITORY CONTROL · LIVE</small></div>
      <div class="surfRight"><h3>GROUND FORCES // 地面部队</h3><div id="sfUnits"></div><div style="margin-top:8px;color:#5f7383">PODS REMAINING <b id="sfPods" style="color:#ffb000">0</b></div></div></div>
      <div class="surfFoot"><button id="sfBack" class="ghost">RETURN TO ORBIT</button><button id="sfDrop">DROP ANOTHER WAVE</button><span class="hint">RMB ORBIT → CAPTURE NODES · 3-LAYER HP</span></div>`;
    document.body.appendChild(surface);
    document.getElementById('pxClose')!.onclick = () => this.closePanel();
    document.getElementById('pxLaunch')!.onclick = () => this.launchPods();
    document.getElementById('pxSurface')!.onclick = () => this.showSurface(true);
    document.getElementById('sfBack')!.onclick = () => this.showSurface(false);
    document.getElementById('sfDrop')!.onclick = () => this.launchPods();
  }

  mapInfo(): PlanetMapInfo { return { x: this.x, z: this.z, name: this.name, territory: this.territory }; }
  openPanel(): void {
    this.starmapOpen = false; this.panel.classList.add('on'); this.refreshDom(true);
    const lb = document.getElementById('pxLaunch') as HTMLButtonElement | null; if (lb) lb.disabled = this.orbitBlocked || this.world.economy.ore[0] < POD_COST;
  }
  closePanel(): void { this.panel.classList.remove('on'); }
  get isPanelOpen(): boolean { return this.panel.classList.contains('on'); }
  get isSurface(): boolean { return this.surfaceOn; }
  starmapOpen = false;

  launchPods(): void {
    if (this.orbitBlocked) return;
    if (this.world.economy.ore[0] < POD_COST) { this.toast('INSUFFICIENT ORE · NEED 1200'); return; }
    this.world.economy.ore[0] -= POD_COST;
    if (this.deployCount >= 12) return;
    this.deployCount += 4;
    for (let i = 0; i < 4; i++) {
      const node = i % 4;
      const proto = this.protos.frigate;
      const mesh = this.unitMesh(proto, 0, 16);
      mesh.position.set((i % 2 ? 1 : -1) * 260, 360, -120 + i * 80);
      this.surfaceScene!.add(mesh);
      const glow = this.glowSprite(0xffb000); glow.position.copy(mesh.position); this.surfaceScene!.add(glow);
      this.pods.push({ mesh, node, side: 0, y: 360, t: 0, delay: i * 0.35, glow });
    }
  }

  private unitMesh(proto: HullProto, side: Side, targetLen: number, tank = false): THREE.Object3D {
    const g = (tank && this.tank ? this.tank : proto.hi).clone(true);
    const box = new THREE.Box3().setFromObject(g);
    const size = box.getSize(new THREE.Vector3());
    const k = targetLen / Math.max(size.x, size.z, 1e-6);
    g.scale.setScalar(k);
    const c = box.getCenter(new THREE.Vector3());
    g.position.set(-c.x * k, -c.y * k, -c.z * k);
    const tint = new THREE.Color(side === 0 ? 0xffb35a : 0xff5b48);
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.material = Array.isArray(m.material) ? m.material.map((mm) => mm.clone()) : (m.material as THREE.Material).clone();
      const mm = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
      if (mm.color) mm.color.lerp(tint, 0.22);
      if (mm.emissive) { mm.emissive.copy(tint); mm.emissiveIntensity = 0.18; }
    });
    const wrap = new THREE.Group(); wrap.add(g); return wrap;
  }

  private glowSprite(color: number): THREE.Sprite {
    const c = document.createElement('canvas'); c.width = c.height = 64; const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,220,150,1)'); g.addColorStop(0.4, 'rgba(255,150,40,.7)'); g.addColorStop(1, 'rgba(255,80,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    sp.scale.setScalar(70); return sp;
  }

  private spawnUnit(side: Side, node: number, hull: HullClass): void {
    const proto = this.protos[hull];
    const n = this.nodes[node]!;
    const mesh = this.unitMesh(proto, side, hull === 'destroyer' ? 40 : 34, true);
    const ang = Math.random() * Math.PI * 2; const r = 22 + Math.random() * 14;
    mesh.position.set(n.x + Math.cos(ang) * r, 6, n.z + Math.sin(ang) * r);
    mesh.rotation.y = Math.random() * Math.PI * 2;
    this.surfaceScene!.add(mesh);
    const smax = side === 0 ? 2400 : 700, amax = side === 0 ? 2800 : 900, hmax = side === 0 ? 2200 : 700;
    this.units.push({ id: this.nextUnit++, side, node, x: mesh.position.x, z: mesh.position.z, mesh, shield: smax, armor: amax, hull: hmax, smax, amax, hmax, cd: 0, alive: true });
  }

  update(dt: number): void {
    const d = Math.min(dt, 0.5);
    this.orbitBlocked = this.checkOrbit();
    this.stepPods(d);
    this.stepGroundAI(d);
    this.stepCapture(d);
    this.stepCombat(d);
    this.stepTracers(d);
    this.oreAcc += d;
    if (this.held && this.oreAcc > 1) { this.world.economy.ore[0] += 20 * Math.floor(this.oreAcc); this.oreAcc -= Math.floor(this.oreAcc); }
    if (this.held) { this.counterCd += d; if (this.counterCd > 45) { this.counterCd = 0; this.enemyCounter(); } }
    this.refreshDom(false);
    if (this.surfaceOn) this.renderSurface();
  }

  private checkOrbit(): boolean {
    for (const s of this.world.ships) {
      if (!s.alive || s.team !== 1) continue;
      if (Math.hypot(s.x - this.x, s.z - this.z) < 800) return true;
    }
    return false;
  }

  private stepPods(dt: number): void {
    for (let i = this.pods.length - 1; i >= 0; i--) {
      const p = this.pods[i]!;
      if (p.delay > 0) { p.delay -= dt; continue; }
      p.t += dt;
      p.y = Math.max(10, 360 - p.t * 300);
      p.mesh.position.y = p.y;
      p.mesh.rotation.y += dt * 2.5;
      p.glow.position.set(p.mesh.position.x, p.y - 20, p.mesh.position.z);
      p.glow.material.opacity = 0.55 + Math.sin(p.t * 30) * 0.25;
      if (p.y <= 12) {
        const n = this.nodes[p.node]!;
        p.glow.removeFromParent(); p.mesh.removeFromParent();
        this.pods.splice(i, 1);
        this.spawnUnitAt(p.side, p.node, n.x + (Math.random() - 0.5) * 40, n.z + (Math.random() - 0.5) * 40, p.side === 0 ? 'frigate' : 'destroyer');
        this.toast('TOUCHDOWN · GROUND UNIT DEPLOYED');
      }
    }
  }

  private spawnUnitAt(side: Side, node: number, x: number, z: number, hull: HullClass): void {
    const proto = this.protos[hull];
    const mesh = this.unitMesh(proto, side, hull === 'destroyer' ? 40 : 34, true);
    mesh.position.set(x, 3, z);
    this.surfaceScene!.add(mesh);
    const smax = side === 0 ? 2400 : 700, amax = side === 0 ? 2800 : 900, hmax = side === 0 ? 2200 : 700;
    this.units.push({ id: this.nextUnit++, side, node, x, z, mesh, shield: smax, armor: amax, hull: hmax, smax, amax, hmax, cd: 0, alive: true });
  }

  private stepGroundAI(dt: number): void {
    for (const u of this.units) {
      if (!u.alive || u.side !== 0) continue;
      const own = this.nodes[u.node]!;
      if (own.owner !== 0) continue;
      let target = -1;
      for (let i = 0; i < this.nodes.length; i++) if (i !== u.node && this.nodes[i]!.owner !== 0) { target = i; break; }
      if (target < 0) continue;
      const n = this.nodes[target]!;
      const dx = n.x - u.x, dz = n.z - u.z, dist = Math.hypot(dx, dz);
      if (dist > 55) { u.x += dx / dist * dt * 110; u.z += dz / dist * dt * 110; }
      else { u.node = target; }
    }
    for (const u of this.units) { if (u.alive) u.mesh.position.set(u.x, 3, u.z); }
  }

  private enemyCounter(): void {
    for (let i = 0; i < 4; i++) {
      const node = 2 + (i % 2);
      const mesh = this.unitMesh(this.protos.destroyer, 1, 16);
      mesh.position.set(node === 2 ? -260 : 260, 360, -120 + i * 40);
      this.surfaceScene!.add(mesh);
      const glow = this.glowSprite(0xff4d3d); glow.position.copy(mesh.position); this.surfaceScene!.add(glow);
      this.pods.push({ mesh, node, side: 1, y: 360, t: 0, delay: i * 0.3, glow });
      this.toast('HOSTILE COUNTER-DROP DETECTED');
    }
  }

  private stepCapture(dt: number): void {
    for (const [i, n] of this.nodes.entries()) {
      const us = this.units.filter((u) => u.alive && u.node === i);
      const pc = us.filter((u) => u.side === 0).length;
      const ec = us.filter((u) => u.side === 1).length;
      if (!pc && !ec) continue;
      if (pc && pc >= ec) n.cap = Math.min(100, n.cap + dt * (pc - ec) * 20);
      else if (ec > pc) n.cap = Math.max(-100, n.cap - dt * (ec - pc) * 20);
      if (n.cap >= 100) n.owner = 0;
      else if (n.cap <= -100) n.owner = 1;
      const col = n.owner === 0 ? AMBER : n.owner === 1 ? RED : CYAN;
      (n.ring.material as THREE.MeshBasicMaterial).color.setHex(col);
      (n.beam.material as THREE.MeshBasicMaterial).color.setHex(col);
      (n.beam.material as THREE.MeshBasicMaterial).opacity = 0.08 + Math.abs(n.cap) / 100 * 0.18;
      // 换色后标记脏，避免每帧重建材质
      this.labelsDirty = true;
    }
    const owned = this.nodes.filter((n) => n.owner === 0).length;
    this.territory = owned / this.nodes.length;
    if (owned === this.nodes.length && !this.held) {
      this.held = true;
      this.toast('PLANET SECURED · +20 ORE/S GLOBAL BUFF');
    }
  }

  private stepCombat(dt: number): void {
    const alive = this.units.filter((u) => u.alive);
    const shots: number[] = [];
    for (const u of alive) {
      u.cd -= dt;
      if (u.cd > 0) continue;
      let best: GroundUnit | null = null; let bd = 190 * 190;
      for (const o of alive) {
        if (o.side === u.side) continue;
        const d = (o.x - u.x) ** 2 + (o.z - u.z) ** 2;
        if (d < bd) { bd = d; best = o; }
      }
      if (best) {
        u.cd = 0.7 + Math.random() * 0.3;
        shots.push(u.x, 8, u.z, best.x, 9, best.z);
        const dmg = u.side === 0 ? 260 + Math.random() * 120 : 40 + Math.random() * 30;
        let left = dmg;
        const s = Math.min(best.shield, left); best.shield -= s; left -= s;
        const a = Math.min(best.armor, left); best.armor -= a; left -= a;
        best.hull -= left;
        if (best.hull <= 0) { best.alive = false; best.mesh.visible = false; }
      }
    }
    if (shots.length) {
      for (let i = 0; i < shots.length / 6 && i < 120; i++) {
        for (let k = 0; k < 6; k++) this.tracerBuf[i * 6 + k] = shots[i * 6 + k]!;
      }
      const attr = (this.tracer!.geometry.getAttribute('position') as THREE.BufferAttribute);
      attr.needsUpdate = true;
      this.tracer!.geometry.setDrawRange(0, Math.min(120, shots.length / 6));
      this.tracerLife = 0.18;
    }
  }

  private stepTracers(dt: number): void {
    if (!this.tracer) return;
    this.tracerLife -= dt;
    (this.tracer.material as THREE.LineBasicMaterial).opacity = Math.max(0, this.tracerLife / 0.18);
    if (this.tracerLife <= 0) this.tracer.geometry.setDrawRange(0, 0);
  }

  private refreshDom(force: boolean): void {
    const now = performance.now();
    if (!force && now - this.lastDom < 120) return;
    this.lastDom = now;
    const pct = Math.round(this.territory * 100);
    const pctEl = document.getElementById('pxPct'); if (pctEl) pctEl.textContent = `${pct}%`;
    const fill = document.getElementById('pxFill') as HTMLElement | null; if (fill) fill.style.width = `${pct}%`;
    const orbit = document.getElementById('pxOrbit'); if (orbit) { orbit.textContent = this.orbitBlocked ? 'BLOCKADED' : 'CLEAR'; orbit.style.color = this.orbitBlocked ? '#ff4d3d' : '#35d0c0'; }
    const lb = document.getElementById('pxLaunch') as HTMLButtonElement | null; if (lb) lb.disabled = this.orbitBlocked || this.world.economy.ore[0] < POD_COST;
    const pods = document.getElementById('pxPods'); if (pods) pods.textContent = `${this.deployCount} / 12`;
    const gunits = document.getElementById('pxUnits'); if (gunits) gunits.textContent = String(this.units.filter(u => u.side === 0 && u.alive).length);
    const list = document.getElementById('pxNodes');
    if (list && (force || this.labelsDirty)) {
      list.innerHTML = this.nodes.map((n) => {
        const owner = n.owner === 0 ? 'FRIENDLY' : n.owner === 1 ? 'HOSTILE' : 'NEUTRAL';
        const val = Math.abs(n.cap);
        const col = n.owner === 0 ? '#ffb000' : n.owner === 1 ? '#ff4d3d' : '#35d0c0';
        return `<div class="pxnrow"><div class="nm"><span>${n.name}</span><span style="color:${col}">${owner}</span></div><div class="pb"><i style="width:${val}%;background:${col}"></i></div><div class="cp">CAPTURE ${Math.round(val)}%</div></div>`;
      }).join('');
      this.labelsDirty = false;
    }
    const sub = document.getElementById('pxSub'); if (sub) { sub.textContent = this.held ? 'SECURED TERRITORY · +20 ORE/S GLOBAL BUFF' : 'UNCLAIMED TERRITORY · 4 STRATEGIC NODES'; sub.style.color = this.held ? '#35d0c0' : '#5f7383'; }
    const buff = document.getElementById('pxBuff'); if (buff) { buff.textContent = this.held ? 'ACTIVE +20 ORE/S' : 'INACTIVE'; buff.style.color = this.held ? '#35d0c0' : '#5f7383'; }
    const sfPct = document.getElementById('sfPct'); if (sfPct) sfPct.textContent = `${pct}%`;
    const sfPods = document.getElementById('sfPods'); if (sfPods) sfPods.textContent = String(this.pods.length);
    const roster = document.getElementById('sfUnits');
    if (roster) {
      const mine = this.units.filter(u => u.side === 0);
      roster.innerHTML = mine.length ? mine.map(u => `<div class="urow"><b>${'TANK-' + u.id}</b><span>${u.alive ? 'ACTIVE' : 'LOST'}</span>
        <div class="ub sh"><i style="width:${Math.max(0, u.shield / u.smax * 100)}%"></i></div>
        <div class="ub ar"><i style="width:${Math.max(0, u.armor / u.amax * 100)}%"></i></div>
        <div class="ub hu"><i style="width:${Math.max(0, u.hull / u.hmax * 100)}%"></i></div></div>`).join('') : '<div style="color:#5f7383">NO GROUND UNITS · LAUNCH PODS</div>';
    }
  }

  private renderSurface(): void {
    if (!this.surfaceRenderer || !this.surfaceScene || !this.surfaceCam) return;
    for (const u of this.units) {
      if (!u.alive) continue;
      u.mesh.position.set(u.x, 3, u.z);
    }
    this.surfaceCam.position.y = 300 + Math.sin(performance.now() * 0.0004) * 5;
    this.surfaceRenderer.render(this.surfaceScene, this.surfaceCam);
  }

  showSurface(on: boolean): void {
    if (on) { this.closePanel(); this.surfaceOn = true; (document.getElementById('surface') as HTMLElement).classList.add('on'); }
    else { this.surfaceOn = false; (document.getElementById('surface') as HTMLElement).classList.remove('on'); this.openPanel(); }
  }

  private toast(msg: string): void { const el = document.getElementById('toast'); if (el) { el.textContent = msg; el.classList.add('on'); setTimeout(() => el.classList.remove('on'), 1600); } }
}
