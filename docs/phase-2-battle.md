# 阶段 2 — 3D 战场 / 框选 / 指令 / 集火 / 阵型

> 交付入口：`client/dist/battle.html`（本地 `python3 -m http.server 8100 --directory client/dist` → `http://127.0.0.1:8100/battle.html`）。
> 这是 RTS 战场，不是 SLG：没有建造、没有地块，只有 30Hz 权威模拟 + 实时指挥。

## 1. 这一版做了什么

| 模块 | 文件 | 职责 |
| --- | --- | --- |
| 战场场景 | `client/src/battle/scene.ts` (99) | `Stage` 复用 + `CameraRig`（目标点 / 俯角 / 距离）+ 7200×7200 网格、琥珀边界环、青色内环、雾 |
| 舰队视图 | `client/src/battle/fleet.ts` (140) | 五型舰 hi/LOD1/LOD2 三档原型只加载一次，实体 clone 共享几何与材质；选中环 + 分段血条 DOM |
| 战斗特效 | `client/src/battle/fx.ts` (99) | 96 条弹道面片 + 12 个指令落点环，全对象池，0 分配 |
| HUD | `client/src/battle/hud.ts` (155) | 兵力对比、选中编队列表、目标情报面板、阵型/姿态按钮、时钟与 FPS |
| 输入 | `client/src/battle/input.ts` (196) | 矩形框选 / 单击选取 / Shift 追加 / 右键移动或集火 / WASD 平移 / 滚轮缩放 / 热键 |
| 主循环 | `client/src/battle/battle.ts` (399) | 30Hz 固定步长推进 `World`，60fps 插值渲染，事件池 → 弹道，1Hz 自动索敌 |

shared 侧本阶段新增：`sim/orders.ts`（`computeSlots` / `slotToWorld` / `issueMove` / `issueAttack` / `applyStance` / `holdFire`），`World` 的 `steer()` 与预分配 `events[512]`，`Ship` 的 `moveX/moveZ/hasMove/stance`。

## 2. 操作

- 左键框选玩家舰船；单击选单舰；Shift 追加。
- 右键地面 = 按当前阵型移动；右键敌舰 = 全体集火（Focus Fire）。
- `1/2/3/4` = 线列 / 楔形 / 球形 / 纵队；`Q/W/E/R` = 规避 / 炮击 / 环绕 / 标准姿态。
- `F` = 集火离选中编队最近的敌舰；`WASD` 平移，滚轮缩放，中键拖动。
- 顶部 `ALL` 一键全选。

## 3. 本阶段修掉的三个致命 bug

1. **舰船停不下来**：`World.tick` 只处理"有移动指令"的转向，`hasMove=false` 时 `throttle` 保持 1，结果下达攻击指令后整队仍沿原航向飘出战场。修法：`steer()` 在无指令时置 `throttle=0`。
2. **模型放大 5 倍**：不同作者的 GLB 长轴不一定是 +X，按 `size.x` 归一化会把 62m 护卫舰放大成 300m。修法：先按包围盒把最长轴旋到 +X，再用真实舰长缩放，hi/LOD1/LOD2 三份共用同一变换。
3. **弹道不可见**：Line 只有 1px，圆柱在远距离退化成虚线。修法：改成"法线朝向相机"的窄面片，`makeBasis(beamDir, screenWidth, toCamera)`，宽度按命中/未命中分 2.6 / 1.4 世界单位。

## 4. 性能实测（SwiftShader 软渲染，1440×900，仅供参考的绝对下限）

| 场景 | draw calls | 三角面 | 备注 |
| --- | --- | --- | --- |
| 24 舰近景（hi 模） | 70 | 0.64M | 单舰 ≤5 个 draw call（按材质角色合并） |
| 24 舰战场全景（LOD1/LOD2） | 86–112 | 1.27M | 距离 1580m |
| 80 舰 + 弹道 | 399 | 3.71M | 含 96 条弹道面片；`stress` 接口生成 |

LOD 三档：`< 1.6×舰长` 用 hi（总计 2.36M 面/五型），`< 4.5×` 用 LOD1（0.36M），更远用 LOD2（0.15M）。
注意 LOD2 对巡洋舰几乎压不下去（67.8k→65.2k），这是模型本身的碎件太多，`simplify --error 0.04` 也拒绝继续合并；后续要么按部件手动合并，要么上 GPU instancing。
软渲染下只有 8 FPS 是渲染器的问题（无 GPU），CPU 侧 30Hz tick 在阶段 1 基准里是 0.91 µs/tick，80 舰也只是每帧多几次 `Math.hypot`。

## 5. 还没做（按阶段推进）

- 阶段 3：ECM/Web/Paint 的实际施放与视觉、无人机/舰载机中队、后勤维修舰的传电/传甲/传盾。
- 阶段 4：`server` 权威联机、指令序列化、断线重连。
- 现有战斗是客户端内跑的 `World`（单机演算），双方共享同一套 shared 逻辑，接服务器时把 `World` 挪到 Node 即可。

## 6. 验收图

- `shots/05_battle_overview.png`：双舰队压上、弹道互射、HUD 兵力对比。
- `shots/06_battle_combat.png`：全选 12 舰、集火敌方战巡，目标面板显示护盾 0% / 装甲 74%。
- `shots/07_battle_formation.png`：楔形 + 炮击姿态，编队呈 V 字展开。
- `shots/08_battle_80.png`：80 舰压力测试，性能预算实测。
