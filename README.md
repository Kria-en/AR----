# 校园 AR 寻宝 · AI 原生叙事版

> 每块校园地标都有自己的 AI 化身：它给你出题、陪你讲校史、听得懂你的答案。
> AR 识别是入口，AI 角色是主持人。

一个面向校园场景的 Web AR 寻宝游戏：玩家用摄像头对准地标即可识别并解锁宝藏，
命中后与地标专属的 AI 角色对话，完成由 AI 生成、AI 判题的任务，收集故事碎片、成就与积分。

**双 AI 架构**：端侧视觉识别（TensorFlow.js / MobileNet，离线、隐私）+ 云侧语言模型
（OpenAI 兼容接口，负责生成内容、语义判题、角色对话）；模型不可用时自动降级到本地预置内容，
演示不会中断。

---

## 一、亮点

| 能力 | 说明 |
|------|------|
| 视觉地标识别 | 浏览器本地跑 MobileNet 提取特征，余弦相似度检索；不依赖云端、不上传照片 |
| AI 出题助手 | 管理员选一处地标，一键生成「故事碎片 + 3 道题（选择/填空/发现）」，可编辑后入库；也支持整校批量生成与实时进度 |
| AI 语义判题 | 填空/发现题由 LLM 判断语义等价（同义改写、错别字、中文数字都算对），置信度不足自动回退规则判题 |
| AI 寻宝向导 | 每处地标一个角色，按人格与玩家进度对话、给渐进提示；有定位时显示距离与方位，并可一键跳转高德步行导航；支持浏览器语音朗读 |
| 3D 开箱 | three.js 加载 GLB 宝箱，开盖动画 + 光柱 + 粒子；加载失败回退程序化水晶 |
| 实时排行与成就 | Socket.io 广播排行榜刷新；6 类成就按解锁/答题/积分/剧情/社交自动判定 |
| 站内通知与聊天 | 管理员发布通知并查看已读人数；用户未读角标、全部已读；好友申请与通过后，支持校园广场和一对一亮聊，Socket 实时收发 |
| 降级策略 | 无 Key、超时、JSON 不合法、低置信度都有确定性兜底，保证演示可跑 |

## 二、快速开始

### 环境要求

- Node.js >= 18（推荐 20+）
- MongoDB >= 4.0（默认 `mongodb://localhost:27017/campus_treasure`）

### 一键启动（推荐）

```powershell
# 默认 HTTP；手机局域网演示加 -Https
.\scripts\start-dev.ps1
```

脚本会检查 MongoDB、启动后端（3000）、写入演示数据、启动前端（5174）。

### 手动启动

```bash
cd backend
npm install
npm start          # http://localhost:3000

cd frontend
npm install
npm run dev        # http://localhost:5174
```

首次使用或重置数据：

```bash
cd backend
npm run seed                    # 写入 AI 人格与演示账号（幂等）
npm run seed -- --offline       # 额外生成 AI 题目，供断网演示
npm run seed:jxau               # 写入江西农业大学（东区）完整演示内容（幂等）
node scripts/initDb.js          # 重置为 5 个示例宝藏 + 3 道示例题
```

### 东区演示内容

`npm run seed:jxau` 会为「江西农业大学（东区）」写入一套可直接演示的内容（按 markerId / 名称幂等更新）：

- 5 个宝藏点：农大先贤雕像、东区图书馆、樱花大道、东区综合楼、东区体育馆（含真实校区中心坐标、识别阈值与参考图）；
- 15 道任务：每点 3 题，混合人工题与 `source: ai` 的语义判题示例；
- 3 章主线剧情：百廿农大、耕读传家、强农兴农；
- 12 件商城商品：文创、优惠券、餐饮、服务、虚拟权益；
- 4 个活动：东区寻宝周、新生第一课、香樟杯定向赛、寝室耕读挑战。

### 演示账号

| 角色 | 账号 | 密码 |
|------|------|------|
| 演示玩家 | `demo` | `demo123` |
| 管理员 | `admin` | `admin123` |

## 三、目录结构

