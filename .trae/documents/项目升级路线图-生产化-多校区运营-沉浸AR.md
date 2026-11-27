# 项目升级路线图：工程生产化 → 多校区运营 → 沉浸式 AR

## 一、Summary

目标：把当前「演示级 AI 原生校园 AR 寻宝」升级为**可真实落地、单实例支撑多校区运营**的系统。

已确认的方向与约束：

- 首要目的：**真实校园落地试用 + 产品化/多校复用**。
- 优先方向：**工程生产化、运营与后台能力、沉浸式 AR**（玩法剧情/多人对战本轮不做）。
- 推进顺序：**工程生产化 → 运营后台 → 沉浸式 AR**。
- 多校形态：**单实例多校区**，数据用 `schoolId` 逻辑隔离，管理员可跨校管理；不做独立数据库/租户级硬隔离。
- 部署现状：**暂无服务器**，本阶段以本地验证为主，同时把容器化与 Nginx 部署物准备好，等有环境即可上线。
- 当前未提交的「真实校园地图 + 地标识别」改动：**先收尾、补文档并提交**，作为后续所有工作的基线。

本路线图不新增前端 UI 框架、图表库、状态库；后端不引入 helmet/morgan/multer/supertest 等新依赖，使用 Express 内置能力与 `node:test` 完成生产化改造。

---

## 二、Current State Analysis

### 2.1 技术与结构

- 前端：React 18 + Vite 5 + React Router 6，纯 CSS 设计系统（`styles/tokens.css` + `base.css` + `components.css` + `pages.css`），three.js 0.187，TensorFlow.js + MobileNet 端侧识别，Socket.io 客户端。
- 后端：Express 4 + Mongoose 8 + JWT + bcryptjs + Socket.io，入口 `backend/src/index.js`；路由在 `src/routes/*`，AI 能力在 `src/services/*`。
- 数据：MongoDB，模型为 `User / Treasure / Task / CampusConfig`；`backend/src/data/fileDb.js`、`memoryDb.js` 为早期遗留，已确认**无任何引用**。
- 部署：无 Dockerfile、无 Nginx 配置；`.env.example` 存在，`.env` 已被忽略。

### 2.2 已具备能力

- v3 AI 叙事：AI 内容工坊、语义判题、地标角色对话、全链路降级。
- v2 视觉 AR：MobileNet 地标识别、3D 宝箱开箱、HUD、定位。
- 任务/成就：答案隐藏、幂等领取、成就进度。
- 真实校园地图（未提交）：`CampusConfig` 单例、高德 JS API 动态注入、GCJ-02 坐标转换、多参考图（≤3）、地理围栏（`recognitionRadius`）、AI 视觉复核。
- 运营后台：`frontend/src/pages/Admin.jsx` 已有 treasures / tasks / test / ai / campus 五个 tab。

### 2.3 关键差距（与本轮目标相关）

| 方向 | 差距 | 证据 |
|------|------|------|
| 工程生产化 | 启动不校验环境变量，`JWT_SECRET` 缺失时运行期才崩 | `backend/src/index.js` 直接 `mongoose.connect`，`routes/auth.js` 直接用 `process.env.JWT_SECRET` |
| 工程生产化 | CORS 全开、无安全响应头、登录/注册无限流 | `index.js` `cors()` 默认；`utils/rateLimit.js` 仅 AI 路由使用 |
| 工程生产化 | 无统一错误处理/请求日志、无优雅退出、健康检查不反映 DB | `index.js` 各路由自行 `catch`，`/api/health` 恒返回 ok |
| 工程生产化 | 无容器化与反代配置，生产构建无本地验证入口 | 仓库无 Dockerfile/nginx.conf；`vite.config.js` 只有 dev proxy |
| 运营后台 | 无运营数据看板；无事件埋点（解锁/答题无时间记录） | 无统计路由；`User.unlockedTreasures` 无时间戳 |
| 运营后台 | 单校区单例，无法多校；`markerId` 全局唯一 | `models/CampusConfig.js` 固定 `key:'default'`；`Treasure.markerId` `unique:true` |
| 运营后台 | 无批量导入、无校区内容复制、无活动配置 | Admin 仅单条增删改 |
| 运营后台 | 地标参考图以 base64 存 Mongo 并由 `/landmarks` 全量返回 | `routes/treasures.js` `normalizeTreasurePayload`；README 已知限制 |
| 沉浸 AR | 无真 AR 会话；命中反馈仅有 2D HUD 与 3D 宝箱 | `pages/AR.jsx` 为 video + canvas 叠加；`ARModelViewer.jsx` 独立渲染 |
| 沉浸 AR | 无音效/触觉；低端机无性能降级 | `AR.jsx` 仅定时截帧，无 fps 监测 |

### 2.4 在建改动

