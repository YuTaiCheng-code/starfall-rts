import * as THREE from 'three';
import { createStage, type Stage } from '../showcase/stage';

export interface BattleScene {
  stage: Stage;
  rig: CameraRig;
  grid: THREE.Group;
  dispose(): void;
}

/** RTS 摄像机：始终看向一个地面点，只是改变高度与俯角 */
export class CameraRig {
  target = new THREE.Vector3(0, 0, 0);
  dist = 1150;
  pitch = 0.86; // 约 49°，既看得到甲板又保留纵深

  apply(cam: THREE.PerspectiveCamera): void {
    const h = Math.sin(this.pitch) * this.dist;
    const d = Math.cos(this.pitch) * this.dist;
    cam.position.set(this.target.x, this.target.y + h, this.target.z + d);
    cam.lookAt(this.target.x, this.target.y, this.target.z);
  }

  panWorld(dx: number, dz: number): void {
    this.target.x += dx;
    this.target.z += dz;
  }

  zoom(factor: number): void {
    this.dist = Math.min(2600, Math.max(320, this.dist * factor));
  }
}

function makeGrid(): THREE.Group {
  const g = new THREE.Group();
  const SIZE = 7200, STEP = 300;
  const pts: number[] = [];
  for (let x = -SIZE; x <= SIZE; x += STEP) pts.push(x, 0, -SIZE, x, 0, SIZE);
  for (let z = -SIZE; z <= SIZE; z += STEP) pts.push(-SIZE, 0, z, SIZE, 0, z);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const mat = new THREE.LineBasicMaterial({ color: 0x1d2c38, transparent: true, opacity: 0.55 });
  g.add(new THREE.LineSegments(geo, mat));

  // 战场边界：琥珀细环，给出"作战区域"的空间感
  const ringGeo = new THREE.RingGeometry(2380, 2400, 128);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffb000, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = -0.4;
  g.add(ring);

  const innerGeo = new THREE.RingGeometry(1190, 1196, 96);
  const inner = new THREE.Mesh(innerGeo, new THREE.MeshBasicMaterial({
    color: 0x35d0c0, transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false,
  }));
  inner.rotation.x = -Math.PI / 2;
  inner.position.y = -0.4;
  g.add(inner);
  return g;
}

export function createBattleScene(width: number, height: number): BattleScene {
  const stage = createStage(width, height);
  stage.camera.fov = 40;
  stage.camera.near = 5;
  stage.camera.far = 9000;
  stage.camera.updateProjectionMatrix();
  stage.scene.fog = new THREE.Fog(0x070a0f, 2600, 7200);

  // 战场视角更远，展示台那套近距离灯光会整体过曝，这里统一降压
  stage.scene.traverse((o) => {
    if (o instanceof THREE.DirectionalLight) o.intensity *= 0.52;
    if (o instanceof THREE.HemisphereLight) o.intensity *= 0.5;
  });
  stage.bloom.strength = 0.38;
  stage.renderer.info.autoReset = false;

  const grid = makeGrid();
  stage.scene.add(grid);

  const rig = new CameraRig();
  rig.apply(stage.camera);

  return {
    stage, rig, grid,
    dispose(): void {
      grid.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) {
          o.geometry.dispose();
          (o.material as THREE.Material).dispose();
        }
      });
      stage.dispose();
    },
  };
}
