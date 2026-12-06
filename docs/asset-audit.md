# 舰种分类报告 / Asset Audit — Phase 1

> 目的：为 RTS 五型舰（护卫 / 驱逐 / 巡洋 / 战巡 / 航母）取得**真实外部资产**，
> 完成 PBR 重制、LOD 生成，并用「纯黑剪影 + 三视图」两种技术审图方式验收轮廓。
> 截图：`shots/01_lineup.png`（PBR 评审板）、`shots/02_silhouette.png`（1:1 剪影）、
> `shots/03_threeview.png`（艏/舷/俯正交三视图）。

---

## 1. 筛选标准（可复现）

来源：Sketchfab 搜索 `hard surface spaceship` / `sci-fi frigate` / `battlecruiser` / `carrier spaceship`。

硬条件：

1. **授权**：Free & Downloadable，且必须是 **CC0 或 CC BY**（排除一切 CC BY-NC / ND）。
2. **格式**：可下载 glTF / GLB（Sketchfab 的 Download 面板中必须存在 GLB 行）。
3. **硬表面**：金属壳体、装甲板、机械细节（greeble），排除有机/生物质感。

**反「化学火箭」四条否决线**（逐条判定，任一命中即换模型）：

| # | 否决特征 | 判定方法 |
| --- | --- | --- |
| A | 包围盒长轴近似**旋转对称** | 中段截面 宽/高 ≈ 1.0 且无外挂突起 |
| B | 「圆柱 + 圆锥 + 尾焰」构图 | 侧视轮廓为单调锥形流线 |
| C | 「单一长条 + 对称机翼」 | 除主翼外无任何分层/桁架/外挂 |
| D | 无负空间、无外露骨架、无引擎集群 | 剪影内部实心无孔洞，尾部单喷口 |

---

## 2. 五型舰分类结果

| 运行时文件 | 原始模型（作者 / CC BY 4.0） | 尺寸 L×W×H (m) | 面数 hi → LOD1 | 分类判据（来自三视图） |
| --- | --- | --- | --- | --- |
| `Frigate_AH350.glb` | Paris Class Heavy Frigate - Halo · **ForkyForklift** | 63 × 25 × 16 | 79.8k → 53.1k | 体型最紧凑（L/W 2.5:1）；艏部双主炮 + 背部传感桅杆；艏视可见两侧**外伸桁架臂**与中空负空间 |
| `Destroyer_KV091.glb` | Homeworld - Taiidan Destroyer · **jjm1** | 104 × 39 × 48 | 892.6k → 108.1k | 舰体修长（2.7:1）但纵深大；侧视可见中段**导弹舱/鱼雷发射管**阵列与尾部大功率段；艏视呈四向辐射挂架 |
| `Cruiser_NX770.glb` | Space Battleship Aquamarine · **Kai Xiang** | 138 × 45 × 24 | 113.1k → 67.8k | 扁平宽体（高/宽 0.53），两侧连续的**侧舷武器基座列**，甲板分层错位，艏部中轴巨型炮轨 |
| `Battlecruiser_DR500.glb` | Homeworld - Vaygr Battlecruiser · **jjm1** | 214 × 38 × 57 | 1219.8k → 122.0k | 体量最大（L/W 5.6:1），**厚重分层装甲**（侧视可见明显错位缝隙与内部结构），中轴巨型主炮 + 顶部塔台 |
| `Carrier_SC880.glb` | Carrier Spaceship · **Pedram Ashoori** | 186 × 92 × 50 | 53.3k → 12.6k | 宽体（L/W 2.0:1，最宽者），俯视可见成排**飞行甲板/机库舱块**，尾部环形喷口集群 + 前部登舰桁架 |

> 面数为合并去重后的唯一三角面；原始 Sketchfab faceCount 见 CREDITS.md（Carrier 原始 318k 面因大量复用件，实例化后唯一面数 53k）。

### 反化学火箭检查结论

| 舰 | A 旋转对称 | B 圆柱锥形 | C 单条+机翼 | D 无负空间/引擎集群 | 结论 |
| --- | --- | --- | --- | --- | --- |
| Frigate | 否（宽高比 1.56，两侧挂架破坏对称） | 否 | 否 | 否（桁架臂形成负空间，尾部双侧喷口） | **通过** |
| Destroyer | 否（艏向四向辐射结构） | 否 | 否 | 否（中段凹槽 + 尾段粗大动力舱） | **通过** |
| Cruiser | 否（高/宽 0.53 扁平多面体） | 否 | 否 | 否（侧舷武器列 + 甲板负空间） | **通过** |
| Battlecruiser | 否 | 否 | 否 | 否（分层装甲缝隙、塔台、外挂模块） | **通过** |
| Carrier | 否（宽体舱段堆叠） | 否（尾部环形喷口，但整体非锥形） | 否 | 否（甲板舱块阵列形成大量负空间） | **通过，附保留意见** |