工作区有 9 个已修改文件 + 6 个新增文件（高德地图/地标识别），754 行新增，另有本地计划文档 `.trae/documents/真实校园地图与地标识别实施计划.md`。该部分先按 Phase 0 收尾并提交。

---

## 三、总体路线

| 阶段 | 目标 | 主要产出 | 验收方式 |
|------|------|----------|----------|
| Phase 0 | 收尾现有地图/识别改动 | README 更新 + 一次干净提交 | 构建、单测、接口与页面验证通过 |
| Phase 1 | 工程生产化（本地可验证） | 配置校验、日志/错误、安全、健康检查、测试、Docker/Nginx 部署物 | 本地 `build`/`preview`/测试全绿，`docker compose config` 可解析 |
| Phase 2 | 多校区运营后台 | `School` 模型与迁移、`X-School-Id` 上下文、运营看板、图片资产化、批量导入、校区内容复制、活动加成 | 双校区隔离验证、迁移幂等、看板数据与手工统计一致 |
| Phase 3 | 沉浸式 AR | WebXR 真 AR（可选）+ 全平台叠加增强 + 音效/触觉 + 性能降级 | Android 真机 WebXR 可放置宝箱；iOS/桌面降级不中断 |

每个阶段结束都应保持「主流程可跑、可演示」；不允许出现必须完成下一阶段才能恢复功能的情况。

---

## 四、Phase 0：收尾并提交当前改动

### 0.1 验证（先做）

1. 后端单测：`cd backend; npm test`（AI 服务层，不依赖网络/MongoDB）。
2. 前端构建：`cd frontend; npm run build`。
3. 启动后端并检查 `GET http://localhost:3000/api/health`；确认 MongoDB 正常。
4. 无高德 Key 路径（当前默认）：
   - 地图页显示「尚未接入真实校园地图」提示卡，宝藏列表、定位、AI 向导正常。
   - 后台「校园设置」可保存名称/中心/缩放，无 Key 时不显示选点地图但有提示。
   - AR 页无定位时提示「未开启定位，仅按图像识别」；有定位但围栏内无地标时提示「附近暂无地标」。
5. 若有高德 Key：地图底图渲染、点击选点回填、宝藏 Marker 点击打开 AI 向导，多参考图地标识别测试能出 top3。

### 0.2 文档更新：`README.md`

补充（只写与已实现能力对应的内容）：

- 新增「真实校园地图（高德）」小节：申请 Web 端 JS API Key、配置域名白名单（`localhost` 与部署域名）、`securityJsCode`、在后台「校园设置」填写；坐标系统一 **GCJ-02**，GPS 为 WGS-84 由前端转换。
- 「地标识别」补充：每个地标最多 3 张参考图、取最高分、`recognitionRadius` 默认 150m 地理围栏、稳定命中后 AI 视觉复核且失败静默回退。
- 目录结构补充新增文件：`models/CampusConfig.js`、`routes/campus.js`、`services/coord.js`、`services/amap.js`、`components/CampusMap.jsx`、`components/AMapPicker.jsx`。
- 「已知限制」中移除已完成的「地图无底图」「单张参考图」描述，保留跨角度鲁棒性与校史数据虚构说明。

### 0.3 提交

- `git add` 代码与 README（含新增/修改的地图相关文件）。
- **不提交** `.trae/documents/` 下的内部计划文档，保持工作区干净即可。
- 提交信息建议：`feat(map): 接入高德真实校园地图与多图地标识别（GCJ-02/地理围栏/AI 复核）`。
- 提交后确认 `git status` 无残留（`.env` 已被忽略）。

---

## 五、Phase 1：工程生产化（本地可验证）

原则：零新增后端依赖；所有能力都能在本地验证；部署物先准备、不要求本阶段上线公网。

### 1.1 配置校验与启动健壮性

**新增 `backend/src/config.js`**

- 导出 `validateConfig(env)`（纯函数，便于测试）与 `config` 单例。
- 校验项：
  - `PORT`：正整数，默认 `3000`。
  - `MONGODB_URI`：必填。
  - `JWT_SECRET`：必填；`NODE_ENV=production` 时长度 < 16 或等于 `replace-with-a-long-random-string` 直接报错；开发环境仅 `console.warn`。
  - `CORS_ORIGIN`：逗号分隔，默认开发为 `http://localhost:5174,http://localhost:4173`；生产未配置则报错。
  - `JSON_BODY_LIMIT`：默认 `10mb`。
  - `LOG_LEVEL`：`info|warn|error`，默认 `info`。
- 导出 `assertConfig()`：校验失败打印可读信息并 `process.exit(1)`（生产）/ 警告（开发）。

**修改 `backend/src/index.js`**

- 启动先 `assertConfig()`，再连接 Mongo；连接成功后 `listen`（避免 DB 未就绪即接流量）。
- 开发环境 Mongo 连接失败：每 5s 重试并打印提示；生产环境直接退出。
- `server.on('error')` 处理 `EADDRINUSE`，给出明确端口占用提示。
- 优雅关闭：`SIGINT/SIGTERM` → `server.close()` → `mongoose.connection.close()`，10s 未完成强制退出。
- `unhandledRejection` / `uncaughtException` 记录后退出（生产），开发仅记录。

