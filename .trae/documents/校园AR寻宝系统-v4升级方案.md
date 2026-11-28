# 校园AR寻宝系统 · v4 升级方案

> 覆盖四个方向：**玩法与留存（A）**、**学校规模化运营（B）**、**工程质量与架构（C）**、**体验多端与 AI 深化（D/E）**。
> 原则：先地基后业务，每期独立可上线、可回滚；不新增 npm 依赖，不打断现有演示链路。

---

## 一、Summary

当前系统已完成上一轮路线图的全部三个 Phase（工程生产化、多校区运营、沉浸式 AR），以及「多学校批量接入 + 平台统一高德 Key」。功能完整、可演示，但存在三类瓶颈：

1. **越加功能越难改**：`Admin.jsx`（38.9KB）与 `AR.jsx`（35.5KB）是两个巨型文件，8 个后台 tab 与整套识别/开箱逻辑耦合在同一文件内。
2. **只能超管手工运营**：学校只能由超管批量导入，没有申请审核、邀请码、校区管理员自助、模板复用、报表导出，无法对外交付给多所学校独立使用。
3. **玩家侧只有「一次性收集」**：缺少剧情主线、实时竞赛、积分消费与分享传播，解锁完即失去回来理由。

本方案分五期推进：

| 期 | 主题 | 一句话目标 |
|---|---|---|
| Phase 0 | 地基清理 | 先把 40+ 未提交改动收进分支，删死代码，降低后续改造噪音 |
| Phase 1 | 工程质量（C） | 拆巨型文件、补 CI 与接口测试、加审计日志与会话安全 |
| Phase 2 | 规模化运营（B） | 从「超管手工」升级为「学校可自助入驻、可独立运营」 |
| Phase 3 | 玩法留存（A） | 主线剧情、实时竞赛、积分商城、分享海报 |
| Phase 4 | 体验多端与 AI（D/E） | 拆包提速、PWA 离线、轻量端，AI 整校内容生成 |

依赖关系：Phase 1 是 Phase 2/3 的前置（后台要按业务域拆成新 tab）；Phase 2 与 Phase 3 可并行；Phase 4 独立。

---

## 二、Current State Analysis

### 2.1 已完成能力（不需重做）

- **AI 叙事**：AI 出题工坊、语义判题、地标角色对话、全链路降级（`services/llm.js`、`aiContent.js`、`aiMock.js`、`answerMatch.js`）。
- **视觉 AR**：MobileNet 端侧识别、多参考图（≤3）、地理围栏、AI 视觉复核、3D 宝箱、WebXR、音效震动、低帧降级。
- **真实地图**：高德 JS API 动态注入、GCJ-02 转换、后台选点、平台统一 Key（JS Key + 安全密钥 + Web 服务 Key）。
- **多校区**：`School` 模型、`X-School-Id` 上下文、三级角色（user/admin/superadmin）、内容迁移脚本、校区内容复制。
- **运营**：`EventLog` 埋点 + 7 天看板、活动（时间窗/倍率/签到/组队/新人）、组队实时位置、CSV 批量导入学校。
- **生产化**：配置校验、安全头、请求日志、限流、健康检查、优雅退出、Docker Compose + Nginx。

### 2.2 规模与结构

| 维度 | 现状 |
|---|---|
| 后端 | 14 个路由文件（1 个未挂载）、15 个服务、10 个模型、7 个测试文件 / 51 用例 |
| 前端 | 11 个页面、19 个组件、8 个服务、5 个样式文件、3 个测试文件 / 12 用例 |
| API | 59 个端点 |
| 构建 | 主 chunk 1.28MB / 1.15MB（gzip 332KB / 200KB），无路由级懒加载 |
| CI | 无（依赖 `scripts/check-prod.ps1` 本地跑） |

### 2.3 关键差距（带证据）

