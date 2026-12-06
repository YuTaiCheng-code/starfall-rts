import * as THREE from 'three';
import { createStage } from './showcase/stage';
import { createMaterials, silhouetteMaterial, reviewMaterial } from './showcase/materials';
import { loadShip, disposeShip, type ShipAsset } from './showcase/loader';
import { MANIFEST } from './data/assets';
import { HULLS } from '../../shared/src/balance';
import { renderSilhouetteRows, renderThreeView, setTitle, setStamp } from './ui/hud';

type Shot = 'lineup' | 'silhouette' | 'threeview';

const params = new URLSearchParams(location.search);
const SHOT = (params.get('shot') ?? 'lineup') as Shot;
const W = window.innerWidth;
const H = window.innerHeight;
const TOP = 116;
const BOTTOM = 26;

const stage = createStage(W, H);
const lib = createMaterials(stage.renderer);
const assets: ShipAsset[] = [];
const tmpBox = new THREE.Box3();
const tmpV = new THREE.Vector3();

function overlay(text: string): void {
  let el = document.getElementById('loading');
  if (!el) {
    el = document.createElement('div');
    el.id = 'loading';
    el.style.cssText = 'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;' +
      'background:#070A0F;color:#FFB000;font:600 15px/1 "DejaVu Sans Mono",monospace;letter-spacing:.32em;z-index:9';
    document.body.appendChild(el);
  }
  el.textContent = text;
}
function hideOverlay(): void { document.getElementById('loading')?.remove(); }

async function loadFleet(): Promise<void> {
  for (let i = 0; i < MANIFEST.length; i++) {
    const meta = MANIFEST[i];
    overlay(`LOADING ${i + 1}/${MANIFEST.length} · ${meta.key}`);
    const res = await loadShip({
      url: `./assets/models/runtime/${meta.key}.glb`,
      lodUrl: `./assets/models/runtime/${meta.key}_LOD1.glb`,
      targetLength: HULLS[meta.hull].length,
      lib: lib.mats,
    });
    const entry: ShipAsset = {
      key: meta.key, label: meta.cls,
      group: res.group, lod: res.lod,
      tris: res.tris, trisLod: res.trisLod,
      size: res.size, ratio: res.ratio,
      materials: res.materials,
      dispose: () => disposeShip(entry),
    };
    stage.scene.add(entry.lod);
    assets.push(entry);
  }
}

function boxOf(a: ShipAsset): THREE.Box3 {
  return tmpBox.setFromObject(a.lod);
}

/** 评审板：5 条横向展台，每舰按展台宽度归一化，3/4 视角 */
function bandLayout(fill: number, yaw: number): number {
  const bandH = (H - TOP - BOTTOM) / assets.length;
  assets.forEach((a, i) => {
    a.lod.scale.setScalar(1);
    a.lod.rotation.set(0, yaw, 0);
    a.lod.position.set(0, 0, 0);
    a.lod.updateMatrixWorld(true);
    const size = boxOf(a).getSize(tmpV);
    const s = Math.min((W * fill) / size.x, (bandH * 0.82) / size.y);
    a.lod.scale.setScalar(s);
    a.lod.updateMatrixWorld(true);
    const c = boxOf(a).getCenter(new THREE.Vector3());
    const targetY = TOP + bandH * (i + 0.5);
    a.lod.position.set(W * 0.015 - c.x, (H / 2 - targetY) - c.y, -c.z);
    a.lod.updateMatrixWorld(true);
  });
  return bandH;
}

/** fov 26° 相机：z=0 平面上 1 世界单位 = 1 像素 */
function flatCamera(): THREE.PerspectiveCamera {
  const fov = 26;
  const cam = stage.camera;
  cam.fov = fov;
  cam.aspect = W / H;
  const dist = (H / 2) / Math.tan(THREE.MathUtils.degToRad(fov / 2));
  cam.position.set(0, 0, dist);
  cam.near = dist * 0.1;
  cam.far = dist * 3;
  cam.lookAt(0, 0, 0);
  cam.updateProjectionMatrix();
  return cam;
}