**修改 `backend/.env.example`**

- 增加 `NODE_ENV=development`、`CORS_ORIGIN=http://localhost:5174,http://localhost:4173`、`JSON_BODY_LIMIT=10mb`、`LOG_LEVEL=info`。

### 1.2 请求链路可观测与安全

**新增 `backend/src/middleware/observability.js`**

- `requestLogger`：记录 `method path status duration userId`；`5xx` 用 `console.error`，其余按 `LOG_LEVEL`；跳过 `/api/health` 的 info 日志。
- `securityHeaders`：`X-Content-Type-Options: nosniff`、`X-Frame-Options: DENY`、`Referrer-Policy: no-referrer`、`Permissions-Policy: geolocation=(self), camera=(self)`。
- `notFoundHandler`：未匹配路由返回 `404 { error:'接口不存在', code:'NOT_FOUND' }`。
- `errorHandler`：统一 `{ error, code }`；已知错误带 `status`/`code`，未知错误 500 且生产环境不泄露堆栈。

**修改 `backend/src/index.js`**

- `cors({ origin: config.corsOrigin, credentials: false })`，Socket.io 的 `cors` 同步该白名单。
- 请求体上限改为 `config.jsonBodyLimit`。
- 挂载顺序：`securityHeaders` → `requestLogger` → `optionalAuth`（全局）→ `resolveSchool`（Phase 2 加入）→ 路由 → `notFoundHandler` → `errorHandler`。
- 静态资源：`app.use('/uploads', express.static(...))`（Phase 2 图片资产化使用）。

**修改 `backend/src/routes/auth.js`**

- 复用 `utils/rateLimit.js`：登录按 IP 60s 最多 10 次、注册 60s 最多 5 次；超限返回 `429 { error:'操作过于频繁，请稍后再试', code:'RATE_LIMITED' }`。
- 注册入参校验：`username` 3–32 位、`password` ≥ 6 位、`nickname` 必填；失败返回 `400` 与明确 `code`（`INVALID_USERNAME` / `INVALID_PASSWORD` / `INVALID_NICKNAME`）。
- 登录成功返回体补充 `schoolId`（Phase 2 使用）。

### 1.3 健康检查与就绪探针

**修改 `backend/src/index.js`**

- `GET /api/health`：返回 `{ status, uptime, db: mongoose.connection.readyState, version }`；`readyState !== 1` 时 HTTP 503。
- `GET /api/ready`：DB 就绪返回 200 `{ ready:true }`，否则 503。

### 1.4 测试补齐（不引入测试框架）

**后端**

- 从 `routes/treasures.js` 抽出 `normalizeTreasurePayload` 到 **新增 `backend/src/services/treasurePayload.js`**，保持行为一致（≤3 张、单图 ≤400000 字符、`recognitionRadius` 20–1000），路由改为引用。
- 从 `routes/campus.js` 抽出参数清洗为 **新增 `backend/src/services/campusConfig.js`** 的 `sanitizeCampusConfig(body)`，供 Phase 2 的 `School` 复用。
- 新增测试：
  - `backend/test/config.test.js`：缺失/默认 `JWT_SECRET`、非法 `PORT`、生产缺 `CORS_ORIGIN`。
  - `backend/test/treasurePayload.test.js`：图片数量/体积越界、半径下限 20 与上限 1000、首图回填。
  - `backend/test/campusConfig.test.js`：经纬度/zoom 边界、字符串 trim 与截断。

**前端**

- `frontend/package.json` 增加 `"test": "node --test test"`。
- 新增 `frontend/test/coord.test.js`：`wgs84ToGcj02` 已知坐标误差 < 1e-5、境外坐标不偏移、往返误差范围。
- 新增 `frontend/test/geo.test.js`：同点距离为 0、赤道/高纬距离、`bearing` 四象限。
- 说明：`services/coord.js`、`services/geo.js` 为纯 ESM，可被 Node 直接 import，无需 Vitest。

### 1.5 本地生产构建与容器化准备（不部署）

**修改 `frontend/vite.config.js`**

- 增加 `preview: { port: 4173, proxy: { '/api': ..., '/socket.io': { ws: true } } }`，使 `npm run build && npm run preview` 可在本地验证生产包。

**新增部署物**