| 方向 | 差距 | 证据 |
|---|---|---|
| C | 后台 8 个 tab、宝藏/任务表单与图片上传、识别测试全部内联 | `frontend/src/pages/Admin.jsx` 39KB，state 15+、handler 20+ |
| C | AR 页承载相机、识别循环、FPS 监控、QR 循环、解锁、3D、XR | `frontend/src/pages/AR.jsx` 35KB，内部函数 13+ |
| C | 死代码：`data/fileDb.js`、`data/memoryDb.js` 零引用；`routes/campus.js` 未在入口挂载 | `backend/src/index.js` L88-100 无 campus |
| C | 调试页直接暴露生产路由；`QRTest.jsx` 无路由残留 | `App.jsx` L98 公开 `/ar-preview` |
| C | 无 API 集成测试、无 CI、无审计日志 | 仅有纯函数测试；无 `.github/` |
| C | JWT 固定 7 天、无刷新/吊销/登出；Socket 排行榜房间无鉴权 | `routes/auth.js` L61/89；`index.js` L112 |
| C | 限流与组队位置为进程内内存，无法多实例 | `utils/rateLimit.js`、`index.js` L106 |
| B | 学校无自助申请/审核/邀请码 | 仅 `POST /schools/import` 超管批量 |
| B | 校区管理员不能维护自己校区的地图/名称 | `routes/schools.js` L321 `requireSuperAdmin` |
| B | 无模板校区、无报表导出、无站内通知 | 无对应模型/路由 |
| A | 无剧情章节、无实时竞赛、无积分消费、无分享 | `Activity.type` 只有 `solo/team` |
| A | 好友接口后端已实现但前端零调用（半成品） | `api.js` L63-64 无调用方 |
| D | 无路由懒加载、无 manualChunks、无 PWA | `App.jsx` 全静态 import |
| E | AI 只能单宝藏生成，无整校批量与进度反馈 | `routes/ai.js` L34 单条 |

### 2.4 存量风险

工作区有 40+ 个未提交文件（大量 `M` 与 `??`），包含上一轮全部成果。**开始任何升级前必须先提交并开分支**，否则新旧改动混杂，回滚成本极高。

---

## 三、Phase 0：地基清理（半天内可完成，无业务变更）

### 3.1 提交与分支

1. 确认后端 `npm test`（51 通过）、前端 `npm test`（12 通过）、`npm run build` 通过。
2. `git checkout -b upgrade/v4`，把当前全部改动做一次语义清晰的提交（建议拆两个：`feat: 多学校批量接入与平台统一地图Key`、`chore: 生产化与多校区收尾`）。
3. 之后每期一个分支合并，保证主干随时可演示。

### 3.2 删除死代码

| 删除 | 原因 |
|---|---|
| `backend/src/data/fileDb.js` | 全项目零引用（早期 JSON 文件存储） |
| `backend/src/data/memoryDb.js` | 全项目零引用（早期内存存储） |
| `backend/src/routes/campus.js` | 未在 `index.js` 挂载 |
| `frontend/src/pages/QRTest.jsx` | 无路由引用 |

保留 `backend/src/models/CampusConfig.js`：`scripts/migrateSchools.js` 仍在读，且作为历史回滚依据；在文件头加 `// LEGACY: 仅迁移脚本使用` 注释。

### 3.3 调试页收口

- `ARPreview` 默认仅开发环境注册：`import.meta.env.DEV ? <Route path="/ar-preview" .../> : null`；若现场演示需要保留，则改为 `isAdminUser(user)` 守卫，不对访客公开。
- 生产构建不再让未登录访客访问该入口。

### 3.4 验收

```bash
cd backend && npm test          # 51 通过，且无 module not found
cd frontend && npm test && npm run build
grep -r "fileDb\|memoryDb\|routes/campus" backend/src   # 应为空
```

---

## 四、Phase 1：工程质量与架构（C）

### 4.1 拆分 `Admin.jsx`

目标：`Admin.jsx` 只保留「角色判断 + 校区切换 + tab 框架 + 共享数据加载」，单文件降到 300 行以内。

新增目录 `frontend/src/pages/admin/`：

