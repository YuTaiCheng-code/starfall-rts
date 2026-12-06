import * as THREE from 'three';
import type { Stage } from '../showcase/stage';
import type { ShipView } from './fleet';

/**
 * 渲染预算控制器：分辨率缩放 / Bloom / LOD 锁 / 软渲染降级 / 自适应画质。
 * 只碰渲染参数，不掺模拟与 UI。
 */
export class Perf {
  scale = 1;
  bloom = true;
  lod = -1;
  auto = true;
  name = 'GPU';
  plain = false;
  private timer = 0;

  constructor(
    private readonly stage: Stage,
    private readonly width: number,
    private readonly height: number,
    private readonly views: Map<number, ShipView>,
    private readonly setLocked: (v: 0 | 1 | 2 | null) => void,
  ) {}

  /** 探测真实图形后端；软渲染直接进低配档 */
  detect(): boolean {
    const gl = this.stage.renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    if (!/swiftshader|llvmpipe|software/i.test(gpu)) return false;
    this.name = 'SOFT';
    this.unstuff();
    this.trimLights();
    this.apply(0.45, false, 2);
    return true;
  }

  apply(scale: number, bloom: boolean, lod: number): void {
    this.scale = scale;
    this.bloom = bloom;
    this.lod = lod;
    const r = this.stage.renderer;
    r.setSize(this.width * scale, this.height * scale, false);
    this.stage.composer.setSize(this.width * scale, this.height * scale);
    this.stage.bloom.enabled = bloom;
    // 软渲染 + 关 Bloom：绕过后期管线，省三个全屏 pass
    this.plain = !bloom && this.name === 'SOFT';
    const c = r.domElement;
    c.style.width = `${this.width}px`;
    c.style.height = `${this.height}px`;
    if (lod >= 0) {
      // 软渲染的远模档交给 updateLod 决定盒体还是网格，别锁死可见性
      const lock = this.name === 'SOFT' && lod === 2 ? null : (lod as 0 | 1 | 2);
      this.setLocked(lock);
      if (lock !== null) {
        for (const v of this.views.values()) {
          v.hi.visible = lod === 0;
          v.mid.visible = lod === 1;
          v.far.visible = lod === 2;
          v.proxy.visible = false;
        }
      }
    }
  }

  /** 掉帧先降分辨率，再关 Bloom，再砸 LOD；高于 58 逐级回收 */
  autoAdjust(fps: number, dt: number): void {
    this.timer += dt;
    if (!this.auto || this.timer < 1.2) return;
    this.timer = 0;
    if (fps > 0 && fps < 50) {
      if (this.scale > 0.4) this.apply(Math.max(0.4, this.scale - 0.05), this.bloom, this.lod);
      else if (this.bloom) this.apply(this.scale, false, this.lod);
      else if (this.lod !== 2) this.apply(this.scale, false, 2);
    } else if (fps > 58) {
      if (this.lod === 2 && this.scale < 0.85) this.apply(this.scale, this.bloom, 2);
      else if (!this.bloom) this.apply(Math.min(1, this.scale + 0.1), true, this.lod);
      else if (this.scale < 1) this.apply(Math.min(1, this.scale + 0.05), true, this.lod);
    }
  }

  /** 软渲染降材质：剥掉法线/粗糙/金属/环境贴图，只保留 baseColor */
  private unstuff(): void {
    const seen = new Set<THREE.Material>();
    this.stage.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (!mat) return;
      for (const m of Array.isArray(mat) ? mat : [mat]) {
        if (seen.has(m)) continue;
        seen.add(m);
        const std = m as THREE.MeshStandardMaterial;
        if (!std.isMeshStandardMaterial) continue;
        std.normalMap = null;
        std.roughnessMap = null;
        std.metalnessMap = null;
        std.aoMap = null;
        std.envMap = null;
        std.flatShading = false;
        std.roughness = 0.62;
        std.metalness = 0.45;
        std.needsUpdate = true;
      }
    });
  }

  /** 只保留主光 + 轮廓光 + 半球光 */
  private trimLights(): void {
    let dirs = 0;
    const drop: THREE.Object3D[] = [];
    this.stage.scene.traverse((o) => {
      if ((o as THREE.DirectionalLight).isDirectionalLight) {
        dirs++;
        if (dirs > 2) drop.push(o);
      }
    });
    for (const o of drop) o.removeFromParent();
  }
}
