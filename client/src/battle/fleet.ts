import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptSimplifier } from 'meshoptimizer';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HULLS, type HullClass } from '../../../shared/src/balance';
import { mergeByRole } from '../showcase/loader';
import { HULL_COLORS } from '../data/hullcolors';
import type { MatLib } from '../showcase/materials';

export interface HullProto {
  hull: HullClass;
  hi: THREE.Group;
  mid: THREE.Group;
  far: THREE.Group;
  proxy: THREE.Group;
  tris: number;
  length: number;
}

const KEYS: Record<HullClass, string> = {
  frigate: 'Frigate_AH350', destroyer: 'Destroyer_KV091', cruiser: 'Cruiser_NX770',
  battlecruiser: 'Battlecruiser_DR500', carrier: 'Carrier_SC880',
};

/**
 * 五型舰的几何原型只加载一次，战场上每艘舰都是 clone（共享 geometry / material）。
 * 这里不用 THREE.LOD —— 克隆 LOD 的层级语义容易出错，改用显式远近两套 + 距离切换。
 */
export async function loadPrototypes(
  lib: MatLib,
  onProgress?: (done: number, total: number, key: string) => void,
): Promise<Record<HullClass, HullProto>> {
  const loader = new GLTFLoader();
  const out = {} as Record<HullClass, HullProto>;
  const hulls = Object.keys(KEYS) as HullClass[];
  let done = 0;
  for (const hull of hulls) {
    const key = KEYS[hull];
    const hiDoc = await loader.loadAsync(`./assets/models/runtime/${key}.glb`);
    const hi = mergeByRole(hiDoc.scene, lib.mats, HULL_COLORS[key]);
    const midDoc = await loader.loadAsync(`./assets/models/runtime/${key}_LOD1.glb`);
    const mid = mergeByRole(midDoc.scene, lib.mats, HULL_COLORS[key]);
    const farDoc = await loader.loadAsync(`./assets/models/runtime/${key}_LOD2.glb`);
    const far = mergeByRole(farDoc.scene, lib.mats, HULL_COLORS[key]);
    await MeshoptSimplifier.ready;
    decimateGroup(far.group, 0.02);
    decimateGroup(mid.group, 0.45);
    // 归一化：不同作者导出的轴向不一致，先把最长轴旋到 +X，再按真实舰长缩放
    const raw = new THREE.Box3().setFromObject(hi.group).getSize(new THREE.Vector3());
    const yawFix = raw.x >= Math.max(raw.y, raw.z) ? 0 : raw.z >= raw.y ? Math.PI / 2 : 0;
    for (const g of [hi.group, mid.group, far.group]) {
      g.rotation.set(0, yawFix, 0);
      g.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(g);
      const size = b.getSize(new THREE.Vector3());
      const c = b.getCenter(new THREE.Vector3());
      const s = HULLS[hull].length / Math.max(1e-6, Math.max(size.x, size.z));
      g.scale.setScalar(s);
      g.position.set(-c.x * s, -c.y * s, -c.z * s);
    }
    const proxy = makeProxy(hull, far.group, lib);
    // 远距盒体代理也带主舰色，否则远处一片灰蓝像未贴图
    const mainMat = (hi.group.children[0] as THREE.Mesh | undefined)?.material as THREE.MeshStandardMaterial | undefined;
    if (mainMat?.color) {
      proxy.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const pm = (m.material as THREE.MeshStandardMaterial).clone();
        pm.color.copy(mainMat.color);
        pm.metalness = 0.3; pm.roughness = 0.6;
        m.material = pm;
      });
    }
    out[hull] = {
      hull, hi: hi.group, mid: mid.group, far: far.group, proxy,
      tris: hi.tris, length: HULLS[hull].length,
    };
    done++;
    onProgress?.(done, hulls.length, key);
  }
  return out;
}

/**
 * 兜底弹道 LOD：用三个盒体拼出舰体轮廓，三角面 < 60。
 * 软渲染 / 极远距离用它替代 4 万面的远模，保证战略视角也能跑起来。
 */