```
├── backend/
│   ├── src/
│   │   ├── middleware/auth.js      # 统一鉴权 + 角色校验 + token 版本吊销
│   │   ├── middleware/audit.js     # 管理员写操作审计
│   │   ├── middleware/school.js    # 校区上下文（X-School-Id 解析）
│   │   ├── models/School.js        # 校区（中心/缩放/高德 Key）
│   │   ├── models/EventLog.js      # 解锁/答题事件埋点
│   │   ├── models/Activity.js      # 校区活动与积分倍率
│   │   ├── services/llm.js          # OpenAI 兼容客户端（超时/重试/JSON 解析）
│   │   ├── services/prompts.js      # 生成/判题/对话/视觉提示词
│   │   ├── services/aiContent.js    # 编排与降级
│   │   ├── services/aiMock.js       # 本地预置内容（离线兜底）
│   │   ├── services/answerMatch.js  # 规则判题（中文数字归一化）
│   │   ├── services/assetStore.js   # 地标图片落盘与去重
│   │   ├── routes/ai.js             # /api/ai/*
│   │   ├── routes/schools.js        # /api/schools/*
│   │   ├── routes/activities.js     # /api/activities/*
│   │   ├── routes/adminStats.js     # /api/admin/stats
│   │   ├── routes/adminContent.js   # 批量导入 / 跨校区复制
│   │   └── routes/...               # auth/users/treasures/tasks/leaderboard
│   ├── scripts/seedDemo.js          # 演示数据
│   ├── scripts/migrateSchools.js    # 多校区迁移（幂等）
│   ├── scripts/migrateImages.js     # 地标图资产化（幂等）
│   ├── scripts/smoke-ai.js          # 接口冒烟
│   └── test/ai.test.js              # 单元测试（node --test）
├── frontend/
│   ├── src/
│   │   ├── components/AIGuide.jsx   # AI 向导抽屉（Portal + 打字机 + TTS）
│   │   ├── components/AdminAIPanel.jsx # AI 出题助手
│   │   ├── components/CampusMap.jsx # 高德真实校园地图
│   │   ├── components/ar/ARStage.jsx # AR 舞台（画面/识别框/罗盘/操作）
│   │   ├── hooks/                   # 相机、帧率、识别、二维码、定位
│   │   ├── pages/admin/             # 宝藏/任务/识别测试面板
│   │   ├── components/AMapPicker.jsx # 后台地图选点
│   │   ├── components/admin/         # 校区/看板/导入/活动面板
│   │   ├── context/SchoolContext.jsx # 多校区上下文（X-School-Id）
│   │   ├── services/landmarkRecognizer.js # 端侧识别（多参考图）
│   │   ├── services/chestScene.js   # 3D 宝箱场景（叠加/WebXR 共用）
│   │   ├── services/xr.js           # WebXR 能力检测与会话
│   │   ├── services/audio.js        # WebAudio 合成音效与静音
│   │   ├── services/coord.js        # WGS-84 ↔ GCJ-02 坐标转换
│   │   ├── services/amap.js         # 高德 JS API 动态加载
│   │   └── pages/                   # 首页/地图/AR/任务/排行/我的/后台
│   └── public/
│       ├── landmarks/               # 地标参考图
│       └── models/                  # 本地 MobileNet 权重 + 宝箱 GLB
├── docs/demo-script.md              # 3 分钟演示脚本
└── scripts/start-dev.ps1            # 一键启动
```

## 四、AI 配置

Key 只放在后端 `backend/.env`（参考 `backend/.env.example`）：

```env
# 任选一个 OpenAI 兼容服务
AI_BASE_URL=https://api.deepseek.com/v1
AI_API_KEY=
AI_MODEL=deepseek-chat

# 可选：视觉模型，用于 /api/ai/identify（当前仅后端接口，未接入界面）
AI_VISION_MODEL=

# 1 = 强制本地预置内容（现场断网演示）
AI_MOCK=0
AI_TIMEOUT_MS=20000
```

可用供应商示例：

