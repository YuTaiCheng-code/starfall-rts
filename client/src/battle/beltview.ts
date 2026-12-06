import * as THREE from 'three';
import type { World } from '../../../shared/src/sim/world';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/** 陨石资产：NASA Bennu 小行星扫描模型（外部 GLB），归一化到 2 单位直径 */
export async function loadRockGeometry(url = './assets/models/runtime/Asteroid_Bennu.glb'): Promise<THREE.BufferGeometry> {
  const doc = await new GLTFLoader().loadAsync(url);
  doc.scene.updateMatrixWorld(true);
  let best: THREE.Mesh | null = null;
  doc.scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.geometry) {
      const c = m.geometry.getAttribute('position')?.count ?? 0;
      if (!best || c > ((best.geometry.getAttribute('position')?.count ?? 0))) best = m;
    }
  });
  if (!best) throw new Error('asteroid asset has no mesh');
  const geo = (best as THREE.Mesh).geometry.clone();
  geo.applyMatrix4((best as THREE.Mesh).matrixWorld);
  geo.computeBoundingBox();
  const box = geo.boundingBox!;
  const size = box.getSize(new THREE.Vector3());
  const s = 1 / Math.max(size.x, size.y, size.z, 1e-6);
  geo.scale(s, s, s);
  geo.computeBoundingSphere();
  const bs = geo.boundingSphere!;
  geo.translate(-bs.center.x, -bs.center.y, -bs.center.z);
  return geo;
}

/**
 * 矿带与空间站。两颗巨型陨石 = 资源点，站点 = 卸货点。
 * 视觉上必须有"能一口吞掉护卫舰"的体量差，否则玩家读不出这是矿带而不是背景岩石。
 */
export class BeltLayer {
  readonly pickables: THREE.Mesh[] = [];
  private readonly fields: THREE.Group[] = [];
  private readonly stations: THREE.Group[] = [];
  private readonly glints: THREE.Points[] = [];
  private readonly rockGeo: THREE.BufferGeometry;

  constructor(scene: THREE.Scene, world: World, _hullMat: THREE.Material, _armorMat: THREE.Material, rockGeo?: THREE.BufferGeometry) {
    if (!rockGeo) throw new Error('BeltLayer requires an external asteroid GLB geometry');
    this.rockGeo = rockGeo;
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x39424c, roughness: 0.92, metalness: 0.22, flatShading: true,
      emissive: 0x0a0f14, emissiveIntensity: 0.4,
    });
    const debris = new THREE.MeshStandardMaterial({
      color: 0x2b333c, roughness: 0.95, metalness: 0.18, flatShading: true,
    });

    for (const f of world.fields) {
      const g = new THREE.Group();
      g.position.set(f.x, 0, f.z);
      const core = new THREE.Mesh(this.rockGeo, rockMat);
      const s = f.r * 0.52;
      core.scale.set(s, s * 0.9, s * 0.94);
      core.rotation.set(0.3, 1.1, 0.2);
      core.name = `field-${f.id}`;
      core.userData.fieldId = f.id;
      g.add(core);
      this.pickables.push(core);

      const mid = new THREE.InstancedMesh(this.rockGeo, rockMat, 6);
      const small = new THREE.InstancedMesh(this.rockGeo, debris, 12);
      const m4 = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const p = new THREE.Vector3();
      const sc = new THREE.Vector3();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.4;
        const rr = f.r * (0.62 + (i % 3) * 0.1);
        p.set(Math.cos(a) * rr, Math.sin(i * 1.7) * 40, Math.sin(a) * rr);
        const k = f.r * (0.09 + (i % 4) * 0.02);
        sc.set(k, k * 0.8, k);
        q.setFromEuler(new THREE.Euler(i * 0.7, i * 1.3, i * 0.4));
        m4.compose(p, q, sc);
        mid.setMatrixAt(i, m4);
      }
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const rr = f.r * (0.55 + (i % 5) * 0.09);
        p.set(Math.cos(a) * rr, Math.sin(i * 2.3) * 70, Math.sin(a) * rr);
        const k = f.r * (0.035 + (i % 3) * 0.012);
        sc.set(k, k, k);
        q.setFromEuler(new THREE.Euler(i * 0.9, i * 0.5, i * 1.1));
        m4.compose(p, q, sc);
        small.setMatrixAt(i, m4);
      }
      mid.frustumCulled = false;
      small.frustumCulled = false;
      g.add(mid, small);

      // 矿脉微光：琥珀点云，采矿时可读作"这块石头是有价值的"
      const pts = new THREE.BufferGeometry();
      const arr = new Float32Array(90 * 3);
      for (let i = 0; i < 90; i++) {
        const a = Math.random() * Math.PI * 2;
        const y = Math.random() * Math.PI - Math.PI / 2;
        const rr = f.r * 0.5 * (0.9 + Math.random() * 0.2);
        arr[i * 3] = Math.cos(a) * Math.cos(y) * rr;
        arr[i * 3 + 1] = Math.sin(y) * rr * 0.7;
        arr[i * 3 + 2] = Math.sin(a) * Math.cos(y) * rr;
      }
      pts.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      const glint = new THREE.Points(pts, new THREE.PointsMaterial({
        color: 0xffb000, size: 5, sizeAttenuation: true, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      glint.frustumCulled = false;
      g.add(glint);
      this.glints.push(glint);
      this.fields.push(g);
      scene.add(g);
    }

    // 空间站不再用几何体拼装：统一由外部下载的 Mothership_MS001 承担
  }

  update(dt: number): void {
    for (const g of this.fields) g.rotation.y += dt * 0.012;
    for (const g of this.stations) g.rotation.y += dt * 0.05;
    for (const p of this.glints) {
      const m = p.material as THREE.PointsMaterial;
      m.opacity = 0.28 + Math.sin(performance.now() * 0.0016) * 0.12;
    }
  }

  dispose(): void {
    this.rockGeo.dispose();
    for (const g of this.fields) g.removeFromParent();
    for (const g of this.stations) g.removeFromParent();
  }
}
