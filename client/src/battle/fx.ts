import * as THREE from 'three';

const BEAM_POOL = 160;
const MARK_POOL = 40;
const ORDER_POOL = 8;

const BEAM_GEO = new THREE.PlaneGeometry(1, 1);
const MARK_GEO = new THREE.RingGeometry(0.9, 1, 40);
const ORDER_GEO = new THREE.RingGeometry(0.86, 1, 64);

interface BeamState { life: number; ttl: number; live: boolean; color: THREE.Color }
interface MarkState { life: number; ttl: number; live: boolean; x: number; z: number; scale: number; color: THREE.Color }

/**
 * 战场视觉反馈，全部合批：
 * 160 发弹道 = 1 个 InstancedMesh，40 个电子战光环 = 1 个，8 个指令落点 = 1 个。
 * 以前每发弹道一个 Mesh + 独立材质（96 个 draw call 上限），现在是 3 个 draw call 封顶。
 */
export class Fx {
  private readonly beamMesh: THREE.InstancedMesh;
  private readonly markMesh: THREE.InstancedMesh;
  private readonly orderMesh: THREE.InstancedMesh;
  private readonly beams: BeamState[] = [];
  private readonly marks: MarkState[] = [];
  private readonly orderLife = new Float32Array(ORDER_POOL).fill(9);

  private cursorBeam = 0;
  private cursorMark = 0;
  private cursorOrder = 0;

  private readonly mid = new THREE.Vector3();
  private readonly end = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly toCam = new THREE.Vector3();
  private readonly side = new THREE.Vector3();
  private readonly basis = new THREE.Matrix4();
  private readonly mat = new THREE.Matrix4();
  private readonly sc = new THREE.Vector3();
  private readonly tmpColor = new THREE.Color();
  private readonly flat = new THREE.Matrix4().makeRotationX(-Math.PI / 2);

  constructor(scene: THREE.Scene) {
    this.beamMesh = this.makeMesh(scene, BEAM_GEO, BEAM_POOL);
    this.markMesh = this.makeMesh(scene, MARK_GEO, MARK_POOL);
    this.orderMesh = this.makeMesh(scene, ORDER_GEO, ORDER_POOL);

    for (let i = 0; i < BEAM_POOL; i++) {
      this.beams.push({ life: 0, ttl: 1, live: false, color: new THREE.Color(0) });
      this.beamMesh.setColorAt(i, this.tmpColor.setHex(0));
    }
    for (let i = 0; i < MARK_POOL; i++) {
      this.marks.push({ life: 0, ttl: 1, live: false, x: 0, z: 0, scale: 0, color: new THREE.Color(0) });
      this.markMesh.setColorAt(i, this.tmpColor.setHex(0));
    }
    for (let i = 0; i < ORDER_POOL; i++) this.orderMesh.setColorAt(i, this.tmpColor.setHex(0));
    if (this.beamMesh.instanceColor) this.beamMesh.instanceColor.needsUpdate = true;
    if (this.markMesh.instanceColor) this.markMesh.instanceColor.needsUpdate = true;
    if (this.orderMesh.instanceColor) this.orderMesh.instanceColor.needsUpdate = true;
  }

