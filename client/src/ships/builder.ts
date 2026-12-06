import * as THREE from 'three';
import { Kit, type MatKey } from './kit';

/** 确定性随机：同一 seed 永远得到同一艘船，方便回归截图 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface HullSection {
  /** 沿舰体 0(艏) → 1(艉) 的归一化位置 */
  t: number;
  w: number;
  h: number;
  y?: number;
}

export interface ShipSpec {
  key: string;
  length: number;
  sections: HullSection[];
  tower?: { t: number; w: number; h: number; y: number; steps: number };
  outrigger?: { t: number; span: number; w: number; h: number; y: number };
  hangar?: { t: number; w: number; h: number; y: number; depth: number };
  engine: { count: number; radius: number; spread: number };
  turrets: Array<{ t: number; scale: number; y: number }>;
  masts: Array<{ t: number; height: number; y: number }>;
  pods: Array<{ t: number; w: number; h: number; d: number; y: number; tubes: number }>;
  greebles: number;
  seed: number;
}

export interface BuiltHull {
  group: THREE.Group;
  tris: number;
  materials: MatKey[];
}

const X_OF = (t: number, L: number) => (0.5 - t) * L;

/** 在给定截面取表面点，side: 0 顶 1 底 2 左舷 3 右舷 */
function surfacePoint(s: HullSection, side: number, rand: () => number): [number, number, number] {
  const w = s.w / 2;
  const h = s.h / 2;
  const y = s.y ?? 0;
  const k = rand() * 0.86 - 0.1;
  switch (side) {
    case 0: return [k * w * 1.5, y + h, 0];
    case 1: return [k * w * 1.5, y - h, 0];
    case 2: return [k * w * 1.5, y + (rand() - 0.5) * h * 1.1, -w];
    default: return [k * w * 1.5, y + (rand() - 0.5) * h * 1.1, w];
  }
}

/**
 * 参数化硬表面舰体装配：分层装甲 + 外露桁架 + 外挂模块 + 负空间 + 引擎集群。
 * 全程只创建一次几何，后续由 LOD 系统复用。
 */