| 供应商 | AI_BASE_URL | AI_MODEL |
|--------|-------------|----------|
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-chat` |
| 火山方舟（豆包） | `https://ark.cn-beijing.volces.com/api/v3` | 控制台的接入点 ID |
| 通义千问 | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-plus` |

未配置 Key 时自动进入本地模板模式：生成使用本地模板，判题与对话使用预置内容，
后台「AI 出题」会显示「本地模板」徽章。

## 五、接口

### AI

| 接口 | 方法 | 权限 | 说明 |
|------|------|------|------|
| `/api/ai/status` | GET | 登录 | 返回 `{configured, mock, model, vision}` |
| `/api/ai/generate` | POST | 管理员 | 入参 `{treasureId}`，返回可编辑草稿 |
| `/api/ai/apply` | POST | 管理员 | 入参 `{treasureId, draft}`，写入故事碎片并替换 AI 题目 |
| `/api/ai/guide` | POST | 登录 | 入参 `{treasureId, question, history}`，返回角色回复 |
| `/api/ai/identify` | POST | 登录 | 入参 `{image, candidates}`，需配置视觉模型，否则 501 |
| `/api/ai/generate-school` | POST | 管理员 | 整校批量生成（单次最多 50 处地标，可 `overwrite`），返回 `jobId` |
| `/api/ai/generate-school/:jobId/stream` | GET | 管理员 | SSE 进度流，任务结束后自动关闭 |

### 校区与运营

| 接口 | 方法 | 权限 | 说明 |
|------|------|------|------|
| `/api/schools` | GET | 公开 | 启用校区列表（含高德 Key）；管理员可加 `?all=1` 查看停用校区 |
| `/api/schools` | POST | 超管 | 新增校区（可带 `templateId` 一键克隆模板内容） |
| `/api/schools/:id` | PUT / DELETE | 管理员 | 更新；超管全字段，校区管理员仅名称/地址/中心/缩放；删除仅超管 |
| `/api/schools/apply` | POST | 公开 | 学校自助入驻申请（限流 5 次/小时/IP） |
| `/api/schools/applications` | GET | 超管 | 入驻申请列表，支持 `?status=pending|approved|rejected` |
| `/api/schools/applications/:id/approve` | POST | 超管 | 审核通过：建校区 + 管理员，返回一次性初始密码 |
| `/api/schools/applications/:id/reject` | POST | 超管 | 驳回并记录审核备注 |
| `/api/schools/:id/invite-code/reset` | POST | 管理员 | 重置学校邀请码（超管任意校区，校区管理员限本校） |
| `/api/users/me/school` | PUT | 登录 | 切换所属校区 |
| `/api/activities/active` | GET | 公开 | 当前校区进行中的活动 |
| `/api/activities` | GET / POST / PUT / DELETE | 管理员 | 活动配置（时间窗 + 积分倍率，`type=solo|team|race`）；创建时可传 `notify` 同步站内通知 |
| `/api/activities/:id/result` | GET | 登录 | 实时竞赛结算：按队伍聚合解锁数、积分与名次 |
| `/api/chapters` | GET | 登录 | 主线章节时间线（含个人进度与解锁状态） |
| `/api/chapters/manage` | GET | 管理员 | 含停用章节的完整列表 |
| `/api/chapters`、`/api/chapters/:id` | POST / PUT / DELETE | 管理员 | 章节增删改（宝藏归属校验、前置章节） |
| `/api/shop/items` | GET | 登录 | 本校上架商品（含个人已兑数量与剩余限兑） |
| `/api/shop/redeem` | POST | 登录 | 原子扣分扣库存兑换（需传当前定位，位于所浏览校区范围内才可兑换） |
| `/api/shop/redemptions` | GET | 登录 | 我的兑换记录 |
| `/api/shop/items/admin` | GET | 管理员 | 含下架商品的完整列表 |
| `/api/shop/items`、`/api/shop/items/:id` | POST / PUT / DELETE | 管理员 | 商品增删改 |
| `/api/shop/redemptions/admin` | GET | 管理员 | 本校兑换记录（待核销优先） |
| `/api/shop/redemptions/:id/fulfill\|reject` | POST | 管理员 | 核销发放 / 驳回并返还积分与库存 |
| `/api/admin/stats` | GET | 管理员 | 运营看板，支持 `?days=7&schoolId=all` |
| `/api/admin/export` | GET | 管理员 | CSV 报表导出：`?type=users|events|leaderboard&days=&schoolId=` |
| `/api/admin/import/preview`、`/api/admin/import` | POST | 管理员 | JSON 批量导入预览 / 执行（`mode=upsert|create`） |
| `/api/admin/schools/:sourceId/copy-content` | POST | 超管 | 把源校区宝藏与任务复制到目标校区 |

> 业务接口统一通过请求头 `X-School-Id` 指定校区；注册时使用 body 中的 `schoolId` 或 `inviteCode`。

### 其他

| 接口 | 方法 | 说明 |
|------|------|------|
| `/api/auth/register`、`/api/auth/login` | POST | 注册 / 登录 |
| `/api/auth/logout` | POST | 登出并吊销当前账号的全部 token（`tokenVersion` 自增） |
| `/api/auth/refresh` | POST | 剩余有效期不足 1 天时续签 |
| `/api/admin/audit` | GET | 管理员操作记录（超管跨校，校区管理员限本校） |
| `/api/notifications` | GET / POST | 登录 / 管理员 | 本人通知列表（含未读数；个人提醒仅接收人可见）/ 管理员发布本校通知（在线用户实时推送） |
| `/api/notifications/read-all` | POST | 登录 | 全部标记已读 |
| `/api/notifications/:id/read` | POST | 登录 | 标记单条通知已读 |
| `/api/notifications/admin` | GET | 管理员 | 已发布通知列表与已读人数 |
| `/api/notifications/:id` | DELETE | 管理员 | 撤回通知 |
| `/api/friends` | GET | 登录 | 好友列表 |
| `/api/friends/requests` | GET / POST | 登录 | 收到的/发出的好友申请 / 发送好友申请 |
| `/api/friends/requests/:id/accept`、`/reject` | POST | 登录 | 接受 / 拒绝好友申请 |
| `/api/friends/:friendId` | DELETE | 登录 | 删除好友（双方解除） |
| `/api/memories?treasureId=` | GET / POST | 登录 | 查看 / 上传某宝藏点的回忆照片 |
| `/api/memories/:id` | DELETE | 登录 | 删除本人的回忆照片 |
| `/api/chat/conversations` | GET | 登录 | 我的会话列表（末条消息、未读数） |
| `/api/chat/group` | GET | 登录 | 获取/创建校区广场群聊 |
| `/api/chat/direct` | POST | 登录 | 创建/获取与好友的私聊（非好友返回 403） |
| `/api/chat/contacts` | GET | 登录 | 我的好友列表（仅好友可发起私聊） |
| `/api/chat/conversations/:id/messages` | GET / POST | 登录 | 拉取历史（自动已读）/ 发送消息 |
| `/api/chat/conversations/:id/read` | POST | 登录 | 标记会话已读 |
| `/api/users/me`、`/api/users/me/achievements` | GET | 当前用户 / 成就进度 |
| `/api/treasures` | GET | 宝藏列表（不含参考图） |
| `/api/treasures/landmarks` | GET | AR 用：含参考图、阈值、坐标、AI 人格 |
| `/api/treasures/:id/unlock` | POST | 解锁（可带 `{lat,lng}` 做距离校验） |
| `/api/tasks/:id/answer` | POST | 答题；返回 `feedback`、`judgedBy`、`explanation` |
| `/api/leaderboard`、`/api/leaderboard/rank` | GET | 排行榜 / 个人排名 |

> 宝藏与任务的创建/修改/删除均要求管理员权限；普通用户调用返回 403。

## 六、关键实现

### 真实校园地图（高德）

- 使用高德 JS API 2.0，运行时动态注入脚本，不新增 npm 依赖；
- 采用**平台统一 Key**：前端 JS Key（Web端 JS API）与后端 Web 服务 Key 各一个，在后台「校区管理」配置一次，全部学校共用，学校管理员无需申请；
- 申请 JS Key 时，需把 `localhost` 与部署域名加入域名白名单；缺少安全密钥会报 `INVALID_USER_SCODE`；
- 地址转坐标由后端使用 Web 服务 Key 调用高德 REST 完成，Key 不下发前端；
- 系统内坐标统一为 **GCJ-02（高德坐标系）**；浏览器 GPS 为 WGS-84，前端经 `services/coord.js` 转换后再展示、比较与上报；
- 未配置 Key 时地图页保留宝藏列表与定位，仅显示配置提示，不白屏。

### 批量接入学校

在「后台管理 → 校区管理 → 批量导入」上传 CSV，可一次创建学校、定位与管理员：

- 列：`name,code,address,lat,lng,zoom,adminUsername,adminNickname,adminPassword,templateCode`；
- `name`、`code` 必填；`address` 与 `lat/lng` 至少填一组；
- `templateCode` 选填，指定已标记为模板的校区编码，建校后自动复制其宝藏与任务；
- 有地址但没有坐标时，后端自动地理编码；地理编码失败的行会在结果中标记，不影响其他行；
- 管理员账号可留空，系统按学校编码自动生成；初始密码只在导入结果中展示一次，请及时复制或导出；
- 单次最多 200 所学校，按行独立成功/失败，导入完成会刷新校区列表。

### 学校自助入驻与邀请码

- 登录页「申请开通学校」→ `/apply` 公开表单，提交后获得受理编号；
- 超管在「后台管理 → 入驻申请」审核：通过时自动建校区、地理编码、生成管理员账号，初始密码仅展示一次；
- 每个校区有 6-8 位邀请码；学生注册时填写邀请码即自动归入对应学校，校区管理员可重置邀请码；
- 校区管理员可在「校区管理」维护自己校区的名称、地址、中心与缩放，看不到平台 Key、批量导入与超级管理员配置；
- 导出：看板支持按事件/用户/排行榜导出 CSV（带 BOM，Excel 打开无乱码），校区管理可直接导出用户报表。

### 多校区与迁移

- 单实例多校区：`Treasure / Task / User / Activity` 均带 `schoolId`，业务接口按请求头 `X-School-Id` 过滤；未携带时回退到用户归属校区或默认校区。
- 管理员可跨校区管理；普通用户只看到当前校区的宝藏、任务与排行榜，积分与成就保持全局累计。
- 旧数据升级（先备份）：

```bash
mongodump --uri="<MONGODB_URI>" --out=backup
cd backend
npm run migrate:schools   # 旧校园配置转为默认校区，并回填所有 schoolId
npm run migrate:images    # base64 地标图落盘到 backend/uploads/，接口体积从 MB 降到 KB
```

- 两个脚本均幂等，可重复执行；`CampusConfig` 集合保留不删，便于回滚。

### 地标识别

参考图与摄像头画面都经 MobileNet 编码为特征向量，做 L2 归一化后用余弦相似度检索：

- 每 700ms 采样一帧，中心裁剪 224×224；
- 连续 2 帧命中同一宝藏才确认，避免误判；
- 每个宝藏最多 3 张参考图，分别取最高分后全局排序；`recognitionThreshold` 默认 0.72，参考向量缓存于 localStorage；
- 结合地理围栏 `recognitionRadius`（默认 150m）：仅有围栏内地标参与匹配，无定位时降级为全量图像识别；
- 稳定命中后可调用 `POST /api/ai/identify` 做视觉复核（需配置视觉模型），失败或超时静默回退本地结果；
- 模型优先加载本地 `/models/mobilenet-v2-1.0`，失败回退 CDN。

### 沉浸式 AR

- 3D 宝箱场景抽到 `services/chestScene.js`，普通叠加模式与 WebXR 模式共用同一套宝箱/开箱动画；
- 设备支持 `immersive-ar`（Android Chrome + ARCore）时，解锁后可点击「进入真 AR」：寻找平面放置宝箱，再次点击开箱，退出后回到普通模式；
- iOS Safari 与桌面不支持 WebXR，不显示入口，继续使用摄像头叠加识别与开箱动画；
- 音效由 WebAudio 实时合成（扫描滴答 / 命中 / 开箱 / 成就），顶部可静音；命中与开箱在支持的设备上触发振动；
- 最近 3 秒平均帧率低于 24 时自动切换流畅模式（降低采样频率、关闭光柱与粒子），并提示一次；
- WebXR 需要安全上下文：HTTPS 或 `localhost`。

### 主线剧情与实时竞赛

- 章节按 `order` 排序，进度由「章节包含的宝藏」与用户已解锁宝藏求交集实时计算，不新增用户字段；
- 章节可配置前置章节，前置未完成时锁定；删除章节会自动解除后续章节的依赖；
- 竞赛活动 `type=race` 复用组队能力，活动时间窗内按队伍聚合解锁数与积分，队伍成员变化不影响历史事件；
- 客户端加入 `activity:{id}` 房间后接收 `activity:progress`，有人解锁时服务端即时重算并广播；
- `GET /api/activities/:id/result` 返回队伍排名、剩余时间与结算榜，活动结束后前端展示最终名次。

### 积分商城

- 商品按校区隔离，支持库存、每人限兑、上下架、分类（文创周边/优惠券/美食饮品/校园服务/虚拟权益）、精选与自定义排序；
- 商城首屏为积分钱包卡（可用积分 + 去寻宝/做任务赚积分入口），下方按分类筛选，精选商品带「热门」角标并优先展示；
- 兑换使用 `findOneAndUpdate` 原子扣分、原子扣库存，任一步失败自动回滚；
- 兑换不做账号归属校区限制，只要浏览器定位落在当前浏览校区范围内（3 公里）即可兑换，未定位或超出范围返回 `LOCATION_REQUIRED` / `OUT_OF_CAMPUS`；
- 驳回兑换会返还积分与库存，状态机保证只返一次；
- 后台「积分商城」可维护商品分类、精选、排序，并对待发放记录做发放/驳回；
- 个人中心顶部提供钱包卡入口，首页快捷入口同步保留。

### 好友与私聊

- 好友关系为双向写入：搜索同校区用户 → 发送申请 → 对方在「好友申请」中接受后才成为好友；
- 申请通过会写入双方 `friends`，并给双方评估「社交」类成就；
- 好友申请复用站内通知：被申请人会收到站内通知，铃铛实时刷新，点击跳转 `/friends`；
- 聊天页「发起私聊」只列出好友；非好友调用 `POST /api/chat/direct` 或发送私聊消息会返回 403 `NOT_FRIENDS`；
- 支持删除好友（双方同时解除），删除后无法继续私聊。

### 站内通知与聊天

- 通知：管理员在后台「通知公告」发布系统/活动通知，可配置跳转页面；在线用户通过 `school:{id}` 房间即时收到，铃铛未读数实时刷新；
- 接收端支持全部/未读筛选、一键全部已读、单条已读与跳转；后台可查看每条通知的已读人数并撤回；
- 聊天：会话列表展示头像、末条消息、时间与未读 badge；支持校区广场群聊与好友一对一私聊；
- 消息页采用主流 IM 布局：日期分隔、左右气泡、群聊显示发送人、时间戳、快捷表情与底部输入栏；
- 实时链路：`chat:join` 加入个人/校区房间，发送后按会话类型广播到 `user:{id}` 或 `school:{id}`；REST 与 Socket 双通道可用；
- 权限：私聊仅限好友且仅参与者可访问，群聊按校区隔离；历史消息拉取时自动标记已读。

### 分享海报与好友

- 首页、个人中心与解锁弹窗均可生成 1080×1440 Canvas 海报，含积分、进度、代表成就与二维码；
- 海报由 `utils/poster.js` 归一化数据，移动端可长按保存；
- 排行榜可直接发送好友申请，个人中心展示好友入口、待处理申请数与兑换记录。

### 宝藏点回忆

- 地图页点击宝藏点（地图标记或下方卡片）打开回忆面板，查看该地标的照片墙；
- 支持从相册选择照片，前端压缩到最长边 1280 后以 DataURL 上传，后端落盘到 `uploads/memories`；
- 可填写一句回忆文案，仅本人可删除自己的照片；面板内可一键切到 AI 向导。

### PWA 与离线

- `public/manifest.webmanifest` + `public/sw.js` 提供安装元数据与离线壳；
- Service Worker 仅在生产环境注册；导航请求网络优先、失败回退缓存的 `index.html`；
- 静态资源缓存优先，`/api`、`/uploads` 与 `/socket.io` 始终走网络；
- 前端路由级懒加载 + 手动分块，`three`、`tensorflow`、`qrcode` 等重依赖不进入首屏；首屏核心资源 gzip 约 130KB。

### 跨校积分规则

积分只奖励「人到现场做的事」，本校用户与跨校访客共用同一套判定（`backend/src/services/rewardPolicy.js`）：

| 行为 | 本校用户 | 跨校访客 |
|---|---|---|
| 到点位实地解锁宝藏 | 得分 + 徽章 | 得分 + 徽章（宝藏需开启定位校验且已配置坐标） |
| 答题 | 得分 | 0 分，可正常提交与记录进度 |
| 活动签到 | 得分 | 0 分，返回 `visitorLimited` 标记 |
| 邀请/添加好友 | 同校区双方得分 | 跨校区双方 0 分 |
| 积分商城兑换 | 需定位在当前校区 | 需定位在当前校区 |

未开启定位校验或缺少坐标的宝藏，对访客只发徽章不发分，避免漏配后出现远程刷分。

### 加载性能

- 后端内置 `utils/compress.js`（Node 原生 zlib，无新增依赖）对 JSON 与前端构建资源做 br / gzip 压缩，SSE 等流式响应自动跳过；实测任务列表 115KB → 11.8KB；
- 带哈希的 `/assets` 资源按 `immutable` 长期缓存，`index.html` 仍为 `no-store`，部署后不会拿到旧页面；
- 服务端 `services/responseCache.js` 对宝藏 / 任务 / 校区等公开只读列表做 15 秒进程内短缓存，管理员请求始终实时，任意写操作完成后立即失效；
- 前端 `services/api.js` 对同类 GET 列表做 20 秒内存缓存（排行榜 5 秒），页面来回切换直接复用最近结果，写操作成功后自动清空；
- 个人数据、通知、聊天、后台等接口不参与缓存，避免看到过期内容。

### 判题分流

- 选择题：选项精确匹配，不调用模型；
- 填空/发现题：LLM 语义判题，`confidence < 0.55` 或模型异常时回退规则判题；
- 规则判题已做中文数字归一化（「三分钟」≈「3分钟」、「第七个」≈「第7个」）。

### 降级链路

```
有 Key → 调用模型 → JSON 解析失败 → 修复重试一次 → 仍失败 → 本地预置内容 + warning
无 Key / 超时 → 直接本地预置内容
```

所有生成接口都不会因为模型故障返回 500，界面通过 `provider` / `warning` 显示来源。

## 七、测试

```bash
cd backend
npm test                       # 单元测试 + 接口集成测试（未配置 MONGODB_URI 时自动跳过集成）
node scripts/smoke-ai.js       # 接口冒烟（需后端已启动）