| 新文件 | 承接内容 | 依赖 |
|---|---|---|
| `TreasurePanel.jsx` | 宝藏列表、新增/编辑表单、参考图压缩上传、QR 下载 | `treasures`、`loadData` |
| `TaskPanel.jsx` | 任务列表、新增/编辑表单、按宝藏筛选 | `tasks`、`treasures`、`selectedTreasure` |
| `RecognitionTestPanel.jsx` | 识别测试上传、结果列表、`runRecognitionTest` | `landmarkRecognizer` |
| （已有）`stats/ SchoolPanel / ImportPanel / ActivityPanel / AdminAIPanel` | 保持不动，仅调整目录引用 | — |

状态归属原则：

- `treasures / tasks / loading / activeTab / selectedTreasure` 留在 `Admin.jsx`（跨 tab 共享）。
- 表单态（`showTreasureForm / treasureFormData / editingTreasure / showTaskForm / taskFormData / editingTask / testImage / testResults`）全部下移到对应面板内部。
- 图片压缩函数抽到 `frontend/src/utils/image.js`（`compressImage(file, maxSide)`），AR 与后台上传共用。

风险控制：拆分前先用 `browser_use` 录一遍「新增宝藏 → 上传参考图 → 新增任务 → 识别测试」的黄金路径，拆分后逐项回归；先机械搬移（不改逻辑），再在下一期重构内部实现。

### 4.2 拆分 `AR.jsx`

目标：页面只留「模式/阶段编排 + 解锁流程」，识别与相机能力变成可复用 hooks。

新增 `frontend/src/hooks/`：

| Hook | 职责 | 对应现有代码 |
|---|---|---|
| `useCameraStream.js` | `getUserMedia`、超时、`stopTracks`、`cameraReady` | AR.jsx 相机初始化与 `stopTracks` |
| `useFpsMonitor.js` | 帧率采样、`lowMode` 切换、清理 | `startFpsMonitor / stopFpsMonitor` |
| `useLandmarkScanner.js` | 定时截帧、稳定命中（`STABLE_HITS`）、候选排序、AI 复核 | `startLoop / captureFrameForAI` |
| `useQrScanner.js` | jsqr 循环识别 | `startQRLoop` |
| `useGeolocation.js` | 定位与 `coords` 状态（可顺带供 Map 页复用） | AR 内定位 effect |

新增 `frontend/src/components/ar/ARStage.jsx`：承载 `<video>`、识别框、罗盘、状态文案与操作按钮，纯展示 + 回调。

拆分后 `AR.jsx` 负责：`mode`（landmark/qr）、`stage` 状态机（idle→scanning→matched→unlocking→unlocked）、解锁调用、奖励弹窗、XR 入口。

### 4.3 测试体系

**后端接口集成测试（不新增依赖）**

- 新增 `backend/test/http.integration.test.js`：`node:test` + `app.listen(0)` + 内置 `fetch`，直连真实 MongoDB。
- 无 `MONGODB_URI` 时整体 `t.skip('需要 MongoDB')`，保证本地纯函数测试不受影响。
- 首轮覆盖高价值路径：
  1. 未登录访问管理接口 → 401；普通用户 → 403；校区管理员跨校区 → 403。
  2. `POST /schools/import`：成功行 / 重复编码 / 缺坐标 / 管理员登录。
  3. `POST /system/geocode` 未配置 Web 服务 Key → 400 `GEOCODE_NOT_CONFIGURED`。
  4. 活动倍率：`scope`、`audience`、`maxRewardsPerUser` 三条分支。
  5. 统计看板：`schoolId=all` 仅超管可用。

**前端**

- 继续用 `node:test` 测纯函数；新增 `utils/image.js` 的尺寸计算、`utils/poster.js` 的文案排版等可测部分。
- 组件行为不引入 jsdom/vitest，改用 `scripts/smoke-pages.ps1` 配合 `browser_use` 的固定清单（登录、后台四类写操作、AR 降级、地图无 Key 提示）。

### 4.4 CI

新增 `.github/workflows/ci.yml`：