export function buildHull(spec: ShipSpec, materials: Record<MatKey, THREE.Material>, lod = 0): BuiltHull {
  const kit = new Kit();
  const rand = mulberry32(spec.seed);
  const L = spec.length;

  const at = (t: number): HullSection => {
    const list = spec.sections;
    if (t <= list[0].t) return list[0];
    for (let i = 0; i < list.length - 1; i++) {
      const a = list[i], b = list[i + 1];
      if (t >= a.t && t <= b.t) {
        const f = (t - a.t) / Math.max(1e-6, b.t - a.t);
        return {
          t,
          w: a.w + (b.w - a.w) * f,
          h: a.h + (b.h - a.h) * f,
          y: (a.y ?? 0) + ((b.y ?? 0) - (a.y ?? 0)) * f,
        };
      }
    }
    return list[list.length - 1];
  };

  // ── 1. 舰段芯体：倒角八棱柱，逐段收放，形成非旋转对称的工业剖面
  for (let i = 0; i < spec.sections.length - 1; i++) {
    const a = spec.sections[i], b = spec.sections[i + 1];
    const x0 = X_OF(a.t, L), x1 = X_OF(b.t, L);
    const len = Math.abs(x1 - x0);
    const mid = (x0 + x1) / 2;
    const wA = a.w, wB = b.w, hA = a.h, hB = b.h;
    kit.prism(0.5, len, [mid, (a.y ?? 0), 0], 'hullMetal', Math.max(hA, hB), Math.max(wA, wB), wB / Math.max(1e-4, wA));
    // 甲板脊线
    kit.box(len * 0.98, 0.12 * (hA + hB) * 0.5, Math.min(wA, wB) * 0.34, [mid, ((a.y ?? 0) + (b.y ?? 0)) / 2 + Math.max(hA, hB) / 2 - 0.02, 0], 'armorPlate');
  }

  // ── 2. 分层装甲：错位、留缝、分段；不同截面各自独立贴合
  const bands = 14;
  for (let i = 0; i < bands; i++) {
    const t0 = i / bands, t1 = (i + 1) / bands;
    const s0 = at(t0), s1 = at(t1);
    const x0 = X_OF(t0, L), x1 = X_OF(t1, L);
    const len = Math.abs(x1 - x0) * 0.94;
    const mid = (x0 + x1) / 2;
    const w = (s0.w + s1.w) / 2, h = (s0.h + s1.h) / 2;
    const y = ((s0.y ?? 0) + (s1.y ?? 0)) / 2;
    const skin = 0.055;
    // 顶/底装甲板，每段错开 2 个板条
    for (let k = 0; k < 2; k++) {
      const off = (k - 0.5) * len * 0.46;
      kit.box(len * 0.44, skin, w * (k === 0 ? 0.92 : 0.7), [mid + off, y + h / 2 + skin / 2, 0], 'armorPlate');
      kit.box(len * 0.42, skin * 0.8, w * (k === 0 ? 0.62 : 0.86), [mid + off, y - h / 2 - skin / 2, 0], 'armorPlate');
    }
    // 左右舷装甲带（错位半格，制造缝隙）
    for (const side of [-1, 1]) {
      kit.box(len, h * 0.52, skin, [mid, y + h * 0.18, side * (w / 2 + skin / 2)], 'armorPlate');
      kit.box(len * 0.86, h * 0.3, skin, [mid, y - h * 0.24, side * (w / 2 + skin * 0.9)], 'hullMetal');
      // 武器基座肋条
      kit.box(len * 0.6, h * 0.06, skin * 1.6, [mid, y + h * 0.34, side * (w / 2 + skin * 1.3)], 'armorPlate');
    }
  }

  // ── 3. 外露骨架桁架：中段与艏艉过渡段的负空间
  const trussX = X_OF(0.42, L);
  kit.truss([trussX, at(0.42).y ?? 0, 0], L * 0.1, Math.min(at(0.42).w, 12) * 0.34);
  if (spec.hangar) {
    const hx = X_OF((spec.hangar.t + 0.01) / 2, L);
    kit.truss([hx, spec.hangar.y - spec.hangar.h * 0.5, 0], L * 0.16, spec.hangar.w * 0.3);
  }

  // ── 4. 舰桥塔：阶梯式上升，顶部开口带舷窗
  if (spec.tower) {
    const tw = spec.tower;
    const x = X_OF(tw.t, L);
    const base = at(tw.t);
    let y = (base.y ?? 0) + base.h / 2;
    for (let s = 0; s < tw.steps; s++) {
      const f = 1 - s / (tw.steps + 1);
      const hh = tw.h / tw.steps;
      kit.box(tw.w * f, hh, tw.w * f * 0.8, [x - s * tw.w * 0.06, tw.y + y + hh / 2 + s * hh, 0], 'armorPlate');
      kit.box(tw.w * f * 0.92, hh * 0.16, tw.w * f * 0.74, [x - s * tw.w * 0.06, tw.y + y + hh + s * hh - hh * 0.08, 0], 'cockpitGlass');
      if (s === tw.steps - 1) {
        kit.box(tw.w * 0.2, hh * 0.5, tw.w * 0.12, [x - s * tw.w * 0.06 + tw.w * 0.22, tw.y + y + hh * 1.2 + s * hh, tw.w * 0.3], 'trim');
      }
      kit.box(tw.w * f * 0.98, hh * 0.1, tw.w * f * 0.9, [x - s * tw.w * 0.06, tw.y + y + s * hh + hh * 0.02, 0], 'hullMetal');
    }
  }

  // ── 5. 侧舷外挂模块（负空间来源）：用桁架连到主舰体
  if (spec.outrigger) {
    const o = spec.outrigger;
    const x = X_OF(o.t, L);
    for (const side of [-1, 1]) {
      const z = side * (o.span / 2);
      kit.box(o.w, o.h, o.w * 0.5, [x, o.y, z], 'armorPlate');
      kit.box(o.w * 0.9, o.h * 0.18, o.w * 0.6, [x, o.y + o.h * 0.55, z], 'hullMetal');
      kit.cyl(o.w * 0.3, o.w * 0.3, o.w * 0.1, 10, [x + o.w / 2, o.y, z], 'engineGlow');
      kit.truss([x - o.w * 0.9, o.y, side * (o.span / 2 - o.w * 0.3)], o.w * 1.2, o.w * 0.18);
    }
  }

  // ── 6. 机库：巨大开口 + 内壁肋骨 + 停机坪
  if (spec.hangar) {
    const g = spec.hangar;
    const x0 = X_OF(g.t, L), x1 = X_OF(g.t + 0.34, L);
    const cx = (x0 + x1) / 2;
    const len = Math.abs(x1 - x0);
    kit.box(len, g.h * 0.56, g.w * 0.8, [cx, g.y, 0], 'hullMetal'); // 内腔体
    for (let i = 0; i < 8; i++) {
      const off = -len / 2 + (i + 0.5) * (len / 8);
      kit.box(len / 12, g.h * 0.5, g.w * 0.84, [cx + off, g.y, 0], 'armorPlate'); // 肋骨
      kit.box(len / 14, g.h * 0.06, g.w * 0.82, [cx + off, g.y - g.h * 0.26, 0], 'trim');
    }
    // 开口边缘的双层框
    for (const side of [-1, 1]) {
      kit.box(len * 1.04, g.h * 0.08, g.w * 0.06, [cx, g.y + g.h * 0.26, side * g.w * 0.42], 'armorPlate');
      kit.box(len * 1.04, g.h * 0.08, g.w * 0.06, [cx, g.y - g.h * 0.26, side * g.w * 0.42], 'armorPlate');
      kit.box(len * 0.5, g.h * 0.28, g.w * 0.9, [cx + len * 0.55, g.y, 0], 'hullMetal');
    }
    // 舰载机挂架
    for (let i = 0; i < 4; i++) {
      kit.box(len * 0.03, g.h * 0.12, g.w * 0.05, [cx - len * 0.18 + i * len * 0.1, g.y + g.h * 0.18, g.w * 0.2], 'armorPlate');
    }
  }

  // ── 7. 导弹舱：外挂于脊背或舷侧
  for (const p of spec.pods) {
    const s = at(p.t);
    kit.missilePod([X_OF(p.t, L), (s.y ?? 0) + p.y, 0], p.w, p.h, p.d, p.tubes);
    kit.truss([X_OF(p.t, L) - p.w * 0.4, (s.y ?? 0) + p.y - p.h * 0.6, 0], p.w * 0.9, p.h * 0.24);
  }

  // ── 8. 炮塔阵列
  for (const t of spec.turrets) {
    const s = at(t.t);
    kit.turret([X_OF(t.t, L), (s.y ?? 0) + s.h / 2 + 0.06, 0], t.scale);
  }

  // ── 9. 传感器桅杆
  for (const m of spec.masts) {
    const s = at(m.t);
    kit.mast([X_OF(m.t, L), (s.y ?? 0) + s.h / 2, 0], m.height, Math.max(1.4, s.w * 0.22));
  }

  // ── 10. 引擎集群（艉部，2-4 喷口成组）
  const stern = spec.sections[spec.sections.length - 1];
  const ex = X_OF(1, L);
  kit.engineCluster([ex + spec.engine.radius * 0.3, stern.y ?? 0, 0], spec.engine.radius, spec.engine.count, spec.engine.spread);
  // 引擎舱框体与散热鳍
  kit.box(spec.engine.radius * 1.8, spec.engine.radius * 3.4, spec.engine.radius * 3.6, [ex + spec.engine.radius * 1.3, stern.y ?? 0, 0], 'armorPlate');
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      kit.box(spec.engine.radius * 1.6, spec.engine.radius * 0.1, spec.engine.radius * 0.06, [ex + spec.engine.radius * 1.6, (stern.y ?? 0) + (i - 1) * spec.engine.radius * 0.7, side * spec.engine.radius * 1.8], 'hullMetal', [0, 0, 0.2]);
    }
  }

  // ── 11. 表面小件（greeble）：随机装甲补丁、管线、散热片、检修口
  const count = lod === 0 ? spec.greebles : Math.round(spec.greebles * 0.18);
  for (let i = 0; i < count; i++) {
    const t = 0.04 + rand() * 0.92;
    const s = at(t);
    const side = Math.floor(rand() * 4);
    const [lx, ly, lz] = surfacePoint(s, side, rand);
    const x = X_OF(t, L) + lx;
    const sc = (rand() * 0.7 + 0.3) * (s.w * 0.16);
    const kind = rand();
    if (kind < 0.55) {
      kit.box(sc * 1.6, sc * 0.28, sc * 0.9, [x, ly, lz], 'armorPlate', [0, (rand() - 0.5) * 0.3, 0]);
    } else if (kind < 0.8) {
      kit.cyl(sc * 0.12, sc * 0.12, sc * 2.2, 6, [x, ly, lz], 'hullMetal');
    } else if (kind < 0.92) {
      kit.vents([x, ly, lz], sc * 1.2, 4, sc * 0.16, sc * 0.9);
    } else {
      kit.box(sc * 0.5, sc * 0.5, sc * 0.5, [x, ly, lz], 'trim');
    }
  }

  // ── 12. 舷侧识别灯：极少量自发光，供 Bloom 抓点
  for (let i = 0; i < 3; i++) {
    const t = 0.2 + i * 0.22;
    const s = at(t);
    for (const side of [-1, 1]) {
      kit.box(s.w * 0.05, s.h * 0.03, s.w * 0.02, [X_OF(t, L), (s.y ?? 0) + s.h * 0.1, side * (s.w / 2 + 0.12)], 'trim');
    }
  }

  // ── 装配为 5 个 Mesh
  const merged = kit.merge();
  const group = new THREE.Group();
  group.name = spec.key;
  let tris = 0;
  const used: MatKey[] = [];
  for (const key of Object.keys(merged) as MatKey[]) {
    const geo = merged[key]!;
    tris += (geo.getIndex()?.count ?? 0) / 3;
    used.push(key);
    const mesh = new THREE.Mesh(geo, materials[key]);
    mesh.name = `${spec.key}_${key}`;
    mesh.castShadow = false;
    group.add(mesh);
  }
  return { group, tris: Math.round(tris), materials: used };
}

/** 释放整艘舰的全部 GPU 资源 */
export function disposeHull(hull: BuiltHull): void {
  hull.group.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      o.clear();
    }
  });
  hull.group.clear();
}