- `deploy/Dockerfile.backend`：`node:20-alpine`，`npm ci --omit=dev`，非 root 用户，`CMD ["node","src/index.js"]`，healthcheck 命中 `/api/health`。
- `deploy/Dockerfile.frontend`：多阶段（Node 构建 → `nginx:alpine` 静态托管）。
- `deploy/nginx.conf`：SPA fallback `try_files $uri /index.html`；反代 `/api` 与 `/socket.io`（含 Upgrade 头）；`client_max_body_size 12m`；`gzip on`；静态缓存。
- 根目录 `docker-compose.yml`：`mongo`（volume + healthcheck）→ `backend`（`env_file`、`depends_on: service_healthy`、`uploads` volume）→ `frontend`（80）。
- 根目录 `.env.docker.example`：Mongo 账号密码、`MONGODB_URI`、`JWT_SECRET`、`CORS_ORIGIN`、AI 配置。
- `scripts/check-prod.ps1`：依次执行后端 `npm test`、前端 `npm run build`、启动 `vite preview` 冒烟后关闭。

### 1.6 README 增加「部署」章节

- 环境变量表（含新增项）。
- Docker Compose 一键启动步骤、Nginx 反代说明、健康检查端点。
- 摄像头/定位必须安全上下文：`localhost` 或 HTTPS；生产建议 Nginx + 证书。

### Phase 1 验收

- `cd backend; npm test` 与 `cd frontend; npm test` 全绿。
- `cd frontend; npm run build; npm run preview` 页面可加载、接口走代理。
- 清空 `JWT_SECRET` 且 `NODE_ENV=production` 启动：进程退出并打印明确原因。
- 连续 11 次错误登录：第 11 次返回 429。
- 停止 MongoDB 后 `GET /api/health` 返回 503；恢复后回到 200。
- 安装 Docker 的环境执行 `docker compose config` 无语法错误；无 Docker 则跳过并记录。

---

## 六、Phase 2：多校区运营后台

### 2.1 数据模型与迁移

**新增 `backend/src/models/School.js`**

```
{ name: String(必填), code: String(唯一 slug, 必填),
  center: { lat: Number, lng: Number }, zoom: Number(默认16),
  amapKey: String, amapSecurityCode: String,
  isActive: Boolean(默认 true), createdAt: Date }
```

**修改模型**

- `Treasure`：
  - 新增 `schoolId: ObjectId(ref School, index)`。
  - `markerId` 去掉 `unique:true`，改为复合唯一索引 `treasureSchema.index({ schoolId: 1, markerId: 1 }, { unique: true })`。
- `Task`：新增 `schoolId: ObjectId(ref School, index)`（创建时从所属宝藏继承，便于列表与看板过滤）。
- `User`：新增 `schoolId: ObjectId(ref School, index)`；积分与成就在多校区之间保持**全局累计**（不拆分），排行榜按校区过滤。
- `CampusConfig`：代码中不再读取；模型文件保留仅供迁移脚本访问旧集合。

**新增 `backend/scripts/migrateSchools.js`（幂等）**

1. 读取 `CampusConfig.findOne({ key:'default' })`，`upsert` 一条 `School`（`code:'default'`，沿用名称/中心/缩放/高德 Key）。
2. 所有 `schoolId` 为空的 `Treasure`、`Task`、`User` 回填该校区 id（Task 优先从 `treasure.schoolId` 取）。
3. 删除旧索引 `markerId_1`（不存在则忽略），执行 `Treasure.syncIndexes()`。
4. 重复执行不产生重复校区、不改变已回填数据。

`backend/package.json` 增加 `"migrate:schools": "node scripts/migrateSchools.js"`。

**迁移前要求**：先 `mongodump` 备份数据库（写入 README 迁移说明）。

### 2.2 校区上下文与接口

**新增 `backend/src/middleware/school.js`**

- `resolveSchool`（全局，挂在 `optionalAuth` 之后）：
  1. 请求头 `X-School-Id` 合法且对应 `School` 存在、`isActive` → 使用；
  2. 否则 `req.user.schoolId`（若对应校区仍启用）；
  3. 否则默认校区（`isActive:true` 按 `createdAt` 升序第一条），模块内 60s 缓存，`schools` 写操作时失效。
  - 结果挂到 `req.schoolId`；无任何校区时 `null`。
- `requireSchool`：`req.schoolId` 为空返回 `400 { code:'SCHOOL_REQUIRED' }`。

**修改 `backend/src/middleware/auth.js`**

- `auth` 若 `req.user` 已由全局 `optionalAuth` 设置则直接 `next()`，避免每请求重复查库。
- `optionalAuth` 行为不变（无 token 直接放行）。

**新增 `backend/src/routes/schools.js`（挂 `/api/schools`）**

- `GET /` 公开：返回启用校区的 `_id, name, code, center, zoom, amapKey, amapSecurityCode`（地图 Key 前端必须拿到）。
- `GET /:id` 公开：单个校区。
- `POST /`、`PUT /:id`、`DELETE /:id`：`auth + requireAdmin`；`DELETE` 为软删（`isActive:false`），禁止停用最后一个启用校区。
- 校验复用 `services/campusConfig.js` 的 `sanitizeCampusConfig`，`code` 唯一冲突返回 `409 { code:'SCHOOL_CODE_EXISTS' }`。

