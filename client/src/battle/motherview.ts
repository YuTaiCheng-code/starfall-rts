import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { World } from '../../../shared/src/sim/world';

/** 母舰视觉：外部 GLB + 公约全息投影 + 六边形静滞护盾 + 黄黑警戒条 */
export function createMother(scene: THREE.Scene, world: World, camera: THREE.PerspectiveCamera, onHover?: (on: boolean) => void) {
  const group = new THREE.Group();
  const st = world.stations[0] ?? { x: -880, z: -760 };
  group.position.set(st.x + 240, 0, st.z + 110);
  group.rotation.y = Math.PI / 2; // 船体长轴原本沿 Z，转到屏幕横向
  scene.add(group);

  const hull = new THREE.MeshStandardMaterial({ color: 0x39434f, metalness: 0.35, roughness: 0.62, emissive: 0x0b1218, emissiveIntensity: 0.8 });
  const stripeTex = stripes();
  const stripeMat = new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.55, metalness: 0.25 });
  let shield: THREE.Mesh | null = null;
  let billboard: THREE.Sprite | null = null;
  let ready = false;

  new GLTFLoader().load('./assets/models/runtime/Carrier_SC880.glb', (doc) => {
    const root = doc.scene;
    const box = new THREE.Box3().setFromObject(root);
    const size = new THREE.Vector3(); box.getSize(size);
    const target = 780; // 战巡 214m × 3.5
    const k = target / Math.max(size.x, size.z);
    root.scale.setScalar(k);
    root.updateMatrixWorld(true);
    const b2 = new THREE.Box3().setFromObject(root);
    const s2 = new THREE.Vector3(); b2.getSize(s2);
    root.scale.multiplyScalar(target / Math.max(s2.x, s2.z, 1e-6));
    root.updateMatrixWorld(true);
    const b3 = new THREE.Box3().setFromObject(root);
    const c2 = new THREE.Vector3(); b3.getCenter(c2);
    root.position.set(-c2.x, -c2.y + 30, -c2.z);
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        // 母舰走 GLB 自带材质/贴图；只有无贴图的零件才套 hull 兜底
        // 母舰保留 GLB 材质色（已按贴图均值烘焙），缺失才用 hull 兜底
        const src = Array.isArray(m.material) ? m.material[0] : m.material;
        if (!src) m.material = hull;
        m.castShadow = false;
        m.receiveShadow = false;
      }
    });
    group.add(root);
    ready = true;
  }, undefined, () => { /* 缺模型时保留护盾与投影，不阻塞战场 */ });

  // 黄黑警戒条：两片贴舷长带
  for (const s of [-1, 1]) {
    const g = new THREE.BoxGeometry(760, 10, 44);
    const band = new THREE.Mesh(g, stripeMat);
    band.position.set(0, 118, s * 310);
    band.rotation.y = 0;
    group.add(band);
  }

  // 六边形护盾：球面 + 菲涅尔呼吸 + 六边形网格叠加
  const shieldGeo = new THREE.IcosahedronGeometry(470, 4);
  const shieldMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(0x35d0c0) } },
    vertexShader: 'varying vec3 vN; varying vec3 vP; void main(){ vN=normalize(normalMatrix*normal); vec4 p=modelViewMatrix*vec4(position,1.0); vP=p.xyz; gl_Position=projectionMatrix*p; }',
    fragmentShader: `uniform float uTime; uniform vec3 uColor; varying vec3 vN; varying vec3 vP;
      float hex(vec2 p){ p*=vec2(1.0,1.732); vec2 h=floor(p); vec2 f=fract(p); float d=min(length(f),length(f-vec2(1.0))); return smoothstep(0.485,0.5,d); }
      void main(){ float fres=pow(1.0-abs(dot(normalize(vN),normalize(-vP))),2.2);
        float scan=fract(uTime*0.12+vP.y*0.002);
        float h=hex(vP.xy*0.012+vP.z*0.004);
        float a=(0.16+fres*0.55)*(0.55+0.45*sin(uTime*0.9+vP.y*0.02));
        a+= h*0.12*(0.4+0.6*scan);
        gl_FragColor=vec4(uColor, a*0.42); }`,
  });
  shield = new THREE.Mesh(shieldGeo, shieldMat);
  shield.position.y = 6;
  group.add(shield);

  // 全息公约标识：切角盾牌 + 禁止开火
  billboard = new THREE.Sprite(new THREE.SpriteMaterial({ map: conventionTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  billboard.scale.set(660, 330, 1);
  billboard.position.set(0, 780, 0);
  group.add(billboard);

  const ray = new THREE.Raycaster();
  const ptr = new THREE.Vector2();
  const canvas = document.querySelector('canvas');
  canvas?.addEventListener('pointermove', (e) => {
    if (!onHover) return;
    ptr.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
    ray.setFromCamera(ptr, camera);
    const hit = ray.intersectObject(shield ?? group, false).length > 0;
    onHover(hit);
  });

  return {
    group,
    get loaded() { return ready; },
    focus(cam: { target: THREE.Vector3; dist: number; pitch: number }): void {
      cam.target.set(group.position.x, 0, group.position.z);
      cam.dist = 2750;
      cam.pitch = 0.30;
    },
    update(dt: number, t: number): void {
      if (billboard) { billboard.material.opacity = 0.82 + Math.sin(t * 2.1) * 0.12; billboard.rotation.z = 0; }
      if (shield) shieldMat.uniforms.uTime!.value = t;
      if (shield) shield.rotation.y += dt * 0.04;
    },
    dispose(): void {
      shieldGeo.dispose(); shieldMat.dispose(); stripeTex.dispose(); stripeMat.dispose();
      billboard?.material.map?.dispose(); billboard?.material.dispose();
      group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.geometry !== shieldGeo) m.geometry.dispose(); });
      scene.remove(group);
    },
  };
}

