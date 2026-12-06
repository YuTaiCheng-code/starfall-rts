import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import sharp from 'sharp';
import fs from 'node:fs';

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const MAP = {
  Frigate_AH350: 'paris_class_heavy_frigate_-_halo',
  Destroyer_KV091: 'homeworld_-_taiidan_destroyer',
  Cruiser_NX770: 'space_battleship_aquamarine',
  Battlecruiser_DR500: 'homeworld_-_vaygr_battlecruiser',
  Carrier_SC880: 'carrier_spaceship',
};

/** 取"有代表性的颜色"：16×16 采样里挑饱和度×亮度最高的像素，避免平均值被白高光冲淡 */
async function pickColor(tex) {
  const raw = await sharp(tex.getImage()).resize(16, 16, { fit: 'fill' }).removeAlpha().raw().toBuffer();
  let best = null, score = -1;
  for (let i = 0; i < raw.length; i += 3) {
    const r = raw[i] / 255, g = raw[i + 1] / 255, b = raw[i + 2] / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const s = mx === 0 ? 0 : (mx - mn) / mx;
    const v = mx;
    const k = s * v + v * 0.25;
    if (k > score) { score = k; best = [r, g, b]; }
  }
  return best ?? [0.5, 0.55, 0.6];
}

for (const [key, src] of Object.entries(MAP)) {
  const srcDoc = await io.read(`../assets/models/${src}.glb`);
  const colors = new Map();
  for (const mat of srcDoc.getRoot().listMaterials()) {
    let tex = mat.getBaseColorTexture();
    if (!tex) {
      for (const ext of mat.listExtensions()) {
        const t = ext.getDiffuseTexture?.();
        if (t) { tex = t; break; }
      }
    }
    let c = tex ? await pickColor(tex) : mat.getBaseColorFactor().slice(0, 3);
    // 降低提亮系数，避免糊成白船
    c = c.map((v) => Math.min(1, Math.max(0.06, v * 1.05)));
    colors.set(mat.getName(), c);
  }
  for (const suffix of ['', '_LOD1', '_LOD2']) {
    const file = `../assets/models/runtime/${key}${suffix}.glb`;
    const doc = await io.read(file);
    for (const mat of doc.getRoot().listMaterials()) {
      const c = colors.get(mat.getName());
      if (!c) continue;
      const [r, g, b] = c;
      mat.setBaseColorFactor([r, g, b, 1]);
      mat.setMetallicFactor(0.32);
      mat.setRoughnessFactor(0.58);
    }
    await io.write(file + '.tmp.glb', doc);
    fs.renameSync(file + '.tmp.glb', file);
  }
  console.log('COLORED', key);
}
