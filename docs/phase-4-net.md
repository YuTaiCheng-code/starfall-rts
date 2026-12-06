# 阶段 4：权威服务器 · 30Hz 帧同步 · 断线重连

> 这一阶段把单机 `World` 变成真正的联网 RTS：服务器 30Hz 跑唯一一份模拟，
> 客户端只发"意图"、只画"结果"。没有客户端自己算血条，也没有两边各跑一套物理。

## 1. 拓扑与数据流

```
浏览器 A ┐            ┌  Room（唯一权威 World，30Hz）  ┐
         ├─ WS ──────►│  step(): tick → modules/drones  │──► 10Hz snap 广播
浏览器 B ┘            └  cmd 校验(team) / AI / EWAR      ┘
```

- **上行**：`{t:'cmd', c:{k:'move'|'attack'|'stance'|'module'|'logi', ids, ...}}`
  每次只传意图，服务器先过一遍"这是不是你的船"（`s.team === peer.team`），再执行。
- **下行**：`{t:'snap', tick, ships:[[id,x,z,heading,alive,盾%,甲%,构%,电%,targetId,ewarBits]], drones, ev, fr, ho}`
  一帧 26 舰 ≈ 1.3KB，10Hz ≈ 13KB/s。位置取整、血条给百分比 —— 带宽只花在看得见的东西上。
- **时钟**：服务器 `tick` 是唯一时间轴，HUD 的 `T624` 就是它；客户端没有自己的战斗计时器。

## 2. 为什么把 socket 放进 Worker

第一版把 WebSocket 放在主线程，本地回环 RTT 被测成 **400–680ms**。
原因不是网络，而是 SwiftShader 软渲染只有 8 FPS：主线程 100% 占满时，
pong 事件排在几十个快照消息后面，测出来的是"渲染积压"而不是链路时延。

改成 `net-worker.ts` 后，socket、JSON 解析、心跳、退避重连全在 Worker 里：

- 主线程只负责"把最新快照贴到渲染层"，8 FPS 也不会污染 RTT；
- 用 Node 侧的裸 `ws` 探针交叉验证：**RTT 0–1ms，10Hz 快照，1.3KB/帧**；
- HUD 实测 `LINK 30Hz · 1ms RTT · T624 · 2P`。

## 3. 重连：席位保留 20 秒

- 首次连接服务器发 `token`（客户端存 `sessionStorage`，每个标签页一个身份）。
- 掉线后服务器保留席位 20s；带同一 token 的 `hello` 会**原座复归**（同 team、同 playerId）。
- 客户端 `NetClient` 用指数退避（300ms 起，封顶 5s）重连，重连成功立刻补一帧全量快照，
  所以断线期间战场照常在服务器推进，回来直接接上（截图中断线时 tick 仍在 798 递增）。
- 用 `sessionStorage` 而不是 `localStorage` 是有意的：同浏览器开两个标签页 = 两个玩家。
  第一版用 localStorage 时，第二个标签页拿着同一个 token，直接把第一个玩家的 socket 顶掉
  （`peers` 一直是 1、第一个页面的 tick 冻在原地），这是本阶段最隐蔽的一个 bug。

## 4. 确定性开局

`shared/src/sim/scenario.ts` 是唯一摆位表：服务端与客户端用同一 seed 生成同样的
26 艘舰（id / 船体 / 坐标一致），快照才能按 id 对号入座。
客户端不再自己 `tick`（`stepSim` 在联机模式下直接 return），所有位移/血量/电容都来自快照；
渲染层用 `px/pz → x/z` 的 alpha 插值抹平 10Hz 台阶。

## 5. AI 与"活战场"

服务器每秒做一次索敌、每 3 秒整块推进敌方舰队，并定期对我方最重的舰开
Web / ECM、让后勤舰自动修最残的友军 —— 所以即使玩家不动，战场也会自己打起来，
一进页面就是交战线而不是空场。

推进用"整块平移"而不是重排 `line` 阵：按舰长算间距会把 12 艘舰拉成 4 公里的横队，
第一次实现时两个舰队直接飞散到画面外，改成保留开局间距整体平移才收拢成两个舰群。

## 6. 指令闭环验证

截图 13 的现场：

- `selectAll` → 12 艘选中，`orderAttack(13)`、`module('web'/'paint'/'ecm')` 全部上行；
- 目标面板回读 `ECM 1.0s · WEB 1.0s · PAINT 1.0s`、`SIG 378m`、`CAP 35%` —— 服务器确认执行；
- `ECM/WEB/PAINT` 的计时器在服务器 tick 上衰减，客户端只是读快照；
- 舰载机 12/12 由服务器放出，客户端按 instanced mesh 渲染。

## 7. 质量门禁

- 三面 tsc 全绿：client / server / shared（server 自带 `tsconfig.json` + `@types/node`、`@types/ws`）。
- `vitest`：**21 项全绿**（快照编解码不改变战斗数值）。
- 单文件行数：`room.ts` 204、`battle.ts` 380、`net.ts` 96、`net-worker.ts` 70、`commands.ts` 83。
- 服务器构建：`esbuild --bundle --platform=node --external:ws` → 34KB 单文件。

## 8. 跑起来

```bash
node server/dist/server.mjs                 # 权威服务器 :8787（/health 可探活）
python3 -m http.server 8100 --directory client/dist
# 浏览器打开 http://127.0.0.1:8100/battle.html?net=1
```

## 9. 已知限制 / 下一步

- 目前是"权威单写 + 快照回放"，没有客户端预测：150ms 以上延迟时会感觉指令有确认延迟。
  下一步做**指令即时反馈**（本地先出指令环 + 舰船按意图预转，收到快照再校正）。
- 单房间 2 席，尚未做观战、房间列表与战斗录像（tick + cmd 流回放天然可行）。
