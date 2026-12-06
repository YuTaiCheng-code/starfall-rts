# 阶段 7 · 型号树 / 蓝图强化 / 造船厂

## 1. 舰种 ≠ 型号
- **舰种（HullClass）** 只是船体与尺寸：frigate / destroyer / cruiser / battlecruiser / carrier。
- **型号（ModelId）** 才是可造单位，共 10 个，全部在 `shared/src/balance.ts` 的 `MODELS` 表里，
  数值、定位、解锁条件、技术点节点都是数据，没有 if-else 写死。

| 舰种 | 型号 | 定位 | 关键差异 |
| --- | --- | --- | --- |
| 护卫舰 | AH-350 | 通用护卫 / 拉扯侦察 | 均衡、0.44 角速度、4200 射程 |
| 护卫舰 | AH-360 | 舰队防空 / 克制导弹舰载机 | 6×小炮 1.8s 循环、PDC 55% |
| 护卫舰 | AH-370 | 电子压制 / ECM+WEB | 2 门炮，带 web+ecm+paint |
| 驱逐舰 | KV-091 | 线列炮击 / 反同行 | 6×中炮 95 伤 4.6s |
| 驱逐舰 | KV-095 | 反舰导弹 / 克制大船 | 4×中炮 + 鱼雷定位、射程 5.2K |
| 巡洋舰 | NX-770 | 舰队中坚 / 重甲高火力 | 10×重炮、5400 装甲 |
| 巡洋舰 | NX-780 | 远程后勤 / 传电传甲传盾 | 双 logi 槽、1300 电容 |
| 战巡 | DR-500 | 旗舰狙击 / 轨道炮 | 14×capital、9.2K 射程、2200 电容 |
| 航母 | SC-880 | 纯机库 / 制空 | 2×小炮自卫、hangar 6 |
| 航母 | SC-890 | 突击航母 / 机库+导弹 | 4×中炮、hangar 3、PDC 30% |

战斗层已经接上：`Ship` 构造时读 `MODELS[modelId]`，血量/电容/速度/射程/单发/循环全部来自型号；
`world.ts` 的火炮结算用 `gunRange / gunDamage / gunCycle`，`snapshot` 的百分比用 `shieldMax / armorMax / structureMax`，
所以 10 个型号在同一张地图里数值不会串味。

## 2. 蓝图与解锁
- 初始只给 `AH350` + `KV091`（`STARTER_MODELS`）。
- 其余型号在 `MODELS[x].unlock` 里声明来源：`kill`（击毁掉落）/ `beacon`（信标积分）/ `carrier`（母舰升级）。
- `progression.ts` 维护局外进度：已解锁型号、TP 池、每型号三节点等级、残骸计数；击毁敌舰 `earnKill()` 给 1 TP 并 20% 掷一次掉落。
- 造船厂里未解锁卡片显示 `LOCKED · 来源` 与 `UNLOCK <ORE>`，花矿立刻解锁（演示经济闭环）。

## 3. 技术点强化（P）
- `P` 打开 BLUEPRINT ARCHIVE：左侧 10 个型号，右侧基础属性 + 三条节点（WEAPON / SURVIVAL / CAPACITOR），每节点 3 级。
- 每级 = 伤害 +5% / 血量+装甲+结构 +4% / 电容 +5%，`retrofit()` 在新舰出厂时一次性结算（`Ship.retrofit`）。
- TP 不够时按钮禁用，节点满级后禁用；未解锁蓝图整块锁定并提示来源。

## 4. 造船厂（B）
- 母舰造船面板按舰种分类折叠（护卫舰 / 驱逐舰 / 巡洋舰 / 战巡 / 航母），标题行显示 `已解锁/总数`。
- 每张卡：型号名、舰种、定位 + 一行战术标签、简述、四格基础数值、蓝图状态、造价。
- 下单只花矿与真实秒数（`buildTime`），没有地基/建造动画，队列结束直接在母站旁弹出一艘新舰。
- 右下角 SPEC 面板：选中卡片即显示该型号 SHD/ARM/STR/CAP/SPD/RNG/炮位/PDC，不依赖场上是否已有该舰。

## 5. 模型来源（重要说明）
- 所有船体仍然来自 Sketchfab 下载的 5 个 CC0/CC BY GLB（`CREDITS.md`），**没有自行建模**。
- 10 个型号是 5 个船体的不同舾装（真实海军同型舰不同 fit）：差异体现在武器配置、装甲/电容、模块槽、PDC、机库与战术标签上。
- 因此同舰种的两个型号共享同一网格；若要每个型号独立网格，需要再下载 5 个外部模型并扩 `MODEL_HULL_FILE`，代码无需改结构。

## 6. 门禁
- `tsc`（client / server / shared）零错误，sim 单测 21 项全过。
- 单文件：`battle.ts` 398 行、`dock.ts` 187 行、`blueprint.ts` 128 行、`balance.ts` 362 行。
- 所有数值进 `balance.ts`，UI 卡片从 `MODELS` 直接渲染，新增型号不改 UI 代码。
