import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import fs from 'node:fs';

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const colors = JSON.parse(fs.readFileSync('hullcolors.json', 'utf8'));
const KEYS = Object.keys(colors);
for (const key of KEYS) {
  for (const suffix of ['', '_LOD1', '_LOD2']) {
    const file = `../assets/models/runtime/${key}${suffix}.glb`;
    const doc = await io.read(file);
    for (const mat of doc.getRoot().listMaterials()) {
      const c = colors[key][mat.getName()] ?? [150, 150, 150];
      mat.setBaseColorFactor([c[0] / 255, c[1] / 255, c[2] / 255, 1]);
      mat.setBaseColorTexture(null);
      mat.setNormalTexture(null);
      mat.setMetallicRoughnessTexture(null);
      mat.setOcclusionTexture(null);
      mat.setEmissiveTexture(null);
      mat.setMetallicFactor(0.3);
      mat.setRoughnessFactor(0.58);
    }
    for (const t of doc.getRoot().listTextures()) t.dispose();
    await io.write(file + '.out.glb', doc);
    fs.renameSync(file + '.out.glb', file);
    console.log('FINAL', file.split('/').pop(), (fs.statSync(file).size / 1048576).toFixed(1) + 'MB');
  }
}