```yaml
name: ci
on: [push, pull_request]
jobs:
  backend:
    runs-on: ubuntu-latest
    services:
      mongo:
        image: mongo:7
        ports: ['27017:27017']
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20, cache: npm, cache-dependency-path: backend/package-lock.json }
      - run: npm ci
        working-directory: backend
      - run: npm test
        working-directory: backend
        env: { MONGODB_URI: 'mongodb://localhost:27017/campus_treasure_ci', JWT_SECRET: 'ci-secret-key-1234567890' }
  frontend:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20, cache: npm, cache-dependency-path: frontend/package-lock.json }
      - run: npm ci
        working-directory: frontend
      - run: npm test
        working-directory: frontend
      - run: npm run build
        working-directory: frontend
```

说明：`services` 与 `setup-node` 是 CI 环境能力，不算项目运行依赖，符合「不新增 npm 依赖」约束。

### 4.5 审计日志

- 新增 `backend/src/models/AdminAuditLog.js`：`actorId / actorName / actorRole / schoolId / action / targetType / targetId / detail(Mixed) / ip / createdAt`，索引 `{ schoolId: 1, createdAt: -1 }`。
- 新增 `backend/src/middleware/audit.js`：`audit(action, targetType)` 包装 `res.json`，状态码 < 400 时异步写库，失败只打日志不影响主流程。
- 挂载范围：宝藏/任务的增删改、校区增删改与导入、活动增删改、超级管理员账号增删改、内容导入与校区复制。
- 查询接口：`GET /api/admin/audit?days=7&schoolId=`（超管跨校，校区管理员限本校）。
- 前端：`StatsPanel` 增加「操作记录」子区（时间、操作人、动作、对象），支持按天筛选。

### 4.6 会话与实时安全

- `User` 增 `tokenVersion: { type: Number, default: 0 }`；JWT 载荷加 `v`；`auth` / `optionalAuth` 校验版本不一致即 401。
- 新增 `POST /api/auth/logout`：`tokenVersion += 1`，实现服务端吊销（多端同时失效，符合校园场景）。
- 新增 `POST /api/auth/refresh`：剩余有效期 < 1 天时续签 7 天。
- Socket：`join_leaderboard` 改为必须携带 token，校验通过后加入 `leaderboard:{schoolId}` 房间，广播按校区分发；`team:join` 已鉴权，保持。
- 前端：新增 `api.auth.logout()`；`api` 层统一处理 401 → 清除本地 token 并跳登录；`Profile` 现有「退出登录」按钮（仅在本地清除 token）改为先调 `/auth/logout` 再清除。

### 4.7 明确暂不做

- **Redis 化**（限流、组队位置）：仅单实例部署时无问题，多实例前再引入，避免提前增加运维复杂度。
- **TypeScript 全量迁移**：成本大于收益；Phase 1 仅对新文件使用 JSDoc 类型注释。

### 4.8 验收

```bash
cd backend && npm test                  # 原 51 + 新增集成用例全过
cd frontend && npm test && npm run build
# CI：推送后 GitHub Actions 两个 job 全绿
```

手工：拆分后黄金路径无回归；退出登录后旧 token 立即失效；后台操作记录能查到刚才的编辑。

---

## 五、Phase 2：学校规模化运营（B）

目标：把系统从「超管手工维护」变成「学校可申请、可自助、可复制」的多校 SaaS。

### 5.1 学校自助申请与审核

**模型** `backend/src/models/SchoolApplication.js`

| 字段 | 说明 |
|---|---|
| `name / code / address` | 学校基本信息（code 校验同批量导入） |
| `contactName / contactPhone / contactEmail` | 联系人 |
| `expectedUsers` | 预计人数（用于运营判断） |
| `status` | `pending / approved / rejected` |
| `reviewerId / reviewNote / reviewedAt` | 审核信息 |
| `createdSchoolId` | 通过后关联的校区 |
| `createdAt` | 提交时间 |

**接口**

