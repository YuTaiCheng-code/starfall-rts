import * as THREE from 'three';

/** 五套统一 PBR 材质键。任何舰体部件只能挂这五种之一。 */
export type MatKey = 'hullMetal' | 'armorPlate' | 'engineGlow' | 'cockpitGlass' | 'trim';

export const MAT_KEYS: MatKey[] = ['hullMetal', 'armorPlate', 'engineGlow', 'cockpitGlass', 'trim'];

type Vec3 = [number, number, number];

const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

/**
 * 建造期几何累加器：所有零件按材质分桶，最后 merge 成 5 个 draw call。
 * 只允许在加载期使用；帧循环里不做任何几何操作。
 */
export class Kit {
  private buckets: Record<MatKey, THREE.BufferGeometry[]> = {
    hullMetal: [], armorPlate: [], engineGlow: [], cockpitGlass: [], trim: [],
  };

  add(geo: THREE.BufferGeometry, mat: MatKey, p: Vec3 = [0, 0, 0], r: Vec3 = [0, 0, 0], s: Vec3 = [1, 1, 1]): this {
    _e.set(r[0], r[1], r[2]);
    _q.setFromEuler(_e);
    _p.set(p[0], p[1], p[2]);
    _s.set(s[0], s[1], s[2]);
    _m4.compose(_p, _q, _s);
    geo.applyMatrix4(_m4);
    this.buckets[mat].push(geo);
    return this;
  }

  /** 长方体：军工盒状结构的主力零件 */
  box(w: number, h: number, d: number, p: Vec3, mat: MatKey, r: Vec3 = [0, 0, 0]): this {
    return this.add(new THREE.BoxGeometry(w, h, d), mat, p, r);
  }

  /** 轴向圆柱：axis 'x' 表示沿舰艏/艉方向 */
  cyl(rTop: number, rBot: number, len: number, seg: number, p: Vec3, mat: MatKey, axis: 'x' | 'y' | 'z' = 'x'): this {
    const g = new THREE.CylinderGeometry(rTop, rBot, len, seg, 1, false);
    if (axis === 'x') g.rotateZ(-Math.PI / 2);
    else if (axis === 'z') g.rotateX(Math.PI / 2);
    return this.add(g, mat, p);
  }

  /** 八棱柱舰段：倒角截面，避免"圆柱+圆锥"的化学火箭感 */
  prism(r: number, len: number, p: Vec3, mat: MatKey, scaleY: number, scaleZ: number, taper = 1): this {
    const g = new THREE.CylinderGeometry(r * taper, r, len, 8, 1, false);
    g.rotateZ(-Math.PI / 2);
    g.rotateX(Math.PI / 8);
    return this.add(g, mat, p, [0, 0, 0], [1, scaleY, scaleZ]);
  }

  /** 圆环（引擎喷口唇口、装甲箍） */
  ring(rIn: number, rOut: number, p: Vec3, mat: MatKey, seg = 16): this {
    const g = new THREE.RingGeometry(rIn, rOut, seg, 1);
    g.rotateY(Math.PI / 2);
    return this.add(g, mat, p);
  }

  /** 桁架：四根纵梁 + 交叉斜撑，用于外露骨架 */
  truss(p: Vec3, len: number, radius: number, mat: MatKey = 'armorPlate'): this {
    const half = radius;
    for (let i = 0; i < 4; i++) {
      const sx = i % 2 === 0 ? 1 : -1;
      const sy = i < 2 ? 1 : -1;
      this.box(len, 0.055 * radius, 0.055 * radius, [p[0], p[1] + sy * half, p[2] + sx * half], mat);
    }
    const bays = Math.max(2, Math.round(len / (radius * 1.9)));
    for (let b = 0; b < bays; b++) {
      const x = p[0] - len / 2 + (b + 0.5) * (len / bays);
      const tilt = (b % 2 === 0 ? 1 : -1) * 0.62 * radius;
      this.box(len / bays * 1.15, 0.05 * radius, 0.05 * radius, [x, p[1] + radius, p[2] - radius], mat, [0, 0, tilt]);
      this.box(len / bays * 1.15, 0.05 * radius, 0.05 * radius, [x, p[1] - radius, p[2] + radius], mat, [0, 0, -tilt]);
    }
    return this;
  }

  /** 舰用炮塔：基座 + 回转壳体 + 双炮管 */
  turret(p: Vec3, scale: number, mat: MatKey = 'armorPlate'): this {
    this.cyl(scale * 0.34, scale * 0.42, scale * 0.34, 12, p, mat, 'y');
    this.box(scale * 0.72, scale * 0.3, scale * 0.56, [p[0] + scale * 0.1, p[1] + scale * 0.24, p[2]], 'hullMetal');
    for (let i = 0; i < 2; i++) {
      const z = p[2] + (i === 0 ? 1 : -1) * scale * 0.14;
      this.cyl(scale * 0.045, scale * 0.055, scale * 1.05, 8, [p[0] + scale * 0.62, p[1] + scale * 0.26, z], 'hullMetal');
      this.cyl(scale * 0.075, scale * 0.075, scale * 0.16, 8, [p[0] + scale * 1.12, p[1] + scale * 0.26, z], 'armorPlate');
    }
    return this;
  }