function makeProxy(hull: HullClass, far: THREE.Group, lib: MatLib): THREE.Group {
  const box = new THREE.Box3().setFromObject(far);
  const size = box.getSize(new THREE.Vector3());
  const L = Math.max(1, size.x);
  const H = Math.max(1, size.y);
  const W = Math.max(1, size.z);

  const parts: THREE.BufferGeometry[] = [];
  const slab = (l: number, w: number, h: number, x: number, y: number, z: number): void => {
    const g = new THREE.BoxGeometry(l, h, w);
    g.translate(x, y, z);
    parts.push(g);
  };
  // 舰体主段 + 上层脊背 + 舰桥 + 尾部引擎组 + 侧舷挂载
  slab(L * 0.98, W * 0.78, H * 0.42, 0, 0, 0);
  slab(L * 0.52, W * 0.44, H * 0.30, L * 0.04, H * 0.32, 0);
  slab(L * 0.16, W * 0.2, H * 0.22, L * 0.36, H * 0.52, 0);
  slab(L * 0.14, W * 0.86, H * 0.5, -L * 0.42, 0, 0);
  slab(L * 0.34, W * 0.16, H * 0.16, -L * 0.14, -H * 0.02, W * 0.46);
  slab(L * 0.34, W * 0.16, H * 0.16, -L * 0.14, -H * 0.02, -W * 0.46);
  if (hull === 'carrier') slab(L * 0.52, W * 1.2, H * 0.08, L * 0.14, H * 0.4, 0);
  if (hull === 'battlecruiser') slab(L * 0.36, W * 0.3, H * 0.8, L * 0.3, H * 0.12, 0);
  if (hull === 'destroyer') slab(L * 0.42, W * 0.24, H * 0.24, L * 0.3, -H * 0.18, 0);

  const merged = mergeGeometries(parts, false);
  const g = new THREE.Group();
  const mesh = new THREE.Mesh(merged, lib.mats.hullMetal);
  // 引擎口：一块琥珀色自发光板，让盒体代理在远距离也能认出朝向
  const glowGeo = new THREE.PlaneGeometry(W * 0.62, H * 0.5);
  const glow = new THREE.Mesh(glowGeo, lib.mats.engineGlow);
  glow.rotation.y = -Math.PI / 2;
  glow.position.set(-L * 0.5, 0, 0);
  g.add(glow);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  g.add(mesh);
  return g;
}

/**
 * 远模减面：把 LOD2 的三角面压到约 5%，保证 80 舰同屏时仍是几十万面而不是几千万。
 * 只对远模型做，近/中模保留原始 PBR 细节。
 */
export function decimateGroup(group: THREE.Group, ratio: number): void {
  const meshes: THREE.Mesh[] = [];
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.geometry) meshes.push(m);
  });
  for (const m of meshes) {
    let g = m.geometry;
    if (!g.getAttribute('position')) continue;
    if (!g.index) g = mergeVertices(g);
    const idx = g.index;
    const pos = g.getAttribute('position');
    if (!idx || !pos) continue;
    if (idx.count < 1800) continue;
    const src = new Uint32Array(idx.array);
    // glTF 常见交织属性（InterleavedBufferAttribute）：先摊平，否则 meshopt 会断言失败
    const packed = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      packed[i * 3] = pos.getX(i);
      packed[i * 3 + 1] = pos.getY(i);
      packed[i * 3 + 2] = pos.getZ(i);
    }
    const target = Math.max(240, Math.floor((src.length * ratio) / 3) * 3);
    // 焊接顶点：合并模型多为逐面拆点，不焊接的话网格全是边界，简化器无从下手
    const verts: number[] = [];
    const remap = new Int32Array(pos.count).fill(-1);
    const map = new Map<string, number>();
    for (let i = 0; i < pos.count; i++) {
      const x = packed[i * 3]!;
      const y = packed[i * 3 + 1]!;
      const z = packed[i * 3 + 2]!;
      const k = `${Math.round(x * 5000)}|${Math.round(y * 5000)}|${Math.round(z * 5000)}`;
      let id = map.get(k);
      if (id === undefined) {
        id = verts.length / 3;
        map.set(k, id);
        verts.push(x, y, z);
      }
      remap[i] = id;
    }
    const widx = new Uint32Array(src.length);
    for (let i = 0; i < src.length; i++) widx[i] = remap[src[i]!]!;
    const wpos = new Float32Array(verts);
    let out: Uint32Array;
    try {
      [out] = MeshoptSimplifier.simplify(widx, wpos, 3, target, 0.5);
    } catch (err) {
      console.warn('simplify skipped', (err as Error).message);
      continue;
    }
    const ng = new THREE.BufferGeometry();
    ng.setAttribute('position', new THREE.BufferAttribute(wpos, 3));
    ng.setIndex(new THREE.BufferAttribute(out, 1));
    ng.computeVertexNormals();
    ng.computeBoundingSphere();
    console.log('DECIM', (src.length/3), '->', (out.length/3));
    m.geometry = ng;
  }
}