| 接口 | 权限 | 说明 |
|---|---|---|
| `POST /api/schools/apply` | 公开 | 限流 5 次/小时/IP；code 重复直接 409 |
| `GET /api/schools/applications` | 超管 | 支持 `status` 过滤 |
| `POST /api/schools/applications/:id/approve` | 超管 | 复用导入逻辑建校 + 建管理员，返回一次性初始密码 |
| `POST /api/schools/applications/:id/reject` | 超管 | 记录审核备注 |

**界面**

- 登录页底部「申请开通学校」→ `/apply` 申请表单 → 提交成功页（展示受理编号）。
- 后台新增 `ApplicationsPanel`（仅超管可见）：待审列表、通过/驳回、通过后弹窗展示账号密码（可复制，仅此一次）。

**取舍**：当前无邮件/短信服务，审核结果不主动推送，由超管线下告知；不引入第三方邮件 SDK。

### 5.2 邀请码注册

- `School` 增 `inviteCode`（6-8 位大写字母数字，唯一，可重置）。
- 注册页增加「学校邀请码（选填）」：填写并命中则强制绑定该校区；不填走现有逻辑（默认校区/下拉选择）。
- 后台校区列表行内展示邀请码，支持一键复制与重置（重置需确认）。

### 5.3 校区管理员自助

调整 `PUT /api/schools/:id` 权限：

| 角色 | 允许字段 |
|---|---|
| 超管 | 全部 |
| 校区管理员（`id === user.schoolId`） | `name / address / center / zoom` |
| 其他 | 403 |

配套：

- `Admin.jsx` 的「校区管理」tab 对校区管理员开放，`SchoolPanel` 只渲染自己的校区，隐藏超管专属区（平台 Key、批量导入、超管账号、删除校区）。
- `SchoolPanel` 当前会调用 `api.admins.list()`（超管接口），需按角色跳过，避免 403 弹错。

### 5.4 模板校区与一键克隆

- `School` 增 `isTemplate: Boolean`（仅超管可标记）。
- 把 `routes/adminContent.js` 的 `copy-content` 逻辑抽成 `services/copySchoolContent.js`，供三处复用：校区复制、新建校区时克隆、批量导入按模板初始化。
- 新建校区表单增加「从模板校区复制内容」下拉（列出 `isTemplate` 校区）；批量导入 CSV 增加可选列 `templateCode`。
- 复制范围保持现状：宝藏（含参考图 URL）+ 任务；不含用户与活动记录。

### 5.5 报表导出

- 新增 `GET /api/admin/export?type=users|events|leaderboard&days=&schoolId=&format=csv`。
- 后端直接拼 CSV（带 BOM，复用前端同款转义规则），`Content-Disposition` 触发下载；`events` 限制 `days ≤ 90`，单次最大 5 万行。
- 前端：`StatsPanel` 与 `SchoolPanel` 增加「导出」按钮，用 `fetch` + blob 下载。

### 5.6 站内通知

- 模型 `Notification`：`schoolId / title / content / type(system|activity) / link / createdBy / createdAt / readBy[]`。
- 接口：`GET /api/notifications`（本人，含未读数）、`POST /api/notifications/:id/read`、管理员 `POST /api/notifications`（发本校）。
- 活动创建时勾选「同步发布通知」，自动写入一条 `type: activity` 通知。
- 前端：`NavBar` 右上角铃铛 + 未读红点；`/notifications` 页面（列表、标记已读、跳转活动/章节）。

### 5.7 验收

- 用两个新学校走通：申请 → 审核通过 → 用返回账号登录 → 维护自己校区地址 → 生成邀请码 → 新用户凭码注册自动归校。
- 校区管理员访问其他校区接口全部 403；看不到平台 Key 与批量导入。
- 模板克隆后，目标校区的宝藏/任务数量与源一致，参考图可正常加载。
- 导出 CSV 用 Excel 打开无乱码；事件导出与看板数字一致。

---

## 六、Phase 3：玩法与留存（A）

### 6.1 剧情章节（主线）

