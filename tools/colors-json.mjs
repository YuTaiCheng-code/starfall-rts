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
async function pickColor(tex) {
  const raw = await sharp(tex.getImage()).resize(16, 16, { fit: 'fill' }).removeAlpha().raw().toBuffer();
  let best = [0.5, 0.55, 0.6], score = -1;
  for (let i = 0; i < raw.length; i += 3) {
    const r = raw[i] / 255, g = raw[i + 1] / 255, b = raw[i + 2] / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const s = mx === 0 ? 0 : (mx - mn) / mx;
    const k = s * mx + mx * 0.25;
    if (k > score) { score = k; best = [r, g, b]; }
  }
  return best;
}
const out = {};
for (const [key, src] of Object.entries(MAP)) {
  const doc = await io.read(`../assets/models/${src}.glb`);
  const rec = {};
  for (const mat of doc.getRoot().listMaterials()) {
    let tex = mat.getBaseColorTexture();
    if (!tex) for (const ext of mat.listExtensions()) { const t = ext.getDiffuseTexture?.(); if (t) { tex = t; break; } }
    const c = tex ? await pickColor(tex) : mat.getBaseColorFactor().slice(0, 3);
    rec[mat.getName() || `mat${Object.keys(rec).length}`] = c.map((v) => Math.round(Math.min(1, v) * 255));
  }
  out[key] = rec;
  console.log(key, Object.keys(rec).length);
}
fs.writeFileSync('hullcolors.json', JSON.stringify(out));
fs.writeFileSync('../client/src/data/hullcolors.ts', `// 由 tools/colors-json.mjs 从外部 GLB 贴图采样生成：材质名 → 代表色（0–255）\nexport const HULL_COLORS: Record<string, Record<string, [number, number, number]>> = ${JSON.stringify(out, null, 1)};\n`);