/** 模式 A：PBR 评审板 —— 五舰同屏，统一材质、Bloom、ACES */
function shotLineup(): void {
  const bandH = bandLayout(0.92, -0.36);
  const cam = flatCamera();
  stage.renderer.autoClear = true;
  stage.renderer.setClearColor(0x070a0f, 1);
  stage.renderer.clear();
  stage.renderer.toneMappingExposure = 1.26;
  stage.renderer.render(stage.scene, cam);

  const rows = assets.map((a, i) => ({
    cls: a.label, source: MANIFEST[i].source,
    y: TOP + bandH * i + 10,
    len: a.size.x, beam: a.size.z,
    tri: `${(a.tris / 1000).toFixed(1)}k`,
  }));
  renderSilhouetteRows(rows, 'dark');
  const tri = assets.reduce((s, a) => s + a.tris, 0);
  setTitle('STARFALL // HULL REVIEW', `${(tri / 1000).toFixed(0)}K TRI · 5 HULLS · CC BY 4.0`, 'lineup');
  setStamp('ASSET AUDIT · PBR REPLACED · LOD READY');
}

/** 模式 B：纯黑剪影 —— 只评判轮廓，1:1 真实比例 */
function shotSilhouette(): void {
  const black = silhouetteMaterial();
  assets.forEach((a) => {
    a.lod.traverse((o) => { if (o instanceof THREE.Mesh) o.material = black; });
    a.lod.scale.setScalar(1);
    a.lod.rotation.set(0, 0, 0);
    a.lod.position.set(0, 0, 0);
    a.lod.updateMatrixWorld(true);
    const c = new THREE.Box3().setFromObject(a.group).getCenter(tmpV.clone());
    a.lod.position.set(-c.x, -c.y, -c.z);
    a.lod.updateMatrixWorld(true);
  });
  stage.scene.background = new THREE.Color(0xc9ced4);
  stage.scene.fog = null;
  stage.stars.visible = false;
  stage.bloom.strength = 0;

  const sizes = assets.map((a) => boxOf(a).getSize(new THREE.Vector3()));
  const totalH = sizes.reduce((s2, v) => s2 + v.y, 0) + sizes.length * 20;
  let cursor = totalH / 2;
  assets.forEach((a, i) => {
    const h = sizes[i].y;
    cursor -= h / 2;
    const c = boxOf(a).getCenter(tmpV.clone());
    a.lod.position.y += cursor - c.y;
    a.lod.updateMatrixWorld(true);
    cursor -= h / 2 + 20;
  });

  const maxLen = Math.max(...sizes.map((v) => v.x));
  const aspect = W / H;
  const usable = (H - TOP - BOTTOM) / H;
  let vh = (totalH / usable) * 1.04;
  let vw = vh * aspect;
  if (vw < maxLen * 1.08) { vw = maxLen * 1.08; vh = vw / aspect; }

  const k2 = vh / H;
  const drop = (TOP / 2) * k2 * 1.02;
  assets.forEach((a) => { a.lod.position.y -= drop; a.lod.updateMatrixWorld(true); });
  const cam = new THREE.OrthographicCamera(-vw / 2, vw / 2, vh / 2, -vh / 2, 1, 4000);
  cam.position.set(0, 0, 1600);
  cam.lookAt(0, 0, 0);
  cam.updateProjectionMatrix();

  stage.renderer.autoClear = false;
  stage.renderer.setScissorTest(false);
  stage.renderer.setClearColor(0xc9ced4, 1);
  stage.renderer.clear();
  stage.renderer.render(stage.scene, cam);
  stage.renderer.setClearColor(0x070a0f, 1);

  const rows = assets.map((a, i) => {
    const b = boxOf(a);
    const p = new THREE.Vector3(0, b.max.y, 0).project(cam);
    const sy = (1 - (p.y + 1) / 2) * H;
    return {
      cls: a.label, source: MANIFEST[i].source,
      y: sy - 2, len: a.size.x, beam: a.size.z,
      tri: `${(a.tris / 1000).toFixed(1)}k`,
    };
  });
  renderSilhouetteRows(rows);
  setTitle('STARFALL // SILHOUETTE PASS', `${assets.length} HULLS · 1:1 SCALE · PROFILE AUDIT`, 'silhouette');
  document.body.classList.add('light');
  setStamp('SILHOUETTE REVIEW · NO CHEMICAL ROCKETS');
}