**模型** `Chapter`：`schoolId / title / summary / order / treasureIds[] / coverImage / storyIntro / storyOutro / requiredChapterId / isActive`。

- 进度不新增用户字段：由 `User.unlockedTreasures` 与 `chapter.treasureIds` 求交集计算完成度。
- 接口：`GET /api/chapters`（玩家，返回章节 + 个人进度 + 是否解锁）、管理员 CRUD（`requireAdmin + requireSchool`）。
- 前端：首页「主线剧情」卡片 → `/chapters` 页面（章节时间线、进度环、进入 AR/任务）；完成后播放 `storyOutro`。
- 后台：新增「剧情章节」tab（选宝藏、拖拽排序、填写文案）。

### 6.2 多人实时竞赛

- `Activity.type` 增加 `'race'`；沿用 `teamSize`，新增 `raceDuration`（可选）。
- Socket：新增 `activity:join`（鉴权 + 校验校区），服务端按 `activity:{id}` 房间广播 `activity:progress`（各队解锁数、积分、剩余时间）。
- 结算：`GET /api/activities/:id/result` 按队伍聚合。**不改 `EventLog` 表结构**：用 `userId → Team.members` 映射后再聚合，避免历史数据迁移。
- 前端：`Map` 页竞赛模式面板（队伍进度条、实时排名、倒计时）；活动结束展示结算弹窗。

### 6.3 积分商城

**模型**

- `ShopItem`：`schoolId / name / description / image / cost / stock / limitPerUser / isActive`。
- `Redemption`：`schoolId / userId / itemId / cost / status(pending|fulfilled|rejected) / createdAt`。

**接口**

| 接口 | 说明 |
|---|---|
| `GET /api/shop/items` | 本校上架商品（含个人已兑数量） |
| `POST /api/shop/redeem` | 原子扣分：`User.findOneAndUpdate({ _id, points: { $gte: cost } }, { $inc: { points: -cost } })`，失败返回 `INSUFFICIENT_POINTS`；同时扣库存 |
| 管理员 CRUD + `POST /api/redemptions/:id/fulfill|reject` | 驳回时返还积分与库存 |

- 防刷：同一商品 `limitPerUser`（0 不限）；兑换写 `EventLog`（`type: 'redeem'`，需扩展 enum）。
- 前端：`/shop` 页面（商品卡、积分余额、兑换确认）、`Profile` 增加「我的兑换」；后台新增「商城」tab。

### 6.4 分享海报

- 新增 `components/SharePoster.jsx` + `utils/poster.js`：用 Canvas 2D 绘制校名、昵称、积分、解锁数、代表成就、二维码（`qrcode.react` 生成 dataURL）。
- 入口：Home 进度卡、Profile 成绩区、`RewardModal` 解锁成功页。
- 输出 1080×1440 PNG，支持下载与长按保存（移动端）。
- 不新增依赖。

### 6.5 成就扩展

在 `backend/src/utils/achievements.js` 增加四类（优先用现有字段推导，避免迁移）：

| 类型 | 判定来源 |
|---|---|
| 章节类 | 章节进度 100% / 首章完成 |
| 活动类 | `EventLog` 中该用户 `checkin` / `race` 参与次数 |
| 社交类 | `User.friends.length`、所在队伍数 |
| 消费类 | `Redemption` 成功次数 |

同时把已实现但前端未接入的**好友功能**补上：`Profile` 增加好友列表、从排行榜加好友；或明确下线该半成品（推荐先接入，成本低）。

### 6.6 验收

- 新建 3 章剧情，解锁顺序正确，完成首章弹出剧情结尾。
- 两个账号组两队参加竞赛，A 队解锁时 B 队页面 2 秒内看到进度变化；结算排名正确。
- 商城兑换：余额不足被拒；成功扣分扣库存；驳回后积分返还且只能返一次。
- 海报在手机与桌面均能生成并下载，内容与实际数据一致。

---

## 七、Phase 4：体验、多端与 AI（D/E）

### 7.1 首屏拆包与懒加载

