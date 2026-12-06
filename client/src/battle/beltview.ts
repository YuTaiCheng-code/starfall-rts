import * as THREE from 'three';
import type { World } from '../../../shared/src/sim/world';

/** 陨石几何：二十面体顶点做确定性噪声位移，得到带棱角的硬表面碎块（不贴图，靠 PBR 粗糙度吃光） */
function makeRock(seed: number): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = Math.sin(v.x * 3.1 + seed) * Math.cos(v.y * 2.6 - seed) * Math.sin(v.z * 4.2 + seed * 0.5);
    const k = 1 + n * 0.22;
    v.multiplyScalar(k);
    pos.setXYZ(i, v.x, v.y * 0.72, v.z);
  }
  geo.computeVertexNormals();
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

  constructor(scene: THREE.Scene, world: World, hullMat: THREE.Material, armorMat: THREE.Material) {
    this.rockGeo = makeRock(3.7);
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

      const mid = new THREE.InstancedMesh(this.rockGeo, rockMat, 14);
      const small = new THREE.InstancedMesh(this.rockGeo, debris, 40);
      const m4 = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const p = new THREE.Vector3();
      const sc = new THREE.Vector3();
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2 + 0.4;
        const rr = f.r * (0.62 + (i % 3) * 0.1);
        p.set(Math.cos(a) * rr, Math.sin(i * 1.7) * 40, Math.sin(a) * rr);
        const k = f.r * (0.09 + (i % 4) * 0.02);
        sc.set(k, k * 0.8, k);
        q.setFromEuler(new THREE.Euler(i * 0.7, i * 1.3, i * 0.4));
        m4.compose(p, q, sc);
        mid.setMatrixAt(i, m4);
      }
      for (let i = 0; i < 40; i++) {
        const a = (i / 40) * Math.PI * 2;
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
      const arr = new Float32Array(160 * 3);
      for (let i = 0; i < 160; i++) {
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

    for (const st of world.stations) {
      if (!st) continue;
      const g = new THREE.Group();
      g.position.set(st.x, 0, st.z);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(150, 20, 8, 40),
        armorMat,
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 40;
      const spine = new THREE.Mesh(new THREE.CylinderGeometry(34, 46, 210, 10), hullMat);
      spine.rotation.z = Math.PI / 2;
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(58, 58, 74, 12), armorMat);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(210, 16, 26), hullMat);
      const arm2 = new THREE.Mesh(new THREE.BoxGeometry(26, 16, 210), hullMat);
      const dock = new THREE.Mesh(new THREE.TorusGeometry(36, 8, 6, 24), new THREE.MeshBasicMaterial({ color: 0xffb000 }));
      dock.rotation.x = Math.PI / 2;
      dock.position.y = -52;
      g.add(ring, spine, hub, arm, arm2, dock);
      g.scale.setScalar(st.team === 0 ? 1.25 : 1.25);
      g.rotation.y = st.team === 0 ? 0.3 : 2.2;
      this.stations.push(g);
      scene.add(g);
    }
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
