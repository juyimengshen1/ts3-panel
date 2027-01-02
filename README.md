# TS3 Panel — TeamSpeak 3 管理面板

一个自托管的 TeamSpeak 3 服务器 Web 管理面板：查看在线人数、管理常用服务器设置、监控 Docker 容器状态、查询操作日志。

> [!IMPORTANT]
> **本项目的全部代码由 AI 生成**，包含后端、前端、部署脚本与文档。代码已经过端到端测试（75 项自动化检查全通过）并在真实 TeamSpeak 3 服务器上验证运行，但**请自行审查后使用**。见 [AI 生成声明](#ai-生成声明)。

---

## 功能

| 模块 | 能力 |
|---|---|
| **仪表盘** | 实时在线人数 / 频道数 / CPU / 内存四个指标卡；在线人数趋势图与资源占用双线图；容器概览；主机信息；在线客户端列表；10 秒自动轮询 |
| **容器状态** | Docker 容器列表、CPU / 内存 / 网络 / 端口 / 运行时长；启动、停止、重启（停止与重启需二次确认）；可配置的容器白名单 |
| **服务器配置** | 服务器名、最大人数、欢迎语、服务器密码；广播消息（全服 / 当前频道 / 指定客户端）；在线用户移动 / 踢出 / 封禁；频道新建 / 删除 |
| **操作日志** | 16 类操作审计、级别筛选、关键字搜索、时间范围、分页；JSON / CSV 导出（CSV 带 BOM，Excel 直开不乱码） |
| **通用** | 密码登录、响应式布局（桌面 / 平板 / 手机抽屉侧栏）、深色 / 浅色主题切换、Toast 提示、骨架屏加载态 |

## 技术栈

**后端** — Node.js 20 · Express · jsonwebtoken · zod · cookie-parser
**前端** — Vue 3（Composition API）· Vite · Pinia · Vue Router · Axios · ECharts
**部署** — systemd · nginx · Docker

## 架构

```
浏览器
  │  HTTP（JWT in httpOnly Cookie + CSRF 双提交）
  ▼
nginx  127.0.0.1:4980          ← 只监听回环，不映射公网 IP
  │  反向代理
  ▼
Express 127.0.0.1:8090         ← 只监听回环
  ├─ /api/*       REST API（JWT 鉴权 + 审计）
  ├─ /*           托管 web/dist（SPA fallback）
  ├─ TS3 ServerQuery  127.0.0.1:10011/tcp   串行命令队列，350ms 最小间隔
  └─ docker CLI                            容器状态采集与启停
```

后端自己托管前端构建产物，nginx 只做一层整体反向代理 —— 避免 nginx 与 Express 两处 SPA fallback 配置不一致的经典坑。

## 快速开始

### 前置条件

- Linux（已在 Ubuntu 20.04 / 22.04 上验证）
- Node.js **18+**（推荐 20）
- 一个可用的 TeamSpeak 3 服务器，且 **ServerQuery 已启用**（默认 `10011/tcp`）
- 一个具备 Server Admin 权限的 ServerQuery 账号
- 可选：Docker（容器状态页需要；没有则容器页显示为空）
- 可选：nginx（用作反向代理入口）

### 1. 创建 ServerQuery 账号

面板通过 ServerQuery 读写 TS3，需要一个**有足够权限**的账号。在 TS3 客户端里用 `serveradmin` 登录，或直接用 ServerQuery 交互：

```
login serveradmin <你的serveradmin密码>
use port=9987
tokenadd tokentype=0 tokenid1=6 tokenid2=0
# 返回 token=xxxx，用这个 token 在客户端里"权限密钥"方式创建账号，
# 或者直接：
clientadd client_nickname=ts3panel client_login_name=ts3panel client_login_password=<密码>
```

创建后必须把该账号加入**该虚拟服务器的 Server Admin 组**（组 ID 通常是 6）。只加入 instance 级的 Server Admin（组 3）权限不够，读不到 `serverinfo`。

> 若 `serverinfo` 报 `insufficient client permissions`，就是组没加对。

### 2. 配置

```bash
git clone <本仓库地址> ts3-panel
cd ts3-panel

cp server/runtime.conf.example server/runtime.conf
chmod 600 server/runtime.conf
```

编辑 `server/runtime.conf`，**以下几项必须填写**：

```ini
# 生成：node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
JWT_SECRET=<32 位以上随机字符串>

# 生成：cd server && node src/scripts/hash-password.js '你的面板密码'
ADMIN_PASSWORD_HASH=scrypt$16384$8$1$<salt>$<hash>

# 你的 ServerQuery 账号
TS3_QUERY_USER=ts3panel
TS3_QUERY_PASS=<你的查询账号密码>
```

再把容器名换成本机的实际名字（`docker ps --format '{{.Names}}'` 查看）：

```ini
TS3_CONTAINER=<你的 TS3 容器名>
TS3_ALLOWED_CONTAINERS=<你的 TS3 容器名>,<你的数据库容器名>
```

> `TS3_ALLOWED_CONTAINERS` 默认是**空列表**，意味着容器启停功能关闭 —— 这是刻意的安全默认值，必须显式声明允许操作的容器。

### 3. 部署

```bash
bash deploy/install.sh
```

脚本会：安装依赖 → 构建前端 → 渲染并安装 systemd unit（自动填入当前用户与路径）→ 安装 nginx 站点 → 启动服务 → 轮询健康检查。

### 4. 访问

面板入口 `4980` 只绑在**回环地址**，从公网直连不通。推荐两种接入方式：

**方式一：SSH 隧道**（最简单，无需改任何配置）

```bash
ssh -N -L 4980:127.0.0.1:4980 <user>@<your-server>
# 保持这条命令不退出，然后本地浏览器打开 http://127.0.0.1:4980/
```

Windows 上可以直接用 [`deploy/ts3-panel-tunnel.ps1`](deploy/ts3-panel-tunnel.ps1) 一键完成「建隧道 + 就绪后自动打开浏览器」：

```powershell
powershell -ExecutionPolicy Bypass -File .\deploy\ts3-panel-tunnel.ps1 -Server <your-server> -User <user>
```

脚本逻辑：本地端口已有可用面板则直接打开浏览器；否则启动 `ssh -N -L`（免密或按提示输入密码），后台轮询 `/api/health` 就绪后自动打开默认浏览器；按 Ctrl+C 或关窗口即断开。可用 `-LocalPort` / `-RemotePort` / `-SshPort` / `-IdentityFile` 调整参数，`-NoBrowser` 只建隧道不弹浏览器。

**免密登录（推荐）**：脚本会自动使用专用密钥 `%LOCALAPPDATA%\TS3Panel\ssh\ts3panel_tunnel`，同目录 `known_hosts` 里固定了服务器主机指纹时还会带上 `UserKnownHostsFile` + `StrictHostKeyChecking=yes`。首次按顺序做一次下面三步即可（命令按系统自带的 Windows PowerShell 5.1 编写；若在 PowerShell 7 下执行，第 1 步改用 `-N ""`，或去掉 `-N` 参数在提示口令时直接回车两次）：

```powershell
$keyDir = "$env:LOCALAPPDATA\TS3Panel\ssh"
New-Item -ItemType Directory -Force $keyDir | Out-Null

# 1) 生成专用密钥（无口令）。PS 5.1 传参时会丢弃空字符串，-N '""' 必须这样写；
#    写成 -N "" 实际变成 -N -f ...，ssh-keygen 会报 Too many arguments 而不生成密钥
ssh-keygen -t ed25519 -a 100 -N '""' -f "$keyDir\ts3panel_tunnel"

# 2) 确认公钥存在且非空后再安装（仅此一次需要输入服务器密码；SSH 非 22 端口给 ssh 加 -p <port>）
$pub = "$keyDir\ts3panel_tunnel.pub"
if (-not (Test-Path -LiteralPath $pub) -or (Get-Item -LiteralPath $pub).Length -eq 0) { throw '公钥不存在或为空，请先完成第 1 步' }
type $pub | ssh <user>@<your-server> "(printf '\n'; tr -d '\r') >> ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys && echo KEY-INSTALLED"

# 3) 把服务器主机公钥写入专用 known_hosts（非 22 端口把 -p 后的值改成本地 -SshPort 的值）
$kh = "$keyDir\known_hosts"
ssh-keyscan -p 22 -t ed25519 <your-server> | Set-Content -Encoding ascii $kh
ssh-keygen -lf $kh   # 指纹必须与服务器上 ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub 的输出一致
```

第 3 步的指纹请通过可信渠道与服务器实际指纹核对后再保留该文件（`ssh-keyscan` 只负责取回公钥，不建立信任）。完成后再次运行脚本即全程免密、不再出现 yes/no 询问；若没有专用密钥，脚本会回退到密码登录，也可用 `-IdentityFile <path>` 指定其他私钥。`-DryRun` 只打印最终 ssh 命令、不建立连接，便于排查参数。

**方式二：域名反向代理**（有域名/证书时）

在 nginx 或 1Panel 里新建站点，把域名反代到 `http://127.0.0.1:4980`，申请证书启用 HTTPS，并把 `runtime.conf` 里的 `COOKIE_SECURE` 改为 `1`。

**若确实要直接对公网开放**（不推荐，务必配合 HTTPS），需要三处同时放开：

1. `deploy/nginx-ts3-panel.conf` 里把监听地址从 127.0.0.1 改成所有网卡：

   ```nginx
   listen 4980;
   listen [::]:4980;
   ```

2. `sudo ufw allow 4980/tcp`
3. 云厂商控制台安全组放行 `4980/tcp`

## 配置项

配置位于 `server/runtime.conf`（systemd 通过 `EnvironmentFile` 加载，后端启动时也会按 `runtime.conf` → `env.local` → `.env` 的顺序自行读取）。完整示例见 [`server/runtime.conf.example`](server/runtime.conf.example)。

| 变量 | 默认 | 说明 |
|---|---|---|
| `PORT` / `HOST` | `8090` / `127.0.0.1` | 后端监听地址。改成 `0.0.0.0` 会直接暴露到公网，一般不需要 |
| `JWT_SECRET` | — | JWT 签名密钥，**必须 ≥ 32 字符**。不足则用临时密钥并打印告警（重启即失效，所有会话掉线） |
| `JWT_EXPIRES_MS` | `7200000` | 会话有效期（2 小时） |
| `ADMIN_USER` | `admin` | 面板登录名 |
| `ADMIN_PASSWORD_HASH` | — | scrypt 哈希，**不要填明文** |
| `COOKIE_SECURE` | `0` | 上 HTTPS 后设为 `1`（Secure Cookie） |
| `TS3_HOST` / `TS3_QUERY_PORT` | `127.0.0.1` / `10011` | ServerQuery 连接地址 |
| `TS3_QUERY_USER` / `TS3_QUERY_PASS` | — | ServerQuery 账号（需在该虚拟服务器的 Server Admin 组） |
| `TS3_SID` | `1` | 虚拟服务器 ID |
| `TS3_CMD_INTERVAL_MS` | `350` | ServerQuery 命令最小间隔，防触发 flood 保护 |
| `TS3_TIMEOUT_MS` | `8000` | 单条 ServerQuery 命令超时 |
| `TS3_CONTAINER` | `teamspeak` | 仪表盘"容器概览"展示的 TS3 容器名 |
| `TS3_ALLOWED_CONTAINERS` | 空 | Docker 启停白名单，逗号分隔。**空 = 功能关闭** |
| `DOCKER_TIMEOUT_MS` | `8000` | docker 命令超时 |
| `AUDIT_DIR` | `./data` | 审计日志目录（相对 `server/` 解析） |
| `AUDIT_MAX_BYTES` / `AUDIT_KEEP` | `5242880` / `5` | 单文件上限（5MB）/ 保留份数 |
| `LOGIN_RATE_MAX` | `5` | 每 IP+用户名 / 60 秒登录失败上限 |
| `GLOBAL_RATE_MAX` | `300` | 每 IP / 60 秒请求上限 |

**密码哈希与密钥生成：**

```bash
cd server
node src/scripts/hash-password.js '你的面板密码'   # 输出 ADMIN_PASSWORD_HASH
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"  # JWT_SECRET
```

> `runtime.conf` 含明文密钥，已在 `.gitignore` 中排除。**不要提交、不要贴进日志或 issue。**

## API

统一错误体：

```json
{ "error": { "code": "VALIDATION_FAILED", "message": "容器名不合法", "details": {} } }
```

错误码：`INVALID_CREDENTIALS` · `TOO_MANY_ATTEMPTS` · `UNAUTHORIZED` · `CSRF_FAILED` · `VALIDATION_FAILED` · `NOT_FOUND` · `CONFLICT` · `TS3_ERROR` · `DOCKER_ERROR` · `RATE_LIMITED` · `INTERNAL`

| 方法 | 路径 | 说明 |
|---|---|---|
| `GET` | `/api/health` | 健康检查（免鉴权） |
| `POST` | `/api/auth/login` | 登录 → `{ token, csrfToken, expiresIn, user }` |
| `POST` | `/api/auth/logout` | 登出 |
| `GET` | `/api/auth/me` | 当前会话 + 刷新 CSRF token |
| `GET` | `/api/overview` | `{ ts, server, clients, channels, container, host, history, warnings }` |
| `GET` | `/api/server/info` · `/settings` | 服务器信息 / 可编辑设置 |
| `PUT` | `/api/server/settings` | 局部更新 `{ name?, welcomeMessage?, maxClients?, password? }` |
| `POST` | `/api/server/broadcast` | `{ message, mode, targetClid? }` |
| `GET` | `/api/server/clients` · `/channels` | 在线客户端 / 频道列表 |
| `POST` | `/api/server/clients/:clid/{kick,ban,move}` | 踢出 / 封禁 / 移动 |
| `POST` `DELETE` `PUT` | `/api/server/channels[/:cid]` | 新建 / 删除 / 修改频道 |
| `GET` | `/api/containers` | 容器列表 + Docker 版本 |
| `POST` | `/api/containers/:name/{start,stop,restart}` | 容器操作（仅白名单内） |
| `GET` | `/api/logs` · `/api/logs/actions` | 日志查询（分页）/ 动作枚举 |
| `GET` | `/api/logs/export?format=json\|csv` | 导出日志 |

**两种鉴权方式**：httpOnly Cookie `ts3p_at`（浏览器默认），或 `Authorization: Bearer <token>`（脚本/CLI 用）。

**写操作必须带 CSRF**：服务端下发非 httpOnly 的 `ts3p_csrf` Cookie，客户端把它放进 `X-CSRF-Token` 请求头。`GET/HEAD/OPTIONS` 免除。

## 安全设计

| 风险 | 措施 |
|---|---|
| **XSS** | 前端全程使用 Vue 插值，**零 `v-html`**（仓库内有静态检查断言）；CSP `script-src 'self'`、`object-src 'none'`、`base-uri 'none'`；审计日志对密码/密钥字段递归脱敏并剥离控制字符 |
| **CSRF** | 双提交 Cookie（`ts3p_csrf` + `X-CSRF-Token`）+ 定时安全比较；Cookie `SameSite=Strict`；写方法额外校验 `Origin`/`Referer` 与请求 Host 一致 |
| **会话** | JWT HS256、2 小时过期、httpOnly Cookie；登出即清 Cookie；密钥长度不足时启动告警 |
| **暴力破解** | 登录限流（每 IP+用户名 5 次/60 秒）+ 全局限流（每 IP 300 次/60 秒）；失败与限流均记审计 |
| **命令注入** | 容器名严格正则 `^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$` + 白名单双重校验；Docker 操作走 `execFile`（不经 shell）；ServerQuery 不做任意命令透传，只暴露封装好的固定操作 |
| **点击劫持** | `X-Frame-Options: DENY` + CSP `frame-ancestors 'none'` |
| **信息泄漏** | `Referrer-Policy: no-referrer`、`X-Content-Type-Options: nosniff`、`server_tokens off`、页面 `noindex` |
| **资源耗尽** | 请求体限制 100KB（nginx 256KB）、ServerQuery 串行队列 + 350ms 最小间隔 |
| **权限最小化** | systemd `NoNewPrivileges=true`、`PrivateTmp=true`，以普通用户运行 |
| **默认安全** | 容器操作白名单默认为空 = 功能关闭，必须显式开启 |

## 验收

```bash
bash deploy/verify.sh
```

**75 项端到端检查**，分 9 组：静态资源与 SPA 深链、安全响应头（含"安全头无重复下发"）、鉴权与 CSRF、仪表盘字段完整性、容器状态与错误语义、服务器配置与前置校验、操作日志与导出格式、XSS 防护静态扫描、登出。

```bash
# 覆盖默认参数
BASE=http://127.0.0.1:4980 \
ADMIN_USER=admin ADMIN_PASS='你的密码' \
TS3_CONTAINER=你的TS3容器名 DB_CONTAINER=你的数据库容器名 \
bash deploy/verify.sh
```

脚本只做只读探测与**预期被拒绝**的失败路径请求，不会改动 TS3 的实际配置。

## 常用运维

```bash
# 服务状态 / 实时日志
sudo systemctl status ts3-panel --no-pager
sudo journalctl -u ts3-panel -f

# 重启
sudo systemctl restart ts3-panel

# 健康检查（直连后端 / 经 nginx）
curl -s http://127.0.0.1:8090/api/health
curl -s http://127.0.0.1:4980/api/health

# nginx 配置检查 / 重载
sudo nginx -t && sudo systemctl reload nginx

# 手动构建前端
cd web && npm install && npm run build

# 查看容器
docker ps --filter name=<你的TS3容器名>
```

**审计日志**：`server/data/audit.jsonl`（append-only，5MB 轮转保留 5 份），页面「操作日志」可查询与导出。

**前端开发**：

```bash
cd web && npm run dev     # http://127.0.0.1:5173，/api 代理到 8090
```

## 项目结构

```
ts3-panel/
├── server/                    Express 后端
│   ├── src/
│   │   ├── index.js           应用装配（安全头 → 解析 → 鉴权 → 路由 → 错误处理）
│   │   ├── config.js          配置加载与校验
│   │   ├── auth.js            JWT 签发/校验、scrypt 密码、登录限流
│   │   ├── middleware.js      鉴权、CSRF、全局限流、同源校验
│   │   ├── http.js            ApiError、错误归一化（TS3/Docker 错误 → HTTP 语义）
│   │   ├── audit.js           审计写入、轮转、脱敏、查询、导出
│   │   ├── docker.js          容器列表/操作（execFile + 白名单）
│   │   ├── metrics.js         主机 CPU/内存/磁盘采集
│   │   ├── routes/            auth / overview / server / containers / logs
│   │   ├── ts3/               ServerQuery 客户端与业务封装
│   │   └── scripts/           密码哈希生成
│   ├── runtime.conf.example   配置模板
│   └── data/                  审计日志（运行时生成）
├── web/                       Vue 3 前端
│   └── src/
│       ├── api/               Axios 实例、CSRF 注入、错误摊平
│       ├── components/        15+ 通用组件 + ECharts 封装
│       ├── views/             登录 / 仪表盘 / 容器 / 服务器 / 日志 / 404
│       ├── stores/            auth / ui / overview（Pinia）
│       ├── styles/            CSS 变量（深/浅两套）+ 基础 + 工具类
│       └── utils/             格式化与校验
└── deploy/
    ├── install.sh             幂等安装（依赖 → 构建 → systemd → nginx → 健康检查）
    ├── verify.sh              75 项端到端验收
    ├── ts3-panel.service      systemd unit 模板
    └── nginx-ts3-panel.conf   nginx 站点配置
```

## 已知限制

- **单管理员**：只有一套账号密码，没有多用户/角色体系。多人使用请各自部署实例。
- **ServerQuery 串行**：所有 TS3 命令走单连接队列（350ms 间隔），高频刷新时队列会排队。这是为了不触发 TS3 的 flood 保护。
- **TS3 许可证槽位**：`maxClients` 提高到超过许可证上限时 TS3 返回错误 2817，面板会翻译成 409「TS3 许可证限制」。
- **容器操作依赖 docker 组**：运行服务的用户需要在 `docker` 组，或允许 `sg docker` 提权。脚本里做了 `permission denied` 时回落到 `sg docker -c` 的兼容。
- **服务器名前后空格**：TS3 返回的服务器名可能带前后空格（TS3 自身行为），面板原样展示。
- **未做国际化**：界面文案为简体中文硬编码。

## AI 生成声明

**本项目的全部代码由 AI 生成**，包括但不限于：

- 后端（Express 路由、ServerQuery 客户端、Docker 集成、审计、鉴权中间件）
- 前端（Vue 组件、Pinia store、路由、样式体系、ECharts 封装）
- 部署脚本（`install.sh`、`verify.sh`、systemd unit、nginx 配置）
- 本文档

开发过程中做了真实环境验证：在 Ubuntu 20.04 + TeamSpeak 3.13.9 上跑通 ServerQuery 读写、在浏览器里逐页点击验证（深/浅两套主题）、75 项自动化检查全部通过、并实测了 XSS 注入与 CSRF 绕过尝试。

但请注意：

- AI 生成的代码**可能存在未被测试覆盖的边界问题**，上线前请自行审查。
- 安全相关的实现（JWT、CSRF、脱敏、限流）建议由有经验的人复核。
- 生产环境使用请自行承担风险，并做好备份。

## 许可

本项目使用 [MIT License](LICENSE) 开源。

```
MIT License

Copyright (c) 2026 TS3 Panel contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

简单说，你可以：**商用、修改、分发、私有使用**，唯一要求是保留版权与许可声明。软件按「原样」提供，不附带任何担保。

完整文本见仓库根目录的 [`LICENSE`](LICENSE) 文件。
