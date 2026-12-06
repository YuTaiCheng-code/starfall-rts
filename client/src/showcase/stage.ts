import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

export interface Stage {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  ortho: THREE.OrthographicCamera;
  composer: EffectComposer;
  bloom: UnrealBloomPass;
  stars: THREE.Points;
  render(): void;
  resize(w: number, h: number): void;
  dispose(): void;
}

function makeStars(): { points: THREE.Points; geo: THREE.BufferGeometry } {
  const n = 1600;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const c1 = new THREE.Color(0x9fb4c4);
  const c2 = new THREE.Color(0x35d0c0);
  for (let i = 0; i < n; i++) {
    const r = 900 + Math.random() * 700;
    const th = Math.random() * Math.PI * 2;
    const ph = Math.acos(Math.random() * 2 - 1);
    pos[i * 3] = r * Math.sin(ph) * Math.cos(th);
    pos[i * 3 + 1] = r * Math.cos(ph) * 0.6;
    pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
    const mix = Math.random() < 0.12 ? c2 : c1;
    const dim = 0.25 + Math.random() * 0.75;
    col[i * 3] = mix.r * dim;
    col[i * 3 + 1] = mix.g * dim;
    col[i * 3 + 2] = mix.b * dim;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({ size: 3.2, sizeAttenuation: true, vertexColors: true, transparent: true, opacity: 0.75, depthWrite: false });
  const points = new THREE.Points(geo, mat);
  return { points, geo };
}

/** 先探一次真实图形后端：软渲染（SwiftShader/llvmpipe）必须关 MSAA，否则帧率腰斩 */
function probeSoftware(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') ?? c.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /swiftshader|llvmpipe|software/i.test(name);
  } catch {
    return true;
  }
}

export function createStage(width: number, height: number): Stage {
  const soft = probeSoftware();
  const renderer = new THREE.WebGLRenderer({ antialias: !soft, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.id = 'viewport';
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x070a0f);
  scene.fog = new THREE.Fog(0x070a0f, 700, 2600);

  const camera = new THREE.PerspectiveCamera(32, width / height, 1, 6000);
  camera.position.set(0, 60, 420);

  const ortho = new THREE.OrthographicCamera(-100, 100, 60, -60, 0.1, 4000);

  // 主方向光：冷白，从左上压出装甲层的高光边
  const key = new THREE.DirectionalLight(0xe6eefc, 8.2);
  key.position.set(-320, 420, 300);
  scene.add(key);
  // 冷色轮廓光：从右后打穿，勾出桁架与喷口
  const rim = new THREE.DirectionalLight(0x2fbfb2, 1.5);
  rim.position.set(380, 90, -420);
  scene.add(rim);
  // 舰底琥珀反弹光：让腹面装甲不死黑
  const bounce = new THREE.DirectionalLight(0xffb000, 0.65);
  bounce.position.set(60, -300, 120);
  scene.add(bounce);
  const hemi = new THREE.HemisphereLight(0x22303d, 0x06090e, 1.9);
  // 相机侧补光：让舰艏正面不至于死黑
  const fill = new THREE.DirectionalLight(0x9fb0c4, 1.7);
  fill.position.set(120, 60, 420);
  scene.add(fill);
  scene.add(hemi);

  const { points: stars, geo: starGeo } = makeStars();
  scene.add(stars);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(width, height), 0.52, 0.6, 0.9);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  let lastW = width, lastH = height;

  return {
    renderer, scene, camera, ortho, composer, bloom, stars,
    render() { composer.render(); },
    resize(w, h) {
      lastW = w; lastH = h;
      renderer.setSize(w, h);
      composer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    },
    dispose() {
      starGeo.dispose();
      (stars.material as THREE.Material).dispose();
      bloom.dispose();
      composer.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      if (renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
      void lastW; void lastH;
    },
  };
}