**删除 `backend/src/routes/campus.js` 的注册**（文件可保留至 Phase 2 完成后再删），前端全部改走 `/api/schools`。

**修改业务路由（全部按 `req.schoolId` 过滤/写入）**

- `routes/treasures.js`：
  - `GET /`、`GET /landmarks`、`GET /:id` 加 `schoolId` 条件。
  - `POST /` 强制 `schoolId = req.schoolId`；`PUT/DELETE /:id` 校验 `schoolId` 匹配，否则 `404`（避免跨校越权）。
- `routes/tasks.js`：列表按 `task.schoolId`；创建时从 `Treasure.findById(body.treasure)` 取 `schoolId` 写入；更新/删除校验校区匹配。
- `routes/users.js`：
  - `/me` 返回含 `schoolId`。
  - 新增 `PUT /me/school`，body `{ schoolId }`，校验校区启用后更新。
  - `/me/achievements` 的 `totalTreasures` 改为 `Treasure.countDocuments({ isActive:true, schoolId:req.schoolId })`。
- `routes/leaderboard.js`：`/` 与 `/rank` 均按 `schoolId` 过滤。
- `routes/auth.js`：注册接受可选 `schoolId`（校验启用，缺省默认校区），写入用户。
- `utils/achievements.js`：无需改动，`totalTreasures` 已由调用方按校传入。

### 2.3 前端多校区

**修改 `frontend/src/services/api.js`**

- `request` 自动附加 `X-School-Id`（读 `localStorage.schoolId`；注册接口显式传 body.schoolId）。
- 删除 `campus` 命名空间，新增：
  - `schools.list/get/create/update/deactivate`
  - `users.updateSchool(schoolId)`
  - `activities.active/list/create/update/delete`
  - `admin.stats(days)`、`admin.importPreview/import`、`admin.copyContent`
- `auth.login/register` 保存返回的 `schoolId` 到 localStorage（若存在）。

**新增 `frontend/src/context/SchoolContext.jsx`**

- 启动并行加载 `api.schools.list()` 与当前用户；选中优先级：`localStorage.schoolId`（且仍在启用列表）→ `user.schoolId` → 列表第一个。
- 提供 `{ schools, currentSchool, setSchool }`；`setSchool(id)` 写 localStorage 并更新 state。
- `SchoolProvider` 包在 `App.jsx` 的 `ToastProvider` 内侧；`useSchool()` 供页面使用。

**修改页面**

- `Home.jsx`：多校区时顶部显示校区名称；活动 Banner（Phase 2.6）；数据加载依赖 `currentSchool`。
- `Map.jsx`：改用 `currentSchool` 的 `center/zoom/amapKey` 渲染 `CampusMap`；无 Key 提示保留。
- `AR.jsx`：`landmarks` 请求依赖当前校区；识别只识别本校地标（后端已过滤）。
- `Tasks.jsx`、`Leaderboard.jsx`、`Profile.jsx`：切换校区后重新拉取；`Profile` 增加「切换校区」（`api.users.updateSchool` + `setSchool`）。
- `Register.jsx`：新增校区下拉（来自 `api.schools.list()`），提交带 `schoolId`。
- `NavBar.jsx`：不新增 tab；校区切换入口放在首页顶部与「我的」。

**修改 `Admin.jsx`（拆分组件，避免单文件继续膨胀）**

- 新增 `frontend/src/components/admin/SchoolPanel.jsx`：校区列表 + 新增/编辑（名称、code、中心选点复用 `AMapPicker`、zoom、高德 Key/密钥、启用状态）；替代现有「校园设置」tab。
- `Admin.jsx` 顶部增加「当前管理校区」下拉（管理员可跨校，切换后写 localStorage，所有请求带 `X-School-Id`）。
- 现有 treasures/tasks/ai/test tab 保留；请求自动带校区头。
- 样式补充到 `styles/pages.css`（校区切换器、校区列表、看板卡片）。

### 2.4 运营数据看板

**新增 `backend/src/models/EventLog.js`**

```
{ type: 'unlock' | 'answer',
  userId: ObjectId, schoolId: ObjectId,
  treasureId: ObjectId?, taskId: ObjectId?,
  correct: Boolean?, points: Number,
  createdAt: { type: Date, default: Date.now, index: true } }
index: { schoolId: 1, createdAt: -1 }
```

**埋点（不影响主流程）**

- `POST /api/treasures/:id/unlock` 首次解锁成功后写入 `type:'unlock', points`。
- `POST /api/tasks/:id/answer` 判题后写入 `type:'answer', correct, points`（答错也记录，`points:0`）。
- 写入失败只 `console.warn`，不阻断响应。

**新增 `backend/src/routes/adminStats.js`（挂 `/api/admin`，`auth + requireAdmin`）**

