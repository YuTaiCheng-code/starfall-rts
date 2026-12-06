import * as THREE from 'three';
import type { DroneFleet, Drone } from '../../../shared/src/sim/drones';
import type { DroneKind } from '../../../shared/src/balance';

const CAP = 96;

const COLORS: Record<DroneKind, number> = {
  interceptor: 0xdfe8f2,
  bomber: 0xffb000,
  logi: 0x35d0c0,
};
/** 敌方机群用"危险色"区分：红系，但保留琥珀的军工味 */
const HOSTILE: Record<DroneKind, number> = {
  interceptor: 0xff9d92,
  bomber: 0xff4d3d,
  logi: 0xd06a5c,
};

/**
 * 舰载机渲染：每类无人机一个 InstancedMesh（最多 96 架），
 * 一个 draw call 画完一个中队，update 里不创建任何对象。
 */
export class DroneLayer {
  private readonly meshes: Record<DroneKind, THREE.InstancedMesh>[];
  private readonly mat = new THREE.Matrix4();
  private readonly quat = new THREE.Quaternion();
  private readonly pos = new THREE.Vector3();
  private readonly scale = new THREE.Vector3(1, 1, 1);
  private readonly axisY = new THREE.Vector3(0, 1, 0);
  private readonly geo: THREE.ConeGeometry;

  constructor(scene: THREE.Scene) {
    // 4 棱锥：机头朝 +X，机身 18m 长，像一枚带尾焰的小飞镖
    this.geo = new THREE.ConeGeometry(7, 30, 4);
    this.geo.rotateZ(-Math.PI / 2);
    const counts: DroneKind[] = ['interceptor', 'bomber', 'logi'];
    this.meshes = [0, 1].map((team) => {
      const set = {} as Record<DroneKind, THREE.InstancedMesh>;
      for (const k of counts) {
        const c = team === 0 ? COLORS[k] : HOSTILE[k];
        const mat = new THREE.MeshStandardMaterial({
          color: c, metalness: 0.35, roughness: 0.45,
          emissive: new THREE.Color(c), emissiveIntensity: k === 'bomber' ? 1.4 : 0.65,
        });
        const mesh = new THREE.InstancedMesh(this.geo, mat, CAP);
        mesh.frustumCulled = false;
        mesh.count = 0;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        scene.add(mesh);
        set[k] = mesh;
      }
      return set;
    });
  }

  update(fleet: DroneFleet): void {
    const counts: Record<DroneKind, number> = { interceptor: 0, bomber: 0, logi: 0 };
    for (const d of fleet.drones) {
      if (!d.alive) continue;
      const mesh = this.meshes[d.team === 0 ? 0 : 1]![d.kind];
      const idx = counts[d.kind];
      if (idx >= CAP) continue;
      this.pos.set(d.x, 0, d.z);
      this.quat.setFromAxisAngle(this.axisY, -d.heading);
      this.mat.compose(this.pos, this.quat, this.scale);
      mesh.setMatrixAt(idx, this.mat);
      counts[d.kind] = idx + 1;
    }
    for (const set of this.meshes) {
      for (const k of Object.keys(counts) as DroneKind[]) {
        const mesh = set[k];
        const n = counts[k];
        mesh.count = n;
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
  }

  dispose(): void {
    for (const set of this.meshes) {
      for (const k of Object.keys(set) as DroneKind[]) {
        set[k].removeFromParent();
        (set[k].material as THREE.Material).dispose();
      }
    }
    this.geo.dispose();
  }
}

export function droneCount(fleet: DroneFleet): { alive: number; total: number } {
  let alive = 0;
  for (const d of fleet.drones as Drone[]) if (d.alive) alive++;
  return { alive, total: fleet.drones.length };
}