- `App.jsx` 路由级 `React.lazy` + `Suspense`（AR、Admin、Shop、Chapters 优先懒加载）。
- `vite.config.js` 增加 `build.rollupOptions.output.manualChunks`：`react`、`three`、`@tensorflow`、`socket.io-client`、`qrcode` 各自成块。
- 目标：首屏 JS gzip ≤ 250KB；AR 相关块仅在进入 `/ar` 时加载。

### 7.2 PWA 与离线

- 新增 `public/manifest.webmanifest` 与手写 `public/sw.js`：
  - 预缓存应用壳与 `models/`、`landmarks/`；
  - 导航请求 network-first + 离线 fallback；
  - `/uploads`、`/api` 不做缓存（避免脏数据）。
- `main.jsx` 仅在 `production` 注册 SW；提供「有新版本，点击刷新」提示。
- 说明：AR 摄像头与 WebXR 依赖安全上下文，离线仅保证地图/任务/排行壳可打开，AI 自动降级到本地模板。

### 7.3 图片与静态资源

- Nginx 对 `/uploads` 与 `assets` 增加 `expires 30d` + `immutable`（后端已设 7d）。
- 前端上传统一走 `utils/image.js` 压缩（后台参考图、活动封面、商城图共用）。

### 7.4 轻量端边界

- **轻量 H5**：复用现有响应式；在无摄像头设备隐藏 AR 主入口（已有降级，补首页入口判断）。
- **小程序（探索项，不进 v4 硬指标）**：单独 Taro 工程，功能边界 = 地图 + 任务 + 排行 + 我的，不含 AR 识别与 WebXR；复用同一套后端 API 与 `X-School-Id`。需评估审核与域名备案成本后再启动。

### 7.5 AI 整校内容生成

- 新增 `POST /api/ai/generate-school`：入参 `{ schoolId, overwrite }`，遍历本校未生成或指定宝藏，串行调用现有 `generateDraft + applyDraft`。
- 进度反馈：内存 job + SSE（`res.write`），不引入队列；断线重连返回当前进度。
- 后台 AI 工坊增加「整校生成」按钮、进度条、逐条结果（成功/跳过/失败原因）。
- 成本控制：单次最多 50 处地标；沿用现有 AI 限流器；无 Key 时走 mock 并提示。

### 7.6 验收

- `npm run build` 后首屏 chunk 达标，`/ar` 块独立。
- 断网刷新能打开壳页面并显示离线提示。
- 整校生成 10 处地标，进度条实时推进，完成后宝藏题库完整可答。

---

## 八、数据模型变更汇总

| 集合 | 变更 | 期 |
|---|---|---|
| `User` | 新增 `tokenVersion` | 1 |
| `AdminAuditLog` | 新增 | 1 |
| `School` | 新增 `inviteCode`、`isTemplate` | 2 |
| `SchoolApplication` | 新增 | 2 |
| `Notification` | 新增 | 2 |
| `Activity` | `type` 枚举增加 `race`；新增 `raceDuration` | 3 |
| `ShopItem` / `Redemption` | 新增 | 3 |
| `Chapter` | 新增 | 3 |
| `EventLog` | `type` 枚举增加 `redeem`（可选 `race`） | 3 |

所有新增字段均有默认值或为空，**不需要数据迁移脚本**；仅 `School.inviteCode` 需为存量校区一次性生成（`scripts/backfillInviteCodes.js`，幂等）。

## 九、接口变更汇总

| 接口 | 变更 | 期 |
|---|---|---|
| `POST /api/auth/logout`、`/refresh` | 新增 | 1 |
| `GET /api/admin/audit` | 新增 | 1 |
| `POST /api/schools/apply`、`GET /api/schools/applications`、`.../approve`、`.../reject` | 新增 | 2 |
| `PUT /api/schools/:id` | 权限放宽到本校管理员（限定字段） | 2 |
| `GET /api/admin/export` | 新增 | 2 |
| `GET/POST /api/notifications`、`/:id/read` | 新增 | 2 |
| `GET /api/chapters` + 管理员 CRUD | 新增 | 3 |
| `GET /api/activities/:id/result` | 新增 | 3 |
| `GET /api/shop/items`、`POST /api/shop/redeem`、兑换审核 | 新增 | 3 |
| `POST /api/ai/generate-school` | 新增 | 4 |