export interface ShipView {
  id: number;
  hull: HullClass;
  root: THREE.Group;
  hi: THREE.Group;
  proxy: THREE.Group;
  mid: THREE.Group;
  far: THREE.Group;
  ring: THREE.Mesh;
  bars: HTMLElement;
  faction: 'player' | 'enemy';
  length: number;
  /** 上一帧位置，用于 30Hz → 60fps 插值 */
  px: number;
  pz: number;
  dead: boolean;
}

const RING_GEO = new THREE.RingGeometry(0.965, 1, 72);
const RING_MAT = new THREE.MeshBasicMaterial({
  color: 0xffb000, transparent: true, opacity: 0.55, depthTest: false,
  side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
});

/** 为一型舰创建一艘可见实体（含选中环与血条 DOM） */
export function createView(
  proto: HullProto, id: number, faction: 'player' | 'enemy',
): ShipView {
  const root = new THREE.Group();
  const hi = proto.hi.clone();
  const mid = proto.mid.clone();
  const far = proto.far.clone();
  hi.name = 'hi';
  mid.name = 'mid';
  far.name = 'far';
  const proxy = proto.proxy.clone();
  proxy.name = 'proxy';
  proxy.visible = false;
  root.add(hi, mid, far, proxy);

  const ringOf = proto.length * 0.30;
  const ring = new THREE.Mesh(RING_GEO, RING_MAT.clone());
  ring.rotation.x = -Math.PI / 2;
  ring.scale.setScalar(ringOf);
  ring.visible = false;
  (ring.material as THREE.MeshBasicMaterial).color.set(faction === 'player' ? 0xffb000 : 0xff4d3d);
  root.add(ring);

  const bars = document.createElement('div');
  bars.className = 'ubar';
  bars.innerHTML =
    '<i class="sh"></i><i class="ar"></i><i class="st"></i><i class="cp"></i>';
  document.getElementById('bars')?.appendChild(bars);

  return {
    id, hull: proto.hull, root, hi, mid, far, proxy, ring, bars, faction,
    length: proto.length, px: 0, pz: 0, dead: false,
  };
}

/** 三档 LOD：1.6×舰长内用高模，4.5×内用中模，再远用压到 3 万面上下的远模 */
export function updateLod(v: ShipView, camDistance: number): void {
  // 强制代理模式（性能演示用）：所有舰一律走盒体
  if (PROXY_MODE && PROXY_MIN === 0) {
    v.hi.visible = false;
    v.mid.visible = false;
    v.far.visible = false;
    v.proxy.visible = true;
    return;
  }
  // 绝对距离分档：贴近 420 内高模，1100 内中模，再远走减面远模；>2400 走盒体代理
  const near = camDistance < 420;
  const mid = !near && camDistance < 1100;
  const farTier = !near && !mid;
  const prox = farTier && PROXY_MODE && camDistance > PROXY_MIN;
  v.hi.visible = near;
  v.mid.visible = mid;
  v.far.visible = farTier && !prox;
  v.proxy.visible = prox;
}

/** 软渲染兜底：远距离改用盒体代理 */
let PROXY_MODE = false;
let PROXY_MIN = 2400;
export function setProxyMode(on: boolean, minDist = 2400): void { PROXY_MODE = on; PROXY_MIN = minDist; }

export function disposeView(v: ShipView): void {
  v.root.removeFromParent();
  (v.ring.material as THREE.Material).dispose();
  v.bars.remove();
  v.root.clear();
}
