# 校园AR寻宝系统 · 升级实施方案

> 目标：把当前"扫码解锁"的伪 AR，升级为**真正的视觉地标识别 AR**，同时完成**全站界面重设计**与**功能完善**。
> 技术选型已确认：本地视觉识别（TensorFlow.js + MobileNet）+ AR 叠加与定位 + 全站重设计。

---

## 一、现状分析

### 1.1 目录与职责

- 后端：Express + Mongoose + Socket.io，5 个路由文件（auth/users/treasures/tasks/leaderboard），MongoDB 已运行在 `127.0.0.1:27017`。
- 前端：React 18 + Vite 5 + react-router-dom 6，移动端单列外壳（最大宽度 430px），页面全部用**行内样式**，无设计系统。
- 现有"AR"：`frontend/src/pages/AR.jsx` 仅用 `jsQR` 每 100ms 扫描二维码，识别后按 `markerId` 查宝藏并解锁。本质是扫码，不是 AR。
- `frontend/index.html` 预加载了 A-Frame 与 AR.js（约 1MB+），但**全项目未使用**，属于无效负担。

### 1.2 关键问题清单

| 位置 | 问题 |
|---|---|
| `AR.jsx` | 只有二维码识别；一次失败即停止，无连续识别/置信度/防误判 |
| `Treasure` 模型 | 无地标参考图、无坐标、无识别阈值，无法做图像识别与定位 |
| `backend/src/index.js` | `express.json()` 默认 100kb，无法接收参考图；io 未暴露给路由 |
| `treasures` 路由 | `GET /` 全量返回，若加参考图会拖慢列表；无 `/landmarks` 接口 |
| `Treasure` 模型 `achievements` | 用户模型已有 `achievements` 字段但从未使用（功能空缺） |
| `Map.jsx` | 使用了未定义的 CSS 变量 `--bg-secondary`，进度条背景失效 |
| `index.css` | 变量少、组件少，`btn-danger` 等类不存在但被使用 |
| `index.html` | 引入未使用的 A-Frame/AR.js |
| 摄像头/定位 | 移动端通过局域网 IP 以 HTTP 访问时，`getUserMedia`/`geolocation` 会被浏览器判定为非安全上下文而失败 |

---

## 二、总体方案

### 2.1 视觉地标识别（核心技术亮点）

**原理**：MobileNet 作为特征提取器，把"地标参考照片"和"摄像头实时画面"都编码为特征向量，用**余弦相似度**做图像检索匹配。

```
地标参考图(管理员上传) ─┐
                        ├─ MobileNet embed ─→ 归一化向量 → 参考向量库(缓存)
摄像头画面(节流采样) ───┘                                   │
                                                            ▼
                                       余弦相似度 Top-K → 阈值 + 连续帧稳定判定 → 命中地标
```

- 模型：`@tensorflow-models/mobilenet`，`version: 2, alpha: 0.5`（体积/精度折中，约 4–5MB）。
- 推理后端：优先 `webgl`，失败回退 `cpu`。
- 采样：每 ~700ms 取一帧，中心裁剪为 224×224 正方形后送模型；连续 2 次超过阈值才确认，避免误判。
- 相似度阈值：每个宝藏可配 `recognitionThreshold`，默认 `0.72`。
- 参考图存储：`landmarkImage` 支持 **base64 DataURL**（管理员上传后前端压缩）或**同源路径**（如 `/landmarks/xx.jpg`），两者都不会造成 canvas 污染，可安全送入 TF.js。
- 参考向量缓存：内存 Map + `localStorage`（键含 markerId 与图片指纹），避免每次进入 AR 页重复推理。
- **降级**：模型加载失败 / 无参考图时，自动提示并提供"扫码模式"（保留 jsQR），保证功能可用。

### 2.2 AR 叠加与定位

- **设备方向**：监听 `deviceorientation`，得到朝向角，渲染罗盘刻度与"附近宝藏方位指针"。
- **定位**：`navigator.geolocation.watchPosition` + Haversine 计算与各宝藏距离，显示距离/是否在半径内。
- **AR 叠加层（纯 CSS/HTML 实现，不引入 3D 引擎）**：
  - 摄像头全屏 + 中心扫描框（四角括号、扫描线、脉冲）。
  - 顶部 HUD：AI 识别状态、Top-3 候选与实时置信度条。
  - 命中后：画面定格染色 + 视差倾斜的 AR 信息卡（由指针/设备方向驱动 `rotateX/rotateY/translateZ`）+ 撒花动效。
  - 底部罗盘带：显示附近宝藏的方向与距离。