- `GET /api/admin/stats?days=7&schoolId=all|''`
  - 默认按 `req.schoolId`；`schoolId=all` 汇总所有校区（返回按校区分组）。
  - 返回：
    - `overview`: 用户数、宝藏数、总解锁次数、答题总数、答对次数、发放积分。
    - `daily`: `[{ date, unlocks, answers }]`（`$dateToString` 按天聚合）。
    - `topTreasures`: 解锁 Top5（`treasureId + name`）。
    - `topUsers`: 事件数 Top5（`userId + nickname`）。
- 无事件数据时返回零值结构，不报错。

**前端 `frontend/src/components/admin/StatsPanel.jsx`**

- 概览卡片 + 最近 7/30 天趋势（纯 SVG 折线/柱状，不新增图表库）+ 热门地标 / 活跃用户列表。
- Admin 增加「数据看板」tab。

### 2.5 地标图片资产化 + 批量导入 + 校区内容复制

**新增 `backend/src/services/assetStore.js`**

- `saveDataUrl(dataUrl)`：解析 `data:image/(png|jpeg|jpg|webp);base64,`，用 SHA-1 命名，写入 `backend/uploads/landmarks/<hash>.<ext>`，返回 `/uploads/landmarks/<hash>.<ext>`；同一内容去重。
- `materializeImages(list)`：把 dataURL 转文件 URL，普通 URL 原样返回。
- `index.js` 已挂 `/uploads` 静态目录；`.gitignore` 增加 `backend/uploads/`（运行时创建）。

**修改 `routes/treasures.js`**

- `POST/PUT` 在 `normalizeTreasurePayload` 之后调用 `materializeImages`，`landmarkImage`、`landmarkImages` 均落盘为 URL。
- 单图大小上限保持 400000 字符（约 300KB），超限返回 `413`。

**新增 `backend/scripts/migrateImages.js`（幂等）**

- 扫描仍含 `data:image/` 的宝藏，落盘并更新字段；重复执行不重复写入。
- `backend/package.json` 增加 `"migrate:images": "node scripts/migrateImages.js"`。
- 收益：`/api/treasures/landmarks` 响应从 MB 级降到 KB 级；导入/复制不再复制大字符串。

**新增 `backend/src/routes/adminContent.js`（挂 `/api/admin`，`auth + requireAdmin`）**

- `POST /import/preview`：body `{ treasures: [], tasks: [] }`（JSON），逐条校验并返回 `{ ok, errors:[{ index, field, message }], treasures, tasks }`，不落库。
- `POST /import`：body `{ treasures, tasks, mode:'upsert'|'create' }`，本校范围内按 `markerId`/`(treasureMarkerId+question)` 判重；逐条写入，返回 `{ created, updated, failed:[...] }`。不使用 Mongo 事务（单机 standalone 不支持），以逐条结果与幂等判重保证可重试。
- 导入格式固定为 JSON（不实现 CSV 解析）；任务通过 `treasureMarkerId` 关联宝藏。
- `POST /schools/:sourceId/copy-content`：body `{ targetSchoolId }`；复制源校区宝藏与任务到目标校区，`markerId` 冲突时追加 `-copy`，任务重新映射 `treasure`；返回复制数量。重复执行跳过已存在项。

**前端 `frontend/src/components/admin/ImportPanel.jsx`**

- JSON 模板下载（前端 Blob 生成，含 1 个宝藏 + 1 条任务的示例）。
- 选择文件或粘贴 JSON → 预览校验结果（逐条错误）→ 确认导入。
- 「从其他校区复制」：选择源校区 → 预览数量 → 执行。
- Admin 增加「内容导入」tab。

### 2.6 活动配置（轻量）

**新增 `backend/src/models/Activity.js`**

```
{ schoolId: ObjectId(index), name: String, description: String,
  startAt: Date, endAt: Date, rewardMultiplier: Number(1–5, 默认1),
  isActive: Boolean(默认 true), createdAt: Date }
```

**新增 `backend/src/routes/activities.js`**

- `GET /api/activities/active`（`optionalAuth`）：返回当前校区进行中的活动（`startAt<=now<=endAt` 且启用，最多一条），无则 `null`。
- `POST /`、`PUT /:id`、`DELETE /:id`：`auth + requireAdmin`，按 `req.schoolId` 写入/校验；校验 `endAt > startAt`、`rewardMultiplier` 1–5。

**修改解锁与答题**

- `unlock`：活动生效时 `points = Math.round(treasure.rewardPoints * multiplier)`，响应增加 `multiplier`。
- `answer`：`points = Math.round(task.rewardPoints * multiplier)`，同样返回 `multiplier`。
- 幂等逻辑不变（已领取/已完成不重复加分）。

**前端**

- `Home.jsx` 顶部活动 Banner（名称、剩余时间、积分加成）。
- `frontend/src/components/admin/ActivityPanel.jsx`：活动列表 + 新建/编辑（名称、时间窗、倍率、启用）；Admin 增加「活动配置」tab。