cd frontend
npm run build                  # 构建验证
npm test                       # 坐标转换/距离计算/海报数据单元测试
```

本地生产化检查（单测 + 构建 + preview 冒烟）：

```powershell
.\scripts\check-prod.ps1
```

### 部署（Docker Compose，可选）

项目默认本地运行；需要部署到服务器时使用根目录的容器化配置（MongoDB + 后端 + Nginx 前端）。

1. 复制环境变量模板：`Copy-Item .env.docker.example .env`，修改 `JWT_SECRET`、`CORS_ORIGIN`、Mongo 密码与 AI 配置。
2. 启动：`docker compose up -d --build`。
3. 访问 `http://<服务器IP>/`；`/api` 与 `/socket.io` 由 Nginx 反代到后端，`/uploads` 用于地标图片静态资源。
4. 健康检查：`GET /api/health`（数据库未就绪返回 503）、`GET /api/ready`。
5. 生产环境必须使用 HTTPS（或 localhost），否则浏览器不允许调用摄像头与定位。

关键环境变量：

| 变量 | 说明 |
|------|------|
| `NODE_ENV` | `production` 时严格校验配置 |
| `MONGODB_URI` | 数据库连接串 |
| `JWT_SECRET` | 至少 16 位随机字符串 |
| `CORS_ORIGIN` | 允许的前端域名，逗号分隔 |
| `TRUST_PROXY` | 位于 Nginx 后设为 `1`，限流才能取到真实 IP |
| `JSON_BODY_LIMIT` | 请求体上限，默认 `10mb` |
| `LOG_LEVEL` | `info` / `warn` / `error` |