- **定位校验**：宝藏可开启 `requireLocation`，解锁请求携带 `{lat,lng}`，后端 Haversine 校验是否在 `radius` 内；默认关闭以免影响演示，但始终展示距离。

### 2.3 界面全站重设计

- 建立设计系统（见 §三.4），重写所有页面与底部导航。
- 不引入任何 UI 框架/动画库，全部用 CSS 变量 + 现代 CSS（渐变、玻璃拟态、`backdrop-filter`、`clamp()`、`@keyframes`、`prefers-reduced-motion`）。
- 保留 React Router 与页面文件结构，减少迁移风险。
- 新增可复用组件：图标、Toast、奖励弹窗、环形进度、骨架屏、空状态。

### 2.4 功能完善

1. 管理员可上传/清除地标参考图，配置识别阈值、经纬度、半径、是否强制定位。
2. 管理员"识别测试"：上传一张测试照片，实时给出对所有地标的相似度排名，辅助调阈值。
3. 实时排行榜：解锁/完成任务后后端 `io.emit('leaderboard:update')`，前端订阅刷新。
4. 成就系统：激活已有但未使用的 `achievements` 字段（首宝藏、集齐、任务达人、百分玩家等）。
5. 二维码模式保留为降级方案；后台二维码生成/下载保留。
6. 摄像头与定位的安全上下文适配：提供可选 HTTPS 开发模式。
7. 修复前述既有缺陷（`--bg-secondary`、`btn-danger`、无效 AR.js 引用等）。

---

## 三、详细改造清单

### 3.1 后端

#### `backend/src/models/Treasure.js`（新增字段，向后兼容，无需迁移）
```js
landmarkImage:        { type: String, default: '' },   // DataURL 或同源路径
recognitionThreshold: { type: Number, default: 0.72 },
location:             { lat: Number, lng: Number },
radius:               { type: Number, default: 80 },    // 米
requireLocation:      { type: Boolean, default: false },
```

#### `backend/src/utils/geo.js`（新增）
- `haversine(lat1,lng1,lat2,lng2)` 返回米。
- `isWithinRange(location, {lat,lng}, radius)`。

#### `backend/src/utils/achievements.js`（新增）
- 规则数组：`first_treasure`（解锁 1 个）、`collector_3`（解锁 3 个）、`collector_all`（全部解锁）、`task_master`（完成 5 个任务）、`points_100`（积分 ≥100）。
- `evaluateAchievements(user, { totalTreasures })`：返回本次新获得的成就数组，并写入 `user.achievements`（去重）。
- 由 `treasures` 解锁与 `tasks` 答题路由在 `user.save()` 前调用。

#### `backend/src/index.js`
- `app.use(express.json({ limit: '10mb' }))`（支持参考图 DataURL）。
- `app.set('io', io)`，以便路由通过 `req.app.get('io')` 广播。
- 移除无用代码，保持 `/api/health`。

#### `backend/src/routes/treasures.js`
- `GET /`：改为 `.select('-landmarkImage')`，列表保持轻量。
- 新增 `GET /landmarks`（放在 `/:id` 之前，避免路由冲突）：返回活跃宝藏的
  `name markerId description rewardPoints difficulty landmarkImage recognitionThreshold location radius requireLocation image`，供 AR 页构建参考向量库。
- `GET /:id`：保留并返回完整字段（含 `landmarkImage`），供 AR 卡片/后台编辑。
- `POST /:id/unlock`：
  - 读取可选 `{ lat, lng }`；当 `requireLocation && location && 有坐标` 时用 `isWithinRange` 校验，超距返回 `400 { error:'距离过远', distance, radius }`。
  - 解锁成功后：`evaluateAchievements` → 保存 → `req.app.get('io')?.emit('leaderboard:update')`。
  - 返回 `{ message, points, distance, newAchievements }`。
- 创建/更新路由：接收新增字段（前端提交即可，无需特殊处理）。

#### `backend/src/routes/tasks.js`
- 答对后：`evaluateAchievements` → 保存 → `emit('leaderboard:update')`。
- 返回增加 `newAchievements`。
- 清理调试 `console.log`。

#### `backend/src/routes/users.js`
- `PUT /profile` 之外无需改动；`GET /me` 已返回 `achievements`。

#### `backend/scripts/initDb.js`
- 为 5 个示例宝藏补充 `location`（相对坐标即可）、`recognitionThreshold`、`radius`。
- 可选：将 `landmarkImage` 指向 `/landmarks/<name>.jpg`（若已生成示例图，见 3.5），否则留空并在控制台提示"请在后台为宝藏上传地标参考图"。