## 十、风险与回滚

| 风险 | 影响 | 应对 |
|---|---|---|
| 拆分 `Admin.jsx` / `AR.jsx` 引入回归 | 后台无法编辑、AR 无法识别 | 先机械搬移不改逻辑；拆分前后各跑一遍黄金路径清单；每步单独提交 |
| 集成测试依赖 MongoDB | CI 不稳 | 用 GitHub Actions `services: mongo`；本地无库时 `skip` 而非 fail |
| 校区管理员权限放宽 | 越权改他人校区 | 单元测试覆盖「跨校区 403 + 只允许四个字段」；`audit` 记录每次变更 |
| 积分商城并发扣分 | 负积分/超卖 | `findOneAndUpdate` 条件更新 + 库存条件更新；兑换幂等键（用户+商品+时间窗） |
| 竞赛广播放大 | Socket 压力 | 按活动房间 + 500ms 节流聚合广播，不逐事件推送 |
| PWA 缓存旧版本 | 用户看到旧页面 | 版本号写入 sw，`skipWaiting` + 提示刷新；`/api` 不缓存 |
| 自助申请被滥用 | 垃圾申请 | 公开接口限流 + 同 IP/同 code 去重 + 超管一键驳回 |
| 整校 AI 生成成本 | 费用不可控 | 单次上限 50 条、串行、限流、无 Key 走 mock |

**回滚原则**：每期独立分支；新增集合与字段均为可选，回滚只回代码不删数据；涉及权限与扣分的改动必须带开关（环境变量 `FEATURE_SHOP=0` 可关闭入口）。

## 十一、Assumptions & Decisions

| 决策 | 内容 | 理由 |
|---|---|---|
| 推进顺序 | 0 → 1 → 2 → 3 → 4 | 先拆结构再堆业务，否则后台会继续膨胀 |
| 新增依赖 | 运行期零新增（CI 环境能力除外） | 延续现有「极简依赖」原则 |
| 数据隔离 | 继续单库 + `schoolId` 逻辑隔离 | 拆库成本高，当前规模不需要 |
| 鉴权模型 | JWT + `tokenVersion` 吊销，不做 Redis 会话 | 单实例足够，避免额外运维 |
| 商城边界 | 只做积分兑换与人工发货，不接支付 | 校园场景线下发奖，避免支付合规 |
| 小程序 | 列为探索项，不承诺 | 审核/备案/AR 能力限制大 |
| TypeScript | 不迁移，新文件用 JSDoc | 成本大于收益 |
| 自建邮件 | 不做，审核结果线下告知 | 无邮件基础设施 |

## 十二、不在本范围

- 多租户独立数据库、跨校联邦排行榜。
- 支付、优惠券、真实物流。
- 原生 App 与小程序正式上线。
- 全量 TypeScript 迁移、微服务拆分、Kubernetes 编排。
- 公网部署与域名备案（部署物已在 `deploy/`，实际上线另议）。

## 十三、建议的落地检查点

| 检查点 | 命令/操作 | 通过标准 |
|---|---|---|
| 每期开始前 | `git status` 干净、分支基于 `main` | 无混杂改动 |
| 每期结束 | `backend npm test`、`frontend npm test`、`npm run build` | 全绿 |
| Phase 1 后 | 推送触发 CI | 两个 job 绿 |
| Phase 2 后 | 双校走通申请→邀请码注册→自助编辑 | 越权全部 403 |
| Phase 3 后 | 双人组队竞赛 + 商城兑换 | 实时进度 2 秒内、积分账实相符 |
| Phase 4 后 | Lighthouse 移动端 | 性能 ≥ 85，首屏 gzip ≤ 250KB |