/** 模式 C：三视图技术图纸，5 舰 × 艏/舷/俯 */
function shotThreeView(): void {
  const gray = reviewMaterial();
  assets.forEach((a) => a.lod.traverse((o) => { if (o instanceof THREE.Mesh) o.material = gray; }));
  stage.scene.background = new THREE.Color(0x070a0f);
  stage.scene.fog = null;
  stage.stars.visible = false;

  const left = 26, right = W - 26, top = TOP + 18, bottom = H - 30;
  const gap = 5;
  const cw = (right - left - gap * 2) / 3;
  const ch = (bottom - top - gap * 4) / 5;

  const r = stage.renderer;
  r.autoClear = false;
  r.setScissorTest(true);
  r.setClearColor(0x070a0f, 1);
  r.clear();

  const cells: Array<{ label: string; sub: string; x: number; y: number; w: number; h: number }> = [];

  assets.forEach((a, row) => {
    const box = new THREE.Box3().setFromObject(a.lod);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    for (let col = 0; col < 3; col++) {
      const x = left + col * (cw + gap);
      const y = top + row * (ch + gap);
      const aspect = cw / ch;
      const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 8000);
      if (col === 0) {
        const d = Math.max(size.x, size.y) * 2;
        cam.position.set(center.x + d, center.y, center.z);
      } else if (col === 1) {
        const d = Math.max(size.x, size.y) * 2;
        cam.position.set(center.x, center.y, center.z + d);
      } else {
        const d = Math.max(size.x, size.z) * 2;
        cam.position.set(center.x, center.y + d, center.z);
        cam.up.set(0, 0, -1);
      }
      cam.lookAt(center);
      cam.updateProjectionMatrix();
      const wDim = col === 0 ? size.z : size.x;
      const hDim = col === 0 ? size.y : col === 1 ? size.y : size.z;
      const halfH = Math.max(hDim, wDim / aspect) / 2 * 1.1;
      const halfW = halfH * aspect;
      cam.left = -halfW; cam.right = halfW; cam.top = halfH; cam.bottom = -halfH;
      cam.updateProjectionMatrix();

      assets.forEach((o) => { o.lod.visible = o === a; });
      a.lod.updateMatrixWorld(true);
      r.setViewport(x, H - (y + ch), cw, ch);
      r.setScissor(x, H - (y + ch), cw, ch);
      r.render(stage.scene, cam);

      cells.push({ label: '', sub: '', x, y, w: cw, h: ch });
    }
    cells[cells.length - 3] = {
      label: MANIFEST[row].key,
      sub: `${size.x.toFixed(0)} × ${size.z.toFixed(0)} × ${size.y.toFixed(0)} m`,
      x: left, y: top + row * (ch + gap), w: cw, h: ch,
    };
  });
  assets.forEach((a) => { a.lod.visible = true; });
  r.setScissorTest(false);

  renderThreeView(cells);
  setTitle('STARFALL // THREE-VIEW SHEET', `${assets.length} HULLS · ORTHOGRAPHIC · METRES`, 'threeview');
  document.getElementById('fleet')?.classList.add('hidden');
  void 0;
}

async function boot(): Promise<void> {
  document.getElementById('fleet')?.classList.add('hidden');
  await loadFleet();
  hideOverlay();
  console.log('SIZES ' + JSON.stringify(assets.map((a) => ({ k: a.key, t: a.tris, t2: a.trisLod }))));
  if (SHOT === 'silhouette') shotSilhouette();
  else if (SHOT === 'threeview') shotThreeView();
  else shotLineup();
  (window as unknown as { __ready: boolean }).__ready = true;
}

void boot();