### 3.2 前端依赖与构建

#### `frontend/package.json`
新增依赖：
- `@tensorflow/tfjs`（^4.x）
- `@tensorflow-models/mobilenet`（^2.1.x）
- devDependency：`@vitejs/plugin-basic-ssl`（可选 HTTPS 开发）
- 新增脚本：`"fetch:model": "node scripts/fetch-model.mjs"`

#### `frontend/scripts/fetch-model.mjs`（新增）
- 从 tfjs 官方保存模型地址下载 `mobilenet_v2_0.5_224` 的 `model.json` 及其分片 `.bin` 到 `frontend/public/models/mobilenet-v2-0.5/`。
- 校验下载成功；失败时打印警告（运行时将回退 CDN）。
- 目的：中国网络环境下避免依赖 Google 存储，实现离线可用。

#### `frontend/vite.config.js`
- 保持 `/api`、`/socket.io` 代理。
- 支持通过环境变量 `HTTPS=true` 启用 `basicSsl()`（手机局域网测试摄像头/定位必需）。

#### `frontend/index.html`
- 删除 A-Frame 与 AR.js 脚本（未使用，减负）。
- 保留视口 meta，补充 `theme-color`。

#### `frontend/src/main.jsx`
- 引入新的样式入口（见 3.4）。

### 3.3 前端识别与地理服务

#### `frontend/src/services/landmarkRecognizer.js`（新增，核心）
- `loadRecognizer({ onProgress })`：懒加载 `@tensorflow/tfjs`（动态 import，独立 chunk），设置后端，按"本地模型 → CDN"顺序加载 MobileNet。
- `embedSource(imgOrCanvas)`：`tf.browser.fromPixels` → `model.infer(x, true)` → `data()` → L2 归一化；`tf.dispose` 释放张量。
- `cosineSimilarity(a,b)`。
- `centerCropToCanvas(video, size)`：把视频中心裁剪为方形绘制到离屏 canvas。
- `class LandmarkMatcher`：
  - `constructor(landmarks)`；
  - `async prepare(onProgress)`：逐张加载参考图（`Image`，失败记录到 `failed`）并计算向量，命中内存/localStorage 缓存；返回就绪数。
  - `async matchCanvas(canvas)`：计算当前帧向量，对所有参考向量算余弦相似度，返回 `{ best, top3 }`。
  - `dispose()`：清理缓存引用。
- 常量：`INPUT_SIZE=224`、`DEFAULT_THRESHOLD=0.72`、`MIN_VISIBLE_SCORE=0.45`、`STABLE_HITS=2`。
- 若某宝藏未配参考图 → 跳过并返回 `failed` 列表。

#### `frontend/src/services/geo.js`（新增）
- 客户端 `haversine` 与 `formatDistance`，用于 AR 罗盘和距离显示。

#### `frontend/src/services/api.js`（修改）
- 新增 `treasures.landmarks()` → `GET /treasures/landmarks`。
- `treasures.unlock(id, coords)` → 支持 body `{lat,lng}`。
- `request` 增强：非 JSON/空响应容错，错误信息更友好。
- 其余接口保持不变。

### 3.4 设计系统与公共组件

#### `frontend/src/styles/`（新增，`index.css` 改为汇总入口 `@import`）
- `tokens.css`：配色、间距、圆角、阴影、字号、z-index、动效时长。
- `base.css`：重置、`body` 背景（渐变 + 光斑）、滚动条、安全区、`prefers-reduced-motion`。
- `components.css`：按钮、卡片/玻璃面板、输入、标签页、徽章、进度条、环形进度、弹窗、Toast、骨架屏、空状态、底部导航、FAB。
- `pages.css`：页面级布局（登录页、首页、地图、AR、任务、排行、个人、后台）。

配色方向（深空紫青）：
```
--bg:#070b18; --bg-elev:#0e1526; --surface:rgba(255,255,255,.04);
--border:rgba(255,255,255,.08);
--primary:#7c5cff; --primary-2:#5b8cff; --accent:#22d3ee;
--success:#2dd4bf; --warning:#fbbf24; --danger:#fb7185;
--text:#f1f5ff; --muted:#93a4c4;
--radius-lg:24px; --shadow-glow:0 20px 60px rgba(124,92,255,.35);
```