> 登录/注册限流为单进程内存实现，单实例部署可用；多实例需替换为 Redis 等共享存储。

## 八、演示

见 [docs/demo-script.md](docs/demo-script.md)：3 分钟逐镜脚本、兜底方案与现场检查清单。

手机摄像头/定位说明：浏览器只在安全上下文允许调用摄像头。请用 `localhost` 访问，
或 `.\scripts\start-dev.ps1 -Https` 后让手机信任自签证书。

## 九、已知限制

- 视觉复核依赖 `AI_VISION_MODEL`，未配置时只做本地识别，界面上会出现「AI 复核中」但会立即回退。
- 参考图最多 3 张，跨角度/光照的鲁棒性仍取决于参考图质量；正式使用建议在同一地标多拍几张择优。
- 高德 Key 需配置域名白名单与安全密钥，否则地图只显示错误提示；Key 变更后需在后台「校区管理」中重新保存。
- Socket.io 的排行榜、组队与竞赛房间已按 token 鉴权并按校区隔离；组队实时位置仍保存在单进程内存，多实例部署需改用共享存储。
- 演示数据中的校史与人物为虚构内容，正式部署需替换为真实校史资料。

## 十、更新日志

### v4.1.0 · 好友体系与商城分类

- 好友：申请/接受/拒绝/删除，双向关系写入，申请生成站内通知；
- 私聊收紧：聊天联系人仅好友，非好友创建私聊或发送消息返回 `NOT_FRIENDS`；
- 商城：商品分类（文创/优惠券/美食/服务/虚拟权益）、精选与排序，前端分类筛选与「热门」标识；
- 入口：个人中心钱包卡直达商城，并提供去寻宝/做任务赚积分入口。
- 界面与回忆：修复聊天输入回显与发送按钮布局，好友页改为 QQ 风格（推荐同学/新朋友），「我的」页重构为头部资料卡 + 数据 + 快捷入口，地图宝藏点支持回忆照片墙；支持点击头像更换头像，AI 向导新增距离/方位与步行导航。