**保留意见（Carrier_SC880）**：其尾部为单一大型环形喷口，是本批模型中「推进器集群」特征最弱的一艘；
在游戏内建议以**舰载机群 + 机库开口**作为辨识主体，若后续找到更标准的平直飞行甲板模型（带 3-4 个独立推进簇）应替换。
其余四型均满足「外露结构 / 分层装甲 / 外挂模块 / 负空间 / 多喷口」五项硬指标。

---

## 3. 材质重制方案

| 材质 | 参数 | 用途 |
| --- | --- | --- |
| `hullMetal` | base #B4BEC9，metal 0.55，rough 0.42，PMREM 摄影棚环境 | 主壳体、外露结构 |
| `armorPlate` | base #5D6976，metal 0.40，rough 0.60 | 装甲带、炮座、甲板 |
| `engineGlow` | emissive #FFB000，强度 6.2 | 引擎喷口（配合 Bloom） |
| `cockpitGlass` | 物理材质，clearcoat 1，rough 0.07 | 舰桥/舷窗 |
| `trim` | 低反光，偏暗 | 天线、标识、细节件 |

- 原模型的全部贴图被剥离（离线 exp），运行时**零贴图、零外部依赖**，材质由角色规则统一分配。
- 渲染：ACES Filmic + UnrealBloom(0.52 / radius 0.6 / threshold 0.9) + OutputPass，主方向光 + 冷色轮廓光 + 琥珀地脚光 + 半球环境光。
- 每舰按角色合并为 **≤5 个 draw call**，并有 `THREE.LOD`（hi / LOD1，切换距离 1.4×舰长）。

---

## 4. 三个真实踩坑（管线记录）

1. **KHR_mesh_quantization 不可用**：初次用 `gltf-transform optimize --compress quantize`，
   Three.js GLTFLoader 不解析该扩展 → 顶点仍是 0–65534 的整型坐标，全部舰船包围盒塌成**等边立方体**
   （62×62×62、214×214×214），展台上表现为一坨方柱。已改为**不压缩导出**（`--compress false`），
   运行时体积从 78MB 升到 ~92MB，但几何正确。
2. **AO 阴影承接板污染包围盒**：`Space Battleship Aquamarine` 内含
   `AO_shadow_catcher_lambert1`（20056 × 43867 的零厚度巨板），把舰体撑成一块横跨屏幕的三角形。
   已在 loader 中按命名剔除 `shadow / catcher / ground / backdrop / collision / helper / dummy`。
3. **材质角色误判**：早期用 emissive 强度做启发式，导致 Carrier 大面积被判成 `engineGlow`，
   整舰像贴了彩色贴片。改为**纯命名规则**（engine/thrust/nozzle → glow，glass/cockpit → glass，
   armor/hull/deck/weapon → armor，其余按亮度分 hull/armor）。

---

## 5. 性能与 LOD

| 舰 | hi 文件 | LOD1 文件 | 面数比 |
| --- | --- | --- | --- |
| Frigate | 3.1 MB | 2.3 MB | 79.8k → 53.1k |
| Destroyer | 35 MB | 4.5 MB | 892.6k → 108.1k |
| Cruiser | 5.1 MB | 3.6 MB | 113.1k → 67.8k |
| Battlecruiser | 45 MB | 5.0 MB | 1219.8k → 122.0k |
| Carrier | 843 KB | 428 KB | 53.3k → 12.6k |

**合计 2359k 三角面** 在离线截图机（SwiftShader 软渲染）下仍可逐帧出图；
实机 GPU 下 5 舰同屏不是压力点，真正的 60FPS 目标是「80 舰 + 舰载机」，
届时按 LOD 距离（1.4×舰长）切换，并复用同一份几何 + 材质实例。

---

## 6. 待办（下一阶段）

1. Carrier 替换为带平直飞行甲板与多推进簇的模型（保持 CC BY）。
2. 剪影模式的护卫舰在 1:1 下过小 —— 计划增加「按舰种等比例放大到满宽」的对比副图（`?shot=silhouette&fit=1`）。
3. 展示台按钮（BEAUTY / SILHOUETTE / 3-VIEW）目前仅高亮，需接真实切换（query 参数已支持）。
4. 进入阶段 1：`shared/src/balance.ts` 的三层血量 / 角速度命中 / 电容消耗数学模型与单测。