#### 新增组件（`frontend/src/components/`）
- `Icon.jsx`：内联 SVG 图标集（home/map/scan/trophy/user/target/upload/check/close 等），替换 emoji。
- `Toast.jsx` + `ToastProvider`：全局轻提示（成功/失败/信息）。
- `RewardModal.jsx`：解锁奖励弹窗（积分数字滚动、撒花）。
- `Confetti.jsx`：轻量 CSS 撒花粒子。
- `ProgressRing.jsx`：环形进度（首页/地图）。
- `Skeleton.jsx`：加载骨架。
- `EmptyState.jsx`：空状态。

#### `frontend/src/App.jsx`
- 用 `ToastProvider` 包裹应用。
- 保留全部路由；可选把 `QRTest` 挂到 `/qr-test`（仅开发用）。

#### `frontend/src/components/NavBar.jsx`（重写）
- 5 个导航项用 SVG 图标；中部 AR 项做凸起 FAB；当前项高亮胶囊 + 阴影；安全区适配。

### 3.5 AR 页面重写（`frontend/src/pages/AR.jsx`）

状态机：`idle → loading-model → scanning → matched → unlocking → unlocked`，异常态 `error`。

流程：
1. 进入页面：拉取 `treasures.landmarks()`；无参考图 → 提示并可切换"扫码模式"。
2. 点击"启动 AR"：请求摄像头 → 加载模型（显示进度）→ 构建参考向量库（显示进度）→ 进入 scanning。
3. scanning：
   - 每 700ms 采样一帧 → `matchCanvas` → 更新 Top-3 与置信度条。
   - 命中阈值且连续 2 帧 → `matched`，定格画面、停止采样。
   - 显示 AR HUD：中心扫描框、扫描线、状态胶囊、候选列表。
   - 底部罗盘带：依据 `deviceorientation` 与定位，显示附近宝藏方位/距离。
4. matched：渲染视差 AR 信息卡（名称、描述、故事碎片、奖励、置信度），按钮"领取宝藏"。
5. unlocking：`treasures.unlock(id, coords)`；成功后 `RewardModal` + 刷新用户（`refreshUser`）→ `unlocked`。
6. error/降级：
   - 摄像头被拒/非安全上下文 → 明确指引（用 localhost 或 HTTPS）。
   - 模型加载失败 → 提示并允许扫码模式。
   - 定位不可用 → 隐藏距离/跳过校验，不影响识别。
7. 清理：卸载时停止所有 track、清定时器、`matcher.dispose()`、移除方向监听。

"扫码模式"：复用现有 jsQR 逻辑，作为独立子模式，不与视觉识别冲突。

### 3.6 其余页面重设计

- `Login.jsx` / `Register.jsx`：渐变背景 + 玻璃卡片 + 品牌标题 + 加载态；保留原有表单字段与接口。
- `Home.jsx`：问候英雄区、积分环形卡、快捷入口渐变图标宫格、宝藏卡片（封面 + 状态徽章 + 积分 + 难度）。
- `Map.jsx`：进度环、宝藏卡片显示解锁状态/距离/难度/奖励；修复 `--bg-secondary`。
- `Tasks.jsx`：类型筛选标签、任务卡片、答题弹窗（选项点击反馈、结果动效）；保留提交逻辑。
- `Leaderboard.jsx`：前三名领奖台、当前用户排名卡、列表；订阅 `socket.io-client` 的 `leaderboard:update` 自动刷新。
- `Profile.jsx`：头像渐变、积分/宝藏统计环、成就徽章墙（读取 `achievements`）、编辑资料、管理入口、退出。
- `Admin.jsx`：
  - 宝藏表单新增：参考图上传（`<input type=file accept=image/*>` → canvas 压缩到 ≤640px、JPEG 0.82 → DataURL 写入 `landmarkImage`）、预览、清除；识别阈值滑块；经纬度、半径、强制定位开关。
  - 新增"识别测试"：选择本地照片 → 调用 `LandmarkMatcher` 对所有宝藏打分并排名，展示 Top-3 与建议阈值。
  - 保持任务 CRUD 与二维码生成/下载。

### 3.7 示例地标图（可选，便于开箱演示）

- 用图片生成接口生成 5 张校园地标示例图，下载到 `frontend/public/landmarks/`。
- `initDb.js` 将 `landmarkImage` 指向这些路径。
- 说明：示例图仅用于演示识别链路；正式部署请管理员上传真实现场地标照片。

---

## 四、关键算法与阈值说明

