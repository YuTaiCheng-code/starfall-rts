# 阶段 6 · 账户系统

目标：**最小可用、可自托管**的账户，不做 OAuth、不做第三方依赖。账户只负责"这是谁"，
舰队与资源仍由 30Hz 权威服务器推进。

## API（server/src/auth.ts）
| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/auth/register` | `{name,password}` → 201 `{name,token,battles,createdAt}` |
| POST | `/auth/login` | 同上 → 200，`battles` 自增 |
| GET | `/auth/me` | `Authorization: Bearer <token>` → 200 或 401 |
| POST | `/auth/logout` | 无状态：客户端清 token 即可 |

- 呼号 `3-16` 位，`[A-Za-z0-9_-]` 或汉字；密码 `6-64` 位。
- 存储：`server/data/accounts.json`（单文件、原子写 tmp→rename），`server/data/secret`（0600）。
- 口令：`scrypt(N=16384,r=8,p=1)` + 每账户 16B 随机盐；比较用 `timingSafeEqual`。
- Token：`id.exp.HMAC-SHA256(id.exp)`，7 天有效；HMAC 密钥首次启动随机生成并落盘。
- CORS：开发期客户端 8100 / 权威 8787，`/auth/*` 返回 `Access-Control-Allow-Origin: *` 并处理 `OPTIONS`。

## 联机鉴权
`{t:'hello', token, auth}` —— `token` 仍是"抢回旧席位"的会话令牌，`auth` 才是账户令牌。
服务器 `verifyToken(auth)` 后把呼号带进 `welcome`，并给账户记一次出勤（`battles++`）。
无效/过期 token 不阻断连接，只是以匿名身份入座——观战与离线 Demo 不需要注册。

## 客户端（client/src/auth.ts）
- `gate()` 是进入战场前的唯一阻塞点：localStorage 有有效 token → 直接放行（后台 `/auth/me` 校验，
  失败自动落回登录页）；否则显示 ACCESS CONTROL 面板，可 `LOGIN` / `REGISTER` / `ENTER AS GUEST`。
- 门禁面板沿用军工语言：切角双线框、琥珀主按钮、`scrypt 加盐存储 · TOKEN 7D` 脚注。
- HUD 左上 `PILOT // <呼号>` + `SIGN OUT`（清 token 并 reload，避免旧席位残留）。
- 网络 worker 的 `hello` 自动带 `auth`，无需在 UI 层再传。

## 已知边界（部署前必须处理）
- 开发环境是明文 HTTP：token 与密码裸奔，只适合本机/内网。上线必须 TLS（反代 Nginx/Caddy 或托管平台自带）。
- 单文件 JSON 适合小规模；并发写仅靠单进程串行（Node 事件循环内同步写），多实例部署需换 Postgres + 行锁。
- 未做邮箱验证、找回密码、限流；注册接口建议在网关层加 IP 速率限制。