### Phase 2 验收

- `npm run migrate:schools` 连续执行两次：校区数量、回填数量不变；所有宝藏/任务/用户均有 `schoolId`。
- `npm run migrate:images` 连续执行两次：无重复文件；`GET /api/treasures/landmarks` 响应体积显著下降（无 base64）。
- 后台创建校区 B，复制 A 的内容；切换 `X-School-Id`：宝藏/任务/排行榜/AR 地标互不串校。
- 注册时选择校区 B 的用户只出现在 B 的排行榜；`PUT /api/users/me/school` 切换后数据跟随。
- 管理员用 A 校区头修改 B 的宝藏：返回 404（无法越权）。
- 看板数字与手工统计一致；解锁/答题后 `EventLog` 有新记录；答错也记录 `correct:false`。
- 导入预览能报出缺 `name`、非法坐标、重复 `markerId`；导入后再次导入为更新而非重复。
- 活动 2x 生效时解锁积分翻倍，窗口外恢复原值。
- `npm run build` 通过；所有新 tab 在桌面与窄屏可用。

---

## 七、Phase 3：沉浸式 AR

前提：Phase 2 完成后开始；所有增强都必须有降级路径，不阻断现有「识别 → 开箱 → AI 向导」主流程。

### 3.1 抽取 3D 宝箱场景（为复用做准备）

- 新增 `frontend/src/services/chestScene.js`：从 `ARModelViewer.jsx` 抽出
  - `createChestScene({ modelUrl })` → `{ scene, setOpenProgress(v), tick(delta), dispose() }`
  - 内含现有 GLB 加载、`ChestLid` 铰链、光柱、粒子、水晶兜底逻辑，**视觉与行为保持不变**。
- 修改 `ARModelViewer.jsx`：改为调用该服务，仅保留 renderer/相机/尺寸管理；确保现有页面效果不回归。

### 3.2 WebXR 真 AR（可选能力）

- 新增 `frontend/src/services/xr.js`：`isWebXRSupported()`（`navigator.xr?.isSessionSupported('immersive-ar')`）、`requestSession()`、能力异常归一化。
- 新增 `frontend/src/components/ARXrStage.jsx`：
  - three.js `WebGLRenderer({ alpha:true })`，`renderer.xr.enabled = true`；
  - 请求 `immersive-ar` 会话，`hit-test` 生成地面光圈，点击放置宝箱；
  - 复用 `chestScene` 的宝箱与开箱动画；提供「退出 AR」按钮；
  - 会话结束/异常 → 回调 `onExit`，回到现有模式并提示原因。
- 修改 `AR.jsx`：
  - 识别并解锁成功后，若支持 WebXR 显示「进入真 AR」按钮；否则不显示。
  - 进入前校验安全上下文（HTTPS 或 localhost）。
- 平台说明写入 README：仅 Android Chrome + ARCore 支持 `immersive-ar`；iOS Safari 不支持，继续使用叠加模式。

### 3.3 全平台叠加增强

- 新增 `frontend/src/components/AROverlay.jsx`：视频上叠加扫描框、方向指示（复用现有 `bearing`/`heading`）、命中锁定动画、光晕。
- 新增 `frontend/src/services/audio.js`：WebAudio 合成音效（扫描滴答、命中、开箱、成就），无音频素材文件；`setMuted/getMuted` 存 localStorage；在用户手势后 `resume()`。
- 触觉：命中与开箱时 `navigator.vibrate?.([30,40,60])`（不支持则忽略）。
- 开箱过渡：命中后全屏遮罩 + 宝箱 + 光柱/粒子，关闭后进入奖励弹窗与 AI 向导；保留「跳过动画」。

### 3.4 性能降级

- `AR.jsx` 统计最近 3 秒平均 fps；低于 24 时：
  - 扫描间隔 `700ms → 1200ms`；
  - 关闭粒子与光柱，仅保留宝箱与基础光；
  - 显示一次「已切换流畅模式」提示。
- 页面隐藏继续暂停扫描（已有逻辑保持不变）；WebXR 会话在 `visibilitychange` 时退出。

### Phase 3 验收

- Android Chrome（支持 ARCore）真机：识别成功后进入 WebXR，能放置并打开宝箱；退出后回到普通模式。
- iOS Safari / 桌面：不显示真 AR 按钮，现有叠加模式与开箱正常。
- 静音开关生效；支持振动的设备有触觉反馈。
- 低端机（或模拟降低帧率）触发流畅模式，扫描不中断。
- `npm run build` 通过；`ARModelViewer` 现有页面无视觉回归。

---

## 八、Assumptions & Decisions

