import { NodeIO } from '@gltf-transform/core';
import fs from 'node:fs';
const io = new NodeIO();
const dir = '../assets/models/runtime';
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.glb')).sort()) {
  const doc = await io.read(`${dir}/${f}`);
  let tris = 0;
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) {
    const idx = p.getIndices();
    tris += (idx ? idx.getCount() : p.getAttribute('POSITION').getCount()) / 3;
  }
  console.log(f.padEnd(34), (tris/1000).toFixed(1) + 'k');
}
