import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup } from '@gltf-transform/functions';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const dir = process.argv[2];
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.glb') && !x.includes('Mothership'))) {
  const file = path.join(dir, f);
  const doc = await io.read(file);
  const root = doc.getRoot();
  for (const mat of root.listMaterials()) {
    let rgb = [0.55, 0.6, 0.66];
    const tex = mat.getBaseColorTexture();
    if (tex) {
      try {
        const img = await sharp(tex.getImage()).resize(1, 1).removeAlpha().raw().toBuffer();
        rgb = [img[0] / 255, img[1] / 255, img[2] / 255];
      } catch { /* 无法解码就用默认色 */ }
    } else {
      const c = mat.getBaseColorFactor();
      rgb = [c[0], c[1], c[2]];
    }
    // 提亮：原始贴图偏暗，按经验系数放大，保持色相
    const gain = 2.4;
    const lift = (v) => Math.min(1, Math.max(0.08, v * gain));
    mat.setBaseColorFactor([lift(rgb[0]), lift(rgb[1]), lift(rgb[2]), 1]);
    mat.setBaseColorTexture(null);
    mat.setNormalTexture(null);
    mat.setMetallicRoughnessTexture(null);
    mat.setOcclusionTexture(null);
    mat.setEmissiveTexture(null);
    mat.setMetallicFactor(0.32);
    mat.setRoughnessFactor(0.58);
  }
  for (const t of root.listTextures()) t.dispose();
  await doc.transform(dedup(), prune());
  const tmp = file + '.tmp.glb';
  await io.write(tmp, doc);
  fs.renameSync(tmp, file);
  console.log('BAKED', f, (fs.statSync(file).size / 1048576).toFixed(1) + 'MB');
}
