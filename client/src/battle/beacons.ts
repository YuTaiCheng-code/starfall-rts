import * as THREE from 'three';
import { BEACON_SITES } from '../../../shared/src/sim/warzone';
import type { World } from '../../../shared/src/sim/world';

/** 三个跃迁信标：地面圆环 + 光柱，颜色随归属变化（中立灰 / 蓝方青 / 红方红） */
export function createBeacons(scene: THREE.Scene, world: World) {
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.MeshBasicMaterial[] = [];
  const rings: THREE.Mesh[] = [];
  const colors = [0x35d0c0, 0xff5a4a, 0x7f8c99];
  for (let i = 0; i < BEACON_SITES.length; i++) {
    const [x, z] = BEACON_SITES[i]!;
    const g = new THREE.TorusGeometry(120, 9, 6, 48);
    const m = new THREE.MeshBasicMaterial({ color: 0x7f8c99, transparent: true, opacity: 0.55 });
    const ring = new THREE.Mesh(g, m);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 4, z);
    scene.add(ring);
    geos.push(g); mats.push(m); rings.push(ring);
  }
  return {
    update(): void {
      for (let i = 0; i < rings.length; i++) {
        const b = world.beacons[i];
        const owner = b ? b.owner : -1;
        mats[i]!.color.setHex(colors[owner === 0 ? 0 : owner === 1 ? 1 : 2]!);
        mats[i]!.opacity = 0.4 + (b ? b.progress / 16 : 0) * 0.5;
      }
    },
  };
}