/** 黄黑斜条纹贴图：程序生成的"警戒线"，不是模型，不违反外部素材约束 */
function stripes(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 64;
  const x = c.getContext('2d')!;
  x.fillStyle = '#0b0d10'; x.fillRect(0, 0, 512, 64);
  x.fillStyle = '#ffb000';
  for (let i = -64; i < 576; i += 56) {
    x.beginPath();
    x.moveTo(i, 64); x.lineTo(i + 28, 0); x.lineTo(i + 56, 0); x.lineTo(i + 28, 64);
    x.closePath(); x.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(5, 1);
  return t;
}

/** 公约徽记：切角盾牌 + 禁止开火 + 琥珀文字，透明底 */
function conventionTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 512;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 1024, 512);
  g.strokeStyle = '#ffb000'; g.lineWidth = 6;
  g.beginPath();
  g.moveTo(140, 60); g.lineTo(884, 60); g.lineTo(884, 300); g.lineTo(512, 460); g.lineTo(140, 300); g.closePath();
  g.stroke();
  g.lineWidth = 2; g.strokeStyle = 'rgba(255,176,0,.35)';
  g.beginPath();
  g.moveTo(160, 80); g.lineTo(864, 80); g.lineTo(864, 288); g.lineTo(512, 436); g.lineTo(160, 288); g.closePath();
  g.stroke();
  // 禁止开火：圆圈 + 斜杠 + 炮口
  g.save(); g.translate(512, 210);
  g.strokeStyle = '#ff4d3d'; g.lineWidth = 10;
  g.beginPath(); g.arc(0, 0, 78, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.moveTo(-58, 58); g.lineTo(58, -58); g.stroke();
  g.fillStyle = '#ff4d3d';
  g.fillRect(-22, -7, 50, 14);
  g.restore();
  g.fillStyle = '#ffb000';
  g.font = '700 58px "DejaVu Sans Mono", monospace';
  g.textAlign = 'center';
  g.fillText('CONVENTION ZONE', 512, 352);
  g.fillStyle = '#ffd27a';
  g.font = '700 46px "Noto Sans SC", "DejaVu Sans Mono", monospace';
  g.fillText('绝对免战区', 512, 414);
  g.fillStyle = 'rgba(255,176,0,.55)';
  g.font = '22px "DejaVu Sans Mono", monospace';
  g.fillText('SECTOR 7 · ARTICLE 4', 512, 458);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
