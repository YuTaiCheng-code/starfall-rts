import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MatKey } from '../ships/kit';

export interface ShipAsset {
  key: string;
  label: string;
  group: THREE.Group;
  lod: THREE.LOD;
  tris: number;
  trisLod: number;
  size: THREE.Vector3;
  /** 轮廓比：长/宽、长/高，用于自动分类校验 */
  ratio: { length: number; width: number; height: number };
  materials: MatKey[];
  dispose(): void;
}

const ROLES: MatKey[] = ['hullMetal', 'armorPlate', 'engineGlow', 'cockpitGlass', 'trim'];

/** 按原始材质的语义给部件分配统一材质角色 */
function classify(name: string, mat: THREE.Material): MatKey {
  const n = name.toLowerCase();
  const std = mat as THREE.MeshStandardMaterial;
  if (/glass|window|cockpit|canopy|view|visor/i.test(n)) return 'cockpitGlass';
  if (/engine|thrust|exhaust|nozzle|flame|thruster|plume/i.test(n)) return 'engineGlow';
  if (/decal|stripe|mark|insignia|antenna|sensor|radar|trim/i.test(n)) return 'trim';
  if (/armor|armament|plate|hull|body|frame|structure|panel|deck|cannon|turret|weapon|gun/i.test(n)) return 'armorPlate';
  const c = std.color ? std.color.getHex() : 0x888888;
  const lum = ((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11;
  return lum > 110 ? 'hullMetal' : 'armorPlate';
}

/** 把一个 GLB 场景按 5 种角色合并，得到每舰 5 个 draw call */
export function mergeByRole(root: THREE.Object3D, lib: Record<MatKey, THREE.Material>): { group: THREE.Group; tris: number; used: MatKey[] } {
  root.updateMatrixWorld(true);
  const buckets = new Map<MatKey, THREE.BufferGeometry[]>();
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const rel = new THREE.Matrix4();

  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!(mesh as unknown as { isMesh?: boolean }).isMesh || !mesh.geometry) return;
    const meshName = `${mesh.name || ''}|${(Array.isArray(mesh.material) ? mesh.material[0] : mesh.material)?.name ?? ''}`;
    // 剔除投影承接面 / AO 板 / 地面等非舰体网格（它们会把包围盒撑成一块巨板）
    if (/shadow|catcher|ao_?plane|ground|backdrop|collision|helper|dummy|_lod/i.test(meshName)) return;
    const src = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const role = classify(src?.name ?? '', src ?? new THREE.MeshStandardMaterial());
    const geo = mesh.geometry.clone();
    // 只保留 position/normal/uv，避免属性不一致导致 merge 失败
    for (const key of Object.keys(geo.attributes)) {
      if (!['position', 'normal', 'uv'].includes(key)) geo.deleteAttribute(key);
    }
    if (!geo.getAttribute('uv')) {
      const count = geo.getAttribute('position').count;
      geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    if (!geo.getAttribute('normal')) geo.computeVertexNormals();
    rel.multiplyMatrices(inv, mesh.matrixWorld);
    geo.applyMatrix4(rel);
    const list = buckets.get(role) ?? [];
    list.push(geo);
    buckets.set(role, list);
  });

  const group = new THREE.Group();
  let tris = 0;
  const used: MatKey[] = [];
  for (const role of ROLES) {
    const list = buckets.get(role);
    if (!list || !list.length) continue;
    const merged = mergeGeometries(list, false);
    for (const g of list) g.dispose();
    if (!merged) continue;
    tris += (merged.getIndex()?.count ?? merged.getAttribute('position').count) / 3;
    const m = new THREE.Mesh(merged, lib[role]);
    m.name = `ship_${role}`;
    group.add(m);
    used.push(role);
  }
  return { group, tris: Math.round(tris), used };
}

export interface LoadOptions {
  url: string;
  lodUrl?: string;
  targetLength: number;
  lib: Record<MatKey, THREE.Material>;
}

/** 归一化：长轴对齐 +X（舰艏朝 +X）、包围盒中心归零、按舰种长度等比缩放 */
function normalize(group: THREE.Group, targetLength: number): { size: THREE.Vector3; ratio: ShipAsset['ratio'] } {
  const box = new THREE.Box3().setFromObject(group);
  const size = new THREE.Vector3();
  box.getSize(size);
  const axes: Array<['x' | 'y' | 'z', number]> = [['x', size.x], ['y', size.y], ['z', size.z]];
  axes.sort((a, b) => b[1] - a[1]);
  const longest = axes[0][0];
  if (longest === 'y') group.rotation.z = -Math.PI / 2;
  if (longest === 'z') group.rotation.y = Math.PI / 2;

  const box2 = new THREE.Box3().setFromObject(group);
  const s2 = new THREE.Vector3();
  box2.getSize(s2);
  const scale = targetLength / Math.max(1e-4, s2.x);
  const wrapper = new THREE.Group();
  wrapper.add(group);
  group.scale.setScalar(scale);

  const box3 = new THREE.Box3().setFromObject(wrapper);
  const center = new THREE.Vector3();
  box3.getCenter(center);
  wrapper.position.set(-center.x, -center.y, -center.z);
  const finalBox = new THREE.Box3().setFromObject(wrapper);
  const finalSize = new THREE.Vector3();
  finalBox.getSize(finalSize);
  return {
    size: finalSize,
    ratio: {
      length: finalSize.x,
      width: finalSize.z,
      height: finalSize.y,
    },
  };
}

export async function loadShip(opts: LoadOptions): Promise<Omit<ShipAsset, 'label' | 'key' | 'dispose'> & { inner: THREE.Group }> {
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(opts.url);
  const hi = mergeByRole(gltf.scene, opts.lib);
  const norm = normalize(hi.group, opts.targetLength);

  const lod = new THREE.LOD();
  lod.addLevel(hi.group, 0);

  let trisLod = hi.tris;
  if (opts.lodUrl) {
    try {
      const low = await loader.loadAsync(opts.lodUrl);
      const lo = mergeByRole(low.scene, opts.lib);
      normalize(lo.group, opts.targetLength);
      lod.addLevel(lo.group, opts.targetLength * 1.4);
      trisLod = lo.tris;
    } catch {
      trisLod = 0;
    }
  }

  return { group: hi.group, lod, tris: hi.tris, trisLod, size: norm.size, ratio: norm.ratio, materials: hi.used, inner: hi.group };
}

/** 释放 LOD 内所有几何与材质引用 */
export function disposeShip(asset: ShipAsset): void {
  asset.lod.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      o.clear();
    }
  });
  asset.lod.removeFromParent();
  asset.lod.clear();
}
