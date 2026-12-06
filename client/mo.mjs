import * as THREE from 'three';
import { MeshoptSimplifier } from 'meshoptimizer';
await MeshoptSimplifier.ready;
const g = new THREE.SphereGeometry(1, 96, 96);
const idx = new Uint32Array(g.index.array);
const pos = g.getAttribute('position');
console.log('idx', idx.length, 'verts', pos.count, 'stride', pos.itemSize, 'interleaved', !!pos.isInterleavedBufferAttribute);
try {
  const [out] = MeshoptSimplifier.simplify(idx, new Float32Array(pos.array), 3, Math.floor(idx.length*0.05/3)*3, 0.05);
  console.log('ok', out.length);
} catch (e) { console.log('ERR', e.message); }
