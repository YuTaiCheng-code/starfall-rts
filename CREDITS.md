# CREDITS — 第三方资产授权记录

本项目（STARFALL RTS）第一阶段使用的 5 个外部舰船模型全部来自 **Sketchfab**，
授权均为 **CC Attribution（CC BY 4.0）**，允许商用与二次修改，需保留署名。
所有模型均经过离线管线处理（见下方「离线处理说明」），原始文件保留在
`assets/models/`，运行时文件在 `assets/models/runtime/`。

---

## 1. Frigate_AH350

| 项 | 值 |
| --- | --- |
| 原始名称 | Paris Class Heavy Frigate - Halo |
| 作者 | **ForkyForklift** |
| 授权 | CC Attribution (CC BY 4.0) |
| 来源 | https://sketchfab.com/3d-models/paris-class-heavy-frigate-halo-117097add6ff421d8607ae4ac519b66f |
| 原始面数 | 79,794 tris / 40,848 verts |
| 运行时面数 | 79,792 tris（LOD1 见下） |

署名文本（可直接用于游戏内 credits 界面）：

> "Paris Class Heavy Frigate - Halo" by ForkyForklift, licensed under CC BY 4.0.
> Source: https://sketchfab.com/3d-models/paris-class-heavy-frigate-halo-117097add6ff421d8607ae4ac519b66f

---

## 2. Destroyer_KV091

| 项 | 值 |
| --- | --- |
| 原始名称 | Homeworld - Taiidan Destroyer |
| 作者 | **jjm1** |
| 授权 | CC Attribution (CC BY 4.0) |
| 来源 | https://sketchfab.com/3d-models/homeworld-taiidan-destroyer-bbc7a250086b43f18c053dfb9f56b4b9 |
| 原始面数 | 892,641 tris / 918,262 verts |

> "Homeworld - Taiidan Destroyer" by jjm1, licensed under CC BY 4.0.
> Source: https://sketchfab.com/3d-models/homeworld-taiidan-destroyer-bbc7a250086b43f18c053dfb9f56b4b9

---

## 3. Cruiser_NX770

| 项 | 值 |
| --- | --- |
| 原始名称 | Space Battleship Aquamarine |
| 作者 | **Kai Xiang** |
| 授权 | CC Attribution (CC BY 4.0) |
| 来源 | https://sketchfab.com/3d-models/space-battleship-aquamarine-c508be042d9a4d358359623f6be34bc3 |
| 原始面数 | 113,136 tris / 66,446 verts |

> "Space Battleship Aquamarine" by Kai Xiang, licensed under CC BY 4.0.
> Source: https://sketchfab.com/3d-models/space-battleship-aquamarine-c508be042d9a4d358359623f6be34bc3

---

## 4. Battlecruiser_DR500

| 项 | 值 |
| --- | --- |
| 原始名称 | Homeworld - Vaygr Battlecruiser |
| 作者 | **jjm1** |
| 授权 | CC Attribution (CC BY 4.0) |
| 来源 | https://sketchfab.com/3d-models/homeworld-vaygr-battlecruiser-037dd04dfda54313a15fd9d33c0d5bbd |
| 原始面数 | 1,220,155 tris / 1,319,490 verts |

> "Homeworld - Vaygr Battlecruiser" by jjm1, licensed under CC BY 4.0.
> Source: https://sketchfab.com/3d-models/homeworld-vaygr-battlecruiser-037dd04dfda54313a15fd9d33c0d5bbd

---

## 5. Carrier_SC880

| 项 | 值 |
| --- | --- |
| 原始名称 | Carrier Spaceship |
| 作者 | **Pedram Ashoori** |
| 授权 | CC Attribution (CC BY 4.0) |
| 来源 | https://sketchfab.com/3d-models/carrier-spaceship-64828088cc714366b6298a47ddd371c9 |
| 原始面数 | 318,406 tris / 14,555 verts（大量复用件，实例化后唯一面数 53,292） |

> "Carrier Spaceship" by Pedram Ashoori, licensed under CC BY 4.0.
> Source: https://sketchfab.com/3d-models/carrier-spaceship-64828088cc714366b6298a47ddd371c9

---

## 离线处理说明（对 CC BY 的合规性）

CC BY 4.0 允许对作品进行**修改与再分发**，前提是保留署名、注明修改、并保留授权链接。
本项目的处理动作全部记录如下，属于「修改」范畴，已在游戏内 Credits 面板与本文档中注明：

1. **几何归一**：按舰种长度等比缩放（62 / 104 / 138 / 214 / 186 m），长轴对齐 +X（舰艏朝 +X），包围盒居中。
2. **材质重制**：剥离原模型全部贴图（baseColor / normal / metallicRoughness / occlusion / emissive），
   统一替换为项目自定义 PBR 材质 hullMetal / armorPlate / engineGlow / cockpitGlass / trim。
   注意：这属于**显著修改**，模型外观与原作已有差异，不得声称是原作原始外观。
3. **拓扑清理**：gltf-transform `dedup` / `weld` / `prune`，剔除 AO 阴影承接面、贴片等非舰体网格。
4. **LOD 生成**：`simplify` ratio 0.1 / error 0.02，生成 `<KEY>_LOD1.glb`。
5. **未使用压缩**：Sketchfab 原始模型与中间产物均保留，未使用 Draco / KHR_mesh_quantization
   （Three.js GLTFLoader 对量化扩展支持不完整，会导致包围盒塌陷，见 docs/asset-audit.md 第 4 节）。

## 未采用的候选（授权不符，已剔除）

| 模型 | 原因 |
| --- | --- |
| The Expanse Corvette | CC BY-**NC**-SA，禁止商用 |
| League Frigate | CC BY-**NC** |
| Sci-Fi Frigate (Flaka76) | CC BY-**NC** |
| assault-light-frigate | 作者未开放下载 |

> 说明：NC（NonCommercial）与商业游戏项目不兼容，即使技术上可下载也不采用。

## 引擎与库授权

- Three.js — MIT
- gltf-transform (CLI) — MIT
- esbuild — MIT
- puppeteer-core（仅用于离线截图验收）— Apache-2.0