  private makeMesh(scene: THREE.Scene, geo: THREE.BufferGeometry, cap: number): THREE.InstancedMesh {
    const material = new THREE.MeshBasicMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    const mesh = new THREE.InstancedMesh(geo, material, cap);
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = cap;
    // 初始全部压成 0 尺寸
    const m = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < cap; i++) mesh.setMatrixAt(i, m);
    scene.add(mesh);
    return mesh;
  }

  /** 从 from 到 to 画一发弹道；camPos 用来把面片转到正对相机 */
  spawnShot(from: THREE.Vector3, to: THREE.Vector3, hit: boolean, camPos: THREE.Vector3, color = -1, ttl = -1, width = 0): void {
    const idx = this.cursorBeam++ % BEAM_POOL;
    const b = this.beams[idx];
    if (!b) return;
    this.dir.copy(to).sub(from);
    let len = this.dir.length();
    if (len < 2) return;
    // 视觉射束超过 700 单位就截断：远距离命中线在屏幕上会糊成一片
    if (len > 700) {
      len = 700;
      this.dir.divideScalar(this.dir.length());
      to = this.end.copy(from).addScaledVector(this.dir, 700);
    } else {
      this.dir.divideScalar(len);
    }
    this.mid.copy(from).add(to).multiplyScalar(0.5);
    this.toCam.copy(camPos).sub(this.mid);
    this.toCam.addScaledVector(this.dir, -this.toCam.dot(this.dir));
    if (this.toCam.lengthSq() < 1e-4) return;
    this.toCam.normalize();
    this.side.crossVectors(this.dir, this.toCam).normalize();
    this.basis.makeBasis(this.dir, this.side, this.toCam);
    this.sc.set(len, width > 0 ? width : hit ? 3.4 : 1.4, 1);
    this.mat.copy(this.basis).scale(this.sc);
    this.mat.setPosition(this.mid);
    this.beamMesh.setMatrixAt(idx, this.mat);
    this.beamMesh.instanceMatrix.needsUpdate = true;
    b.color.setHex(color >= 0 ? color : hit ? 0xffb000 : 0x35d0c0);
    b.life = 0;
    b.ttl = ttl > 0 ? ttl : hit ? 0.26 : 0.16;
    b.live = true;
    this.beamMesh.setColorAt(idx, this.tmpColor.copy(b.color).multiplyScalar(hit ? 0.85 : 0.35));
    if (this.beamMesh.instanceColor) this.beamMesh.instanceColor.needsUpdate = true;
  }

  /** 电子战光环：缠绕=青、标记=琥珀、干扰=红 */
  spawnRing(x: number, z: number, color: number, scale = 90, ttl = 0.5): void {
    const idx = this.cursorMark++ % MARK_POOL;
    const m = this.marks[idx];
    if (!m) return;
    m.x = x; m.z = z; m.scale = scale;
    m.life = 0; m.ttl = ttl; m.live = true;
    m.color.setHex(color);
    this.writeMark(idx, m, scale);
    this.markMesh.setColorAt(idx, this.tmpColor.copy(m.color).multiplyScalar(0.7));
    if (this.markMesh.instanceColor) this.markMesh.instanceColor.needsUpdate = true;
  }

  private writeMark(idx: number, m: MarkState, s: number): void {
    this.mat.identity().scale(this.sc.set(s, 1, s));
    this.mat.multiply(this.flat);
    this.mat.setPosition(m.x, 0.8, m.z);
    this.markMesh.setMatrixAt(idx, this.mat);
    this.markMesh.instanceMatrix.needsUpdate = true;
  }

  /** 后勤链接：一条持续的细光缆 */
  spawnTether(from: THREE.Vector3, to: THREE.Vector3, color: number, camPos: THREE.Vector3): void {
    this.spawnShot(from, to, true, camPos, color, 0.42);
  }

  spawnOrder(x: number, z: number, attack: boolean): void {
    const idx = this.cursorOrder++ % ORDER_POOL;
    this.mat.identity().scale(this.sc.set(180, 1, 180));
    this.mat.multiply(this.flat);
    this.mat.setPosition(x, 0.6, z);
    this.orderMesh.setMatrixAt(idx, this.mat);
    this.orderMesh.instanceMatrix.needsUpdate = true;
    this.orderMesh.setColorAt(idx, this.tmpColor.setHex(attack ? 0xff4d3d : 0x35d0c0).multiplyScalar(0.9));
    if (this.orderMesh.instanceColor) this.orderMesh.instanceColor.needsUpdate = true;
    this.orderLife[idx] = 0;
  }

  /** 跃迁拖尾：冷白长条，配合引擎闪光读作"加速穿越" */
  spawnWarp(from: THREE.Vector3, to: THREE.Vector3, camPos: THREE.Vector3): void {
    this.spawnShot(from, to, true, camPos, 0x7fd0e6, 0.2, 1.5);
  }

  update(dt: number): void {
    for (let i = 0; i < BEAM_POOL; i++) {
      const b = this.beams[i];
      if (!b || !b.live) continue;
      b.life += dt;
      const k = 1 - b.life / b.ttl;
      if (k <= 0) {
        b.live = false;
        this.mat.makeScale(0, 0, 0);
        this.beamMesh.setMatrixAt(i, this.mat);
        this.beamMesh.instanceMatrix.needsUpdate = true;
        continue;
      }
      this.beamMesh.setColorAt(i, this.tmpColor.copy(b.color).multiplyScalar(k * 0.85));
      if (this.beamMesh.instanceColor) this.beamMesh.instanceColor.needsUpdate = true;
    }
    for (let i = 0; i < MARK_POOL; i++) {
      const m = this.marks[i];
      if (!m || !m.live) continue;
      m.life += dt;
      const t = m.life / m.ttl;
      if (t >= 1) {
        m.live = false;
        this.mat.makeScale(0, 0, 0);
        this.markMesh.setMatrixAt(i, this.mat);
        this.markMesh.instanceMatrix.needsUpdate = true;
        continue;
      }
      this.writeMark(i, m, m.scale * (1 + t * 1.15));
      this.markMesh.setColorAt(i, this.tmpColor.copy(m.color).multiplyScalar((1 - t) * 0.85));
      if (this.markMesh.instanceColor) this.markMesh.instanceColor.needsUpdate = true;
    }
    for (let i = 0; i < ORDER_POOL; i++) {
      const t = (this.orderLife[i] ?? 0) + dt;
      this.orderLife[i] = t;
      if (t > 0.9) {
        this.mat.makeScale(0, 0, 0);
        this.orderMesh.setMatrixAt(i, this.mat);
        this.orderMesh.instanceMatrix.needsUpdate = true;
      }
    }
  }
}