### v4.0.0 · 多校区运营与玩法留存

- 工程化：拆分 Admin / AR 巨型页面，新增 hooks、面板与接口集成测试、GitHub Actions、管理员审计日志、登出吊销与会话续签。
- 规模化运营：学校自助申请审核、邀请码注册、校区管理员自助维护、模板校区克隆、CSV 报表导出与站内通知。
- 玩法留存：主线剧情章节、限时实时竞赛（队伍进度实时广播与结算）、积分商城（原子扣分/库存、核销驳回返还）、Canvas 分享海报与好友功能接入。
- 沟通协作：管理员通知发布与已读统计、用户未读角标与全部已读；校区广场与一对一私聊，Socket 实时消息与未读提醒。
- 多端与 AI：路由懒加载与依赖分块、PWA 离线壳、无摄像头时隐藏 AR 入口、AI 整校批量生成（SSE 进度）。

### v3.0.0 · AI 原生叙事

- 新增 AI 出题助手（生成故事与题目、预览、编辑、入库）
- 新增 AI 语义判题与反馈、解析
- 新增地标 AI 角色与向导对话（打字机、TTS）
- 新增统一鉴权与管理员权限校验（修复任意登录用户可改数据的漏洞）
- 新增本地预置内容与全链路降级
- 新增演示种子、冒烟测试、一键启动与演示脚本

### v2.0.0 · 视觉 AR

- 从二维码识别升级为视觉地标识别（TensorFlow.js + MobileNet）
- 3D 宝箱开箱、AR HUD、罗盘与定位
- 全站设计系统重写、成就系统、实时排行榜

### v1.0.0

- 用户系统、宝藏管理、二维码扫描、任务答题、排行榜、后台管理

## License

MIT
