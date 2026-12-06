import * as THREE from 'three';
import type { MatKey } from '../ships/kit';

export interface MatLib {
  mats: Record<MatKey, THREE.Material>;
  env: THREE.Texture;
  dispose(): void;
}

/** 程序化摄影棚环境：三块柔光板 → PMREM，让金属有真实的菲涅尔高光而不是死黑 */
function buildStudioEnv(renderer: THREE.WebGLRenderer): THREE.Texture {
  const envScene = new THREE.Scene();
  const panel = (color: number, intensity: number, w: number, h: number, pos: [number, number, number], rot: [number, number, number]) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity) }),
    );
    m.position.set(pos[0], pos[1], pos[2]);
    m.rotation.set(rot[0], rot[1], rot[2]);
    envScene.add(m);
  };
  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(120, 24, 12),
    new THREE.MeshBasicMaterial({ color: 0x18202a, side: THREE.BackSide }),
  );
  envScene.add(shell);
  // 冷白主光板（左上）
  panel(0xdfeaff, 2.0, 90, 40, [-40, 55, 40], [0.5, -0.6, 0.2]);
  // 青色轮廓板（右后）
  panel(0x35d0c0, 1.1, 70, 26, [55, 20, -45], [0.2, 0.9, 0]);
  // 琥珀地脚反光（下方）
  panel(0xffb000, 0.6, 80, 18, [0, -45, 10], [-0.8, 0, 0]);

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const tex = pmrem.fromScene(envScene, 0.02).texture;
  pmrem.dispose();
  envScene.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
  return tex;
}

export function createMaterials(renderer: THREE.WebGLRenderer): MatLib {
  const env = buildStudioEnv(renderer);

  const hullMetal = new THREE.MeshStandardMaterial({
    name: 'hullMetal', color: 0xb4bec9, metalness: 0.55, roughness: 0.42,
    envMap: env, envMapIntensity: 1.55,
  });
  const armorPlate = new THREE.MeshStandardMaterial({
    name: 'armorPlate', color: 0x5d6976, metalness: 0.4, roughness: 0.6,
    envMap: env, envMapIntensity: 1.25,
  });
  const engineGlow = new THREE.MeshStandardMaterial({
    name: 'engineGlow', color: 0x1a0d02, metalness: 0.2, roughness: 0.5,
    emissive: new THREE.Color(0xffb000), emissiveIntensity: 6.2,
  });
  const cockpitGlass = new THREE.MeshPhysicalMaterial({
    name: 'cockpitGlass', color: 0x08171b, metalness: 0.1, roughness: 0.07,
    clearcoat: 1, clearcoatRoughness: 0.04,
    envMap: env, envMapIntensity: 1.7,
  });
  const trim = new THREE.MeshStandardMaterial({
    name: 'trim', color: 0x03211f, metalness: 0.3, roughness: 0.4,
    emissive: new THREE.Color(0x35d0c0), emissiveIntensity: 2.4,
  });

  const mats: Record<MatKey, THREE.Material> = { hullMetal, armorPlate, engineGlow, cockpitGlass, trim };

  return {
    mats,
    env,
    dispose() {
      for (const k of Object.keys(mats) as MatKey[]) mats[k].dispose();
      env.dispose();
    },
  };
}

/** 剪影/三视图用的"审阅材质"：不参与 PBR，只表达轮廓 */
export function silhouetteMaterial(): THREE.Material {
  return new THREE.MeshBasicMaterial({ color: 0x000000 });
}

export function reviewMaterial(alpha = 1): THREE.Material {
  return new THREE.MeshStandardMaterial({
    color: 0xc2cad3, metalness: 0.12, roughness: 0.92,
    emissive: new THREE.Color(0x121a22), emissiveIntensity: 0.8,
    transparent: alpha < 1, opacity: alpha,
  });
}