  /** 传感器桅杆 + 碟形天线 + 鞭状天线 */
  mast(p: Vec3, height: number, scale: number): this {
    this.box(scale * 0.16, height, scale * 0.16, [p[0], p[1] + height / 2, p[2]], 'armorPlate');
    const dish = new THREE.SphereGeometry(scale * 0.5, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2.6);
    this.add(dish, 'hullMetal', [p[0] + scale * 0.18, p[1] + height * 0.78, p[2]], [0, 0, -0.5]);
    this.box(scale * 0.03, height * 0.55, scale * 0.03, [p[0] - scale * 0.2, p[1] + height * 1.1, p[2] + scale * 0.22], 'armorPlate', [0.14, 0, 0.1]);
    this.box(scale * 0.03, height * 0.38, scale * 0.03, [p[0] - scale * 0.2, p[1] + height * 1.02, p[2] - scale * 0.26], 'armorPlate', [-0.12, 0, 0.1]);
    return this;
  }

  /** 导弹舱：外壳 + 蜂窝发射管 + 铰链盖板 */
  missilePod(p: Vec3, w: number, h: number, d: number, tubes: number): this {
    this.box(w, h, d, p, 'armorPlate');
    const cols = Math.ceil(Math.sqrt(tubes));
    const rows = Math.ceil(tubes / cols);
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        if (c * rows + r >= tubes) break;
        const z = p[2] - d / 2 + (c + 0.5) * (d / cols);
        const y = p[1] - h / 2 + (r + 0.5) * (h / rows);
        this.cyl(w * 0.06, w * 0.06, w * 0.1, 6, [p[0] + w / 2, y, z], 'cockpitGlass');
      }
    }
    this.box(w * 0.22, h * 1.06, d * 1.04, [p[0] + w * 0.28, p[1], p[2]], 'hullMetal');
    return this;
  }

  /** 散热栅格：多层薄片，制造"层层装甲"的缝隙感 */
  vents(p: Vec3, w: number, count: number, gap: number, scale: number): this {
    for (let i = 0; i < count; i++) {
      this.box(w, scale * 0.04, scale * 0.02, [p[0], p[1] + i * gap, p[2]], 'armorPlate', [0, 0, 0.12]);
    }
    return this;
  }

  /** 引擎集群：喷口唇口 + 内发光盘 + 万向支架 */
  engineCluster(p: Vec3, radius: number, count: number, spread: number): this {
    const layout: Array<[number, number]> = count === 2
      ? [[0, -1], [0, 1]]
      : count === 3 ? [[0, 0], [0.82, -1], [0.82, 1]]
      : [[-0.7, -1], [-0.7, 1], [0.7, -1], [0.7, 1]];
    for (const [dx, dz] of layout) {
      const cy = p[1] + dz * spread * 0.5;
      const cz = p[2] + dx * spread * 0.5;
      this.cyl(radius * 0.74, radius, radius * 1.5, 14, [p[0] + radius * 0.5, cy, cz], 'hullMetal');
      this.ring(radius * 0.52, radius * 0.92, [p[0] + radius * 1.26, cy, cz], 'armorPlate', 16);
      this.cyl(radius * 0.5, radius * 0.5, radius * 0.1, 14, [p[0] + radius * 1.22, cy, cz], 'engineGlow');
      this.box(radius * 1.1, radius * 0.12, radius * 0.16, [p[0] - radius * 0.1, cy + radius * 0.9, cz], 'armorPlate', [0, 0, 0.15]);
    }
    return this;
  }

  /** 合并分桶，返回可直接建 Mesh 的几何体 */
  merge(): Partial<Record<MatKey, THREE.BufferGeometry>> {
    const out: Partial<Record<MatKey, THREE.BufferGeometry>> = {};
    for (const k of MAT_KEYS) {
      const list = this.buckets[k];
      if (!list.length) continue;
      out[k] = mergeAll(list);
      for (const g of list) g.dispose();
      this.buckets[k] = [];
    }
    return out;
  }
}

/** 轻量合并（只处理 position/normal/uv 三属性，index 统一化） */
function mergeAll(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let vCount = 0;
  let iCount = 0;
  for (const g of list) {
    const pos = g.getAttribute('position');
    vCount += pos.count;
    iCount += g.getIndex() ? g.getIndex()!.count : pos.count;
  }
  const pos = new Float32Array(vCount * 3);
  const nor = new Float32Array(vCount * 3);
  const uv = new Float32Array(vCount * 2);
  const idx = vCount > 65535 ? new Uint32Array(iCount) : new Uint16Array(iCount);
  let vo = 0, io = 0;
  for (const g of list) {
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const u = g.getAttribute('uv');
    pos.set(p.array as Float32Array, vo * 3);
    if (n) nor.set(n.array as Float32Array, vo * 3);
    if (u) uv.set(u.array as Float32Array, vo * 2);
    const index = g.getIndex();
    if (index) {
      const arr = index.array;
      for (let i = 0; i < arr.length; i++) idx[io + i] = arr[i] + vo;
      io += arr.length;
    } else {
      for (let i = 0; i < p.count; i++) idx[io + i] = i + vo;
      io += p.count;
    }
    vo += p.count;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}