- 相似度：`cos(a,b) = dot(a,b)/(|a||b|)`，向量已归一化，直接点积。
- 判定：`score >= threshold` 且连续 `STABLE_HITS=2` 次；取 Top-1。
- 多个地标分数接近（差值 < 0.03）时提示"请靠近或换个角度"。
- 阈值调优：默认 0.72；不同照片建议 0.68–0.82。后台识别测试工具给出各候选得分辅助设定。
- 性能：每帧推理约几十毫秒；700ms 节流 + 暂停采样，移动端可控。tfjs 动态 import，不影响其他页面首屏。

---

## 五、风险与应对

| 风险 | 应对 |
|---|---|
| 模型权重外网不可达 | `npm run fetch:model` 本地化；运行时失败回退 CDN；再失败则降级扫码 |
| 摄像头/定位在手机 HTTP 下不可用 | 文档说明 + `HTTPS=true` 开发模式（basic-ssl）；localhost 直连 |
| 参考图跨域污染 canvas | 优先 DataURL/同源路径；跨域图 `crossOrigin=anonymous`，失败则跳过该地标 |
| 识别率不稳定 | 多帧采样 + 阈值可配 + 后台识别测试 + 明确拍摄指引 |
| DataURL 体积大拖慢接口 | 上传前压缩到 ≤640px；`GET /` 排除 `landmarkImage`；`express.json` 提到 10mb |
| 定位漂移导致误拒 | 默认 `requireLocation=false`，仅展示距离；开启后半径默认 80m |
| MongoDB schema 变更 | 字段均为新增且有默认值，重启后端即可，无需迁移 |

---

## 六、实施顺序

1. 后端：Treasure 字段、geo/achievements 工具、treasures/tasks/index 路由改造、initDb 更新。
2. 前端依赖安装 + `fetch:model` 脚本执行 + 模型本地化。
3. `landmarkRecognizer.js` / `geo.js` / `api.js`。
4. 设计系统样式 + 公共组件 + `App.jsx` + `NavBar.jsx`。
5. AR 页面重写（识别 + AR 叠加 + 定位 + 扫码降级）。
6. 其余页面重设计（Login/Register/Home/Map/Tasks/Leaderboard/Profile）。
7. Admin 重构（参考图上传、阈值、定位、识别测试）。
8. 示例地标图与初始数据（可选）。
9. 构建、接口冒烟、浏览器页面验证、摄像头手工验证。

---

## 七、验证方案

### 7.1 构建与启动
- `cd frontend; npm install; npm run fetch:model; npm run build` 通过。
- `cd backend; npm start` 正常连接 MongoDB（已运行）。
- `cd frontend; npm run dev` 正常。

### 7.2 接口冒烟
- `GET /api/health` 返回 ok。
- `GET /api/treasures` 不含 `landmarkImage`。
- `GET /api/treasures/landmarks` 含参考图与阈值字段。
- 登录后 `POST /api/treasures/:id/unlock` 返回积分；带超距坐标 + `requireLocation=true` 时返回 400。
- `POST /api/tasks/:id/answer` 答对返回 `newAchievements`。

### 7.3 页面验证（browser_use 代理）
- 登录 → 首页/地图/任务/排行/个人/后台 均渲染正常、无控制台报错、移动端断点布局正确。
- 后台：上传参考图成功、预览正常、识别测试返回 Top-3 分数。
- 排行页在另一次解锁后自动刷新（实时）。
- AR 页在无摄像头环境（无头浏览器）应显示友好的权限/安全上下文提示，而非崩溃。

### 7.4 摄像头手工验证清单
- 启动 AR → 模型加载进度 → 对准参考地标 → 置信度上升 → 命中 → 领取 → 积分到账。
- 对准错误画面 → 持续扫描并提示"未识别到地标"，不误判。
- 关闭定位 → 距离隐藏但识别/解锁正常。
- 扫码模式仍可识别后台生成的二维码。

---

## 八、假设与决策

1. 识别模型固定为 MobileNet V2 alpha=0.5，余弦相似度，默认阈值 0.72（后台可调）。
2. `landmarkImage` 兼容 DataURL 与同源路径；上传压缩在前端完成。
3. 不新增后端依赖；成就/地理/广播均用现有栈实现。
4. 不引入 3D 引擎，AR 叠加用 CSS/HTML；移除未使用的 A-Frame/AR.js。
5. 保留 QR 扫码作为降级通道。
6. 界面为全站重设计，但不改变现有路由、认证方式与数据存储位置。
7. 实时排行榜复用现有 Socket.io。

---

## 九、不在本次范围

- 云端视觉 API、AR 3D 模型叠加（已评估并弃用）。
- 原生 App 封装、多机实时对战房间。
- 用户好友/社交体系的扩展（保持现状）。