| 决策 | 内容 | 理由 |
|------|------|------|
| 多校隔离级别 | 单实例 + `schoolId` 逻辑隔离，不拆库 | 与用户选择一致，改造成本可控 |
| 管理员权限 | 所有管理员可跨校管理，不做校区级管理员 | 首版简单；后续可加 `adminSchoolIds` 扩展 |
| 用户归属 | 每个用户一个 `schoolId`，可切换；积分/成就全局累计 | 避免拆积分导致迁移复杂；排行榜按校过滤 |
| 请求头 | 统一 `X-School-Id`，注册用 body.schoolId | 前端一次改动即覆盖所有接口 |
| 数据迁移 | 幂等脚本，先备份；保留 `CampusConfig` 集合不删 | 可回滚、可重复执行 |
| 图片存储 | base64 → 本地 `uploads/` 文件 + URL | 降低接口体积，为导入/复制/多校铺路 |
| 导入格式 | 仅 JSON + 模板下载，不做 CSV 解析 | 避免引入解析依赖与边缘 case |
| 活动能力 | 仅时间窗 + 积分倍率 + 首页展示 | 满足运营最小闭环，不扩张为任务/兑换系统 |
| 工程依赖 | 不新增 helmet/morgan/multer/supertest | 保持极简，现有 `rateLimit` 复用，测试用 `node:test` |
| 部署 | 仅准备 Docker/Nginx 文件，本地验证 | 当前无服务器，避免空转 |
| WebXR | 能力检测 + 按钮 + 失败回退；不承诺 iOS | 平台限制客观存在 |
| 视觉风格 | 沿用现有 tokens/CSS 设计系统 | 不重做 UI，聚焦能力升级 |

**不在本轮范围**：多租户独立数据库、校区级审批流、真实学号/短信认证、支付与兑换、剧情章节/多人对战、实际公网部署与域名采购。

---

## 九、Verification（汇总）

| 阶段 | 命令/操作 | 期望 |
|------|-----------|------|
| 0 | `cd backend; npm test`；`cd frontend; npm run build` | 全绿 |
| 0 | 启动后端 + `GET /api/health` | 200 `{status:'ok'}` |
| 0 | 浏览器走通 无 Key 地图提示 / 后台保存 / AR 降级 | 无白屏、提示明确 |
| 1 | `cd frontend; npm run test` | 坐标/距离测试通过 |
| 1 | 生产模式缺 `JWT_SECRET` 启动 | 明确报错退出 |
| 1 | 连续错误登录 11 次 | 第 11 次 429 |
| 1 | 停 Mongo → `/api/health` | 503；恢复后 200 |
| 1 | `npm run build && npm run preview` | 生产包可用，接口代理正常 |
| 1 | `docker compose config`（有 Docker 时） | 无语法错误 |
| 2 | `npm run migrate:schools` ×2、`npm run migrate:images` ×2 | 幂等，无重复数据/文件 |
| 2 | 双校区切换、跨校修改、排行榜 | 隔离正确，越权 404 |
| 2 | 看板 / 导入 / 复制 / 活动倍率 | 数字与行为符合预期 |
| 3 | Android Chrome 真机 WebXR | 可放置并打开宝箱 |
| 3 | iOS / 桌面 / 低端机 | 自动降级，主流程不中断 |

---

## 十、风险与回滚

- **数据迁移风险**：先 `mongodump`；脚本幂等；`CampusConfig` 不删除。失败可按备份恢复。
- **索引变更**：`markerId` 唯一索引改为复合索引前先确认无重复数据；脚本先 `dropIndex('markerId_1')` 再 `syncIndexes()`。
- **图片落盘**：保留原 base64 至确认无误后再清理；迁移脚本按内容哈希去重，避免重复文件。
- **Admin.jsx 重构**：新面板以独立组件接入，现有 tab 逻辑不改，降低回归面。
- **WebXR 兼容性**：仅 Android Chrome；无法在本机全量验证时保持按钮能力检测，失败即回退，不影响演示。
- **限流为单进程内存**：单实例部署可接受；多实例需换 Redis（写入 README 备注）。

---

## 十一、交付物清单

- Phase 0：README 更新 + 一次提交。
- Phase 1：`backend/src/config.js`、`backend/src/middleware/observability.js`、3 个后端测试、2 个前端测试、`deploy/*`、`docker-compose.yml`、`.env.docker.example`、`scripts/check-prod.ps1`、README「部署」章节。
- Phase 2：`models/School.js`、`models/EventLog.js`、`models/Activity.js`、`middleware/school.js`、`routes/schools.js`、`routes/adminStats.js`、`routes/adminContent.js`、`routes/activities.js`、`services/assetStore.js`、`scripts/migrateSchools.js`、`scripts/migrateImages.js`、前端 `SchoolContext.jsx` + 4 个 admin 面板 + 页面适配。
- Phase 3：`services/chestScene.js`、`services/xr.js`、`services/audio.js`、`components/ARXrStage.jsx`、`components/AROverlay.jsx`、`AR.jsx` 与 `ARModelViewer.jsx` 适配、README 平台说明。
