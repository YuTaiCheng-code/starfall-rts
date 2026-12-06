# 阶段 8 · 无尽战区（Endless Warzone）

## 一、逻辑：没有 Game Over
- 删除胜负结算与重开：母舰永久 `invulnerable`，任何火炮/舰载机伤害在其身上被丢弃（`world.ts` 开火分支、`drones.ts`）。
- 被动收入 `WARZONE.passiveOre = 0.55/s`，采矿信标持有方 ×1.20；兵工厂无终局锁，随时造船。
- 三个跃迁信标（`BEACON_SITES`）：warp / mine / radar。圈内舰数决定归属，8 秒易主；增益 +15% 跃迁速度、+20% 采矿、+35% 雷达半径（`beaconBuff`）。
- PVE 私掠者：开局两队、每 90 秒补一队（上限 4），`pirateAI` 优先扑采矿船；击毁进 `deathLog` 并掉落残骸。

## 二、母舰视觉
- 船体使用仓库内已下载的外部资产 `carrier_spaceship`（runtime 量化版 `Carrier_SC880.glb`），按包围盒归一到 **780m 全长**（DR-500 为 214m，≈3.6×）。
- 顶部 `CONVENTION ZONE // 绝对免战区` 全息 billboard：切角盾牌 + 禁止开火 + 琥珀扫描闪烁（Canvas 贴图，非建模）。
- 六边形静滞护盾：`ShaderMaterial` 菲涅尔 + 六边形网格 + 呼吸波动，半径 470m，加法混合；逻辑层无敌，炮弹打上去只折射不扣血。
- 两舷黄黑工业警戒条（程序化斜纹贴图）。
- **未完成披露**：本阶段尝试从 Sketchfab 新下载 mothership 模型时，详情页被搜索 overlay 持续遮挡（BU_TARGET_OBSCURED），未取得新文件；因此母舰改用阶段 1 已下载的外部 `space_battleship_aquamarine` / `carrier_spaceship` 资产，不声称新下载。

## 三、HUD / 战报
- `COMBAT REPORT // 战术结算`（`report.ts`）：交战停火 15s 后弹出，显示击毁、战损、掠夺矿量、信标持有与 MVP 剪影；不阻断战局。
- `War Feed`（`feed.ts`）：左侧滚动击杀日志，巡洋及以上高亮红色，6s 后淡出。
- 母舰面板：隐藏血条/装甲/结构行，改为 `受星际公约保护 / 无武装 / 回收资源 / 生产舰船`（`hud.showMother`）。
- 右侧雷达（`radar.ts`）：按 4.6K（+雷达信标）探测敌舰/私掠者/矿带/残骸；点击弹出 CONTACT 面板，可 LOCK、居中相机、派采矿驳船。

## 四、星图 / 数据库说明
- 本项目**没有地图数据库**。星图与战场由固定种子 `SCN_SEED = 20261205` + `mulberry32` 确定性生成，服务端与客户端各算一份，因此「未探索区域」不是查表，而是同种子即时计算；唯一持久化是账户 `server/data/accounts.json`。
- 如需真持久化星区，建议后续把 `seed + 信标归属 + 私掠者状态` 作为一行 JSON 存 Postgres/SQLite，而不是存整张地图。

## 五、性能实测（本机无 GPU，SwiftShader 软光栅）
- 13v12 + 母舰 + 护盾：0.70x / 无 Bloom / LOD2 ≈ **5–14 FPS**；高画质 1.15x + Bloom 单帧 <1 FPS。
- 合批已做（InstancedMesh 炮弹/导弹/无人机、LOD、自适应分辨率）；瓶颈是 CPU 光栅化，非 draw call。真实 GPU 上 66–75 draw call / 32 舰的预算可达 60 FPS，但本机无法验证 60。
