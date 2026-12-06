import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, weld } from '@gltf-transform/functions';
import fs from 'node:fs';
import path from 'node:path';

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const dir = process.argv[2];
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.glb'));
for (const f of files) {
  const src = path.join(dir, f);
  const doc = await io.read(src);
  const root = doc.getRoot();
  for (const mat of root.listMaterials()) {
    mat.setBaseColorTexture(null);
    mat.setNormalTexture(null);
    mat.setMetallicRoughnessTexture(null);
    mat.setOcclusionTexture(null);
    mat.setEmissiveTexture(null);
    mat.setBaseColorFactor([0.8, 0.8, 0.8, 1]);
    mat.setMetallicFactor(1);
    mat.setRoughnessFactor(0.5);
    mat.setEmissiveFactor([0, 0, 0]);
  }
  for (const tex of root.listTextures()) tex.dispose();

  await doc.transform(dedup(), weld(), prune());
  const tmp = src + '.tmp.glb';
  await io.write(tmp, doc);
  fs.renameSync(tmp, src);
  const a = fs.statSync(src).size;
  console.log(f.padEnd(32), (a / 1e6).toFixed(1) + ' MB');
}
console.log('STRIP_DONE');
