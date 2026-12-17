const fs = require('fs');
const path = require('path');
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const http = require('http');
const jwt = require('jsonwebtoken');
const { Server } = require('socket.io');
require('dotenv').config();

const { assertConfig } = require('./config');
const { optionalAuth } = require('./middleware/auth');
const User = require('./models/User');
const Team = require('./models/Team');
const TeamLocation = require('./models/TeamLocation');
const Activity = require('./models/Activity');
const { resolveSchool } = require('./middleware/school');
const { auditWrites } = require('./middleware/audit');
const { leaderboardRoom, activityRoom, schoolRoom, userRoom } = require('./utils/realtime');
const { buildRaceSnapshot } = require('./services/race');
const chat = require('./services/chat');
const { initRedis, initRealtime, closeRedis } = require('./services/redis');
const { UPLOAD_BASE_DIR } = require('./services/assetStore');
const { compression } = require('./utils/compress');
const { invalidate } = require('./services/responseCache');
const {
  createRequestLogger,
  securityHeaders,
  notFoundHandler,
  errorHandler
} = require('./middleware/observability');

const pkg = require('../package.json');

const authRoutes = require('./routes/auth');
const wxAuthRoutes = require('./routes/wxAuth');
const userRoutes = require('./routes/users');
const treasureRoutes = require('./routes/treasures');
const taskRoutes = require('./routes/tasks');
const leaderboardRoutes = require('./routes/leaderboard');
const schoolRoutes = require('./routes/schools');
const universityRoutes = require('./routes/universities');
const activityRoutes = require('./routes/activities');
const adminStatsRoutes = require('./routes/adminStats');
const adminContentRoutes = require('./routes/adminContent');
const adminUserRoutes = require('./routes/adminUsers');
const aiRoutes = require('./routes/ai');
const teamRoutes = require('./routes/teams');
const systemRoutes = require('./routes/system');
const adminRoutes = require('./routes/admins');
const notificationRoutes = require('./routes/notifications');
const chapterRoutes = require('./routes/chapters');
const shopRoutes = require('./routes/shop');
const chatRoutes = require('./routes/chat');
const friendRoutes = require('./routes/friends');
const memoryRoutes = require('./routes/memories');
const assetRoutes = require('./routes/assets');
const merchantRoutes = require('./routes/merchants');
const journeyRoutes = require('./routes/journey');
const visionRoutes = require('./routes/vision');
const skinRoutes = require('./routes/skins');

const config = assertConfig();

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: config.corsOrigin,
    methods: ['GET', 'POST']
  }
});

if (config.trustProxy) app.set('trust proxy', 1);

app.set('io', io);

app.use(securityHeaders);
// 响应压缩：JSON 与前端构建资源走 br/gzip，移动网络下明显减少传输时间
app.use(compression());
app.use(createRequestLogger({ logLevel: config.logLevel }));
// 地标参考图以 base64 DataURL 提交，需放宽请求体限制
app.use(express.json({ limit: config.jsonBodyLimit }));
// 地标图片资产目录（Phase 2 起使用）
app.use(
  '/uploads',
  express.static(UPLOAD_BASE_DIR, { maxAge: '7d', immutable: true })
);

// 健康检查：DB 未就绪时返回 503，便于部署平台探活
app.get('/api/health', (req, res) => {
  const dbState = mongoose.connection.readyState;
  const healthy = dbState === 1;
  res.status(healthy ? 200 : 503).json({
    status: healthy ? 'ok' : 'degraded',
    db: dbState,
    uptime: Math.round(process.uptime()),
    version: pkg.version,
    time: new Date().toISOString()
  });
});

app.get('/api/ready', (req, res) => {
  const ready = mongoose.connection.readyState === 1;
  res.status(ready ? 200 : 503).json({ ready });
});

// 全局解析登录态：路由内的 auth 会直接复用 req.user，避免重复查库
app.use(optionalAuth);
// 校区上下文：按 X-School-Id / 用户归属 / 默认校区解析到 req.schoolId
app.use(resolveSchool);

// 管理员写操作审计：按业务域记录，失败不影响主流程
app.use('/api/treasures', auditWrites('treasure'));
app.use('/api/tasks', auditWrites('task'));
app.use('/api/activities', auditWrites('activity'));
app.use('/api/schools', auditWrites('school'));
app.use('/api/admins', auditWrites('admin'));
app.use('/api/admin', auditWrites('admin-content'));
app.use('/api/ai', auditWrites('ai'));
app.use('/api/system', auditWrites('system'));

app.use(cors({ origin: config.corsOrigin, credentials: false }));

// 写操作完成后清空只读列表缓存：避免管理员改完内容后仍读到旧列表
app.use('/api', (req, res, next) => {
  if (req.method !== 'GET') res.on('finish', () => invalidate());
  next();
});

app.use('/api/auth', authRoutes);
app.use('/api/auth', wxAuthRoutes);
app.use('/api/users', userRoutes);
app.use('/api/treasures', treasureRoutes);
app.use('/api/tasks', taskRoutes);
app.use('/api/leaderboard', leaderboardRoutes);
app.use('/api/schools', schoolRoutes);
app.use('/api/universities', universityRoutes);
app.use('/api/activities', activityRoutes);
app.use('/api/admin/users', adminUserRoutes);
app.use('/api/admin', adminStatsRoutes);
app.use('/api/admin', adminContentRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/teams', teamRoutes);
app.use('/api/system', systemRoutes);
app.use('/api/admins', adminRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/chapters', chapterRoutes);
app.use('/api/shop', shopRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/friends', friendRoutes);
app.use('/api/memories', memoryRoutes);
app.use('/api/assets', assetRoutes);
app.use('/api/merchants', merchantRoutes);
app.use('/api/journey', journeyRoutes);
app.use('/api/vision', visionRoutes);
app.use('/api/skins', skinRoutes);

// 生产环境托管前端构建产物：API 之外的路由回退到 index.html
const frontendDist = path.resolve(
  process.env.FRONTEND_DIST || path.join(__dirname, '../../frontend/dist')
);
if (fs.existsSync(path.join(frontendDist, 'index.html'))) {
  // 带哈希的构建资源内容不变，可长期缓存，刷新时不再重新验证
  const assetsDir = path.join(frontendDist, 'assets');
  if (fs.existsSync(assetsDir)) {
    app.use('/assets', express.static(assetsDir, { maxAge: '1y', immutable: true }));
  }
  app.use(express.static(frontendDist, { index: false, maxAge: '1h' }));
  app.get('*', (req, res, next) => {
    const blocked = ['/api', '/uploads', '/socket.io'];
    if (blocked.some((prefix) => req.path.startsWith(prefix))) return next();
    if (!req.accepts('html')) return next();
    res.set('Cache-Control', 'no-store');
    res.sendFile(path.join(frontendDist, 'index.html'));
  });
}

app.use(notFoundHandler);
app.use(errorHandler);

// 组队位置：统一存 TeamLocation（带 TTL），多实例共享
const teamRoom = (teamId) => `team:${teamId}`;

io.on('connection', (socket) => {
  console.log('User connected:', socket.id);

  // 排行榜房间：必须携带有效 token，按校区隔离广播
  socket.on('join_leaderboard', async (payload = {}) => {
    try {
      const decoded = jwt.verify(String(payload.token || ''), process.env.JWT_SECRET);
      const user = await User.findById(decoded.userId).select('schoolId tokenVersion');
      if (!user) return;
      if ((Number(decoded.v) || 0) !== (Number(user.tokenVersion) || 0)) return;
      const requested =
        payload.schoolId && mongoose.isValidObjectId(payload.schoolId)
          ? String(payload.schoolId)
          : String(user.schoolId || '');
      socket.join(leaderboardRoom(requested));
      socket.data.leaderboardRoom = leaderboardRoom(requested);
    } catch (err) {
      // 未登录或 token 失效时不加入任何房间
    }
  });

  // 加入校区房间：接收新通知
  socket.on('school:join', async (payload = {}) => {
    try {
      const decoded = jwt.verify(String(payload.token || ''), process.env.JWT_SECRET);
      const user = await User.findById(decoded.userId).select('schoolId tokenVersion');
      if (!user) return;
      if ((Number(decoded.v) || 0) !== (Number(user.tokenVersion) || 0)) return;
      if (user.schoolId) socket.join(schoolRoom(user.schoolId));
    } catch (err) {
      // 未登录或 token 失效时静默忽略
    }
  });

  // 聊天：加入个人房间与校区房间，接收私聊/群聊消息
  socket.on('chat:join', async (payload = {}) => {
    try {
      const decoded = jwt.verify(String(payload.token || ''), process.env.JWT_SECRET);
      const user = await User.findById(decoded.userId).select('schoolId tokenVersion');
      if (!user) return;
      if ((Number(decoded.v) || 0) !== (Number(user.tokenVersion) || 0)) return;
      socket.join(userRoom(user._id));
      if (user.schoolId) socket.join(schoolRoom(user.schoolId));
    } catch (err) {
      // 未登录或 token 失效时静默忽略
    }
  });

  // 聊天: 通过 Socket 直接发送，服务端统一广播并返回发送结果
  socket.on('chat:send', async (payload = {}) => {
    try {
      const decoded = jwt.verify(String(payload.token || ''), process.env.JWT_SECRET);
      const user = await User.findById(decoded.userId).select(
        'schoolId tokenVersion nickname'
      );
      if (!user) return;
      if ((Number(decoded.v) || 0) !== (Number(user.tokenVersion) || 0)) return;
      const conversation = await chat.getAccessibleConversation(
        payload.conversationId,
        user._id,
        user.schoolId
      );
      if (!conversation) {
        socket.emit('chat:error', { message: '会话不存在' });
        return;
      }
      const result = await chat.sendMessage({
        conversation,
        user,
        content: payload.content,
        io
      });
      socket.emit('chat:sent', result);
    } catch (error) {
      socket.emit('chat:error', {
        message:
          error.code === 'EMPTY_MESSAGE'
            ? '消息不能为空'
            : error.code === 'NOT_FRIENDS'
              ? '仅好友之间可以发送私聊'
              : '发送失败'
      });
    }
  });

  // 加入竞赛房间：鉴权并校验活动归属校区，加入后立即推送一次进度
  socket.on('activity:join', async (payload = {}) => {
    try {
      const decoded = jwt.verify(String(payload.token || ''), process.env.JWT_SECRET);
      const user = await User.findById(decoded.userId).select('schoolId tokenVersion');
      if (!user) return;
      if ((Number(decoded.v) || 0) !== (Number(user.tokenVersion) || 0)) return;
      const activityId = String(payload.activityId || '');
      if (!mongoose.isValidObjectId(activityId)) return;
      const activity = await Activity.findOne({
        _id: activityId,
        type: 'race',
        isActive: true,
        schoolId: user.schoolId
      }).lean();
      if (!activity) return;
      socket.join(activityRoom(activityId));
      socket.data.raceActivityId = activityId;
      socket.emit('activity:progress', await buildRaceSnapshot(activity));
    } catch (err) {
      // 未登录或活动无效时静默忽略
    }
  });

  // 加入队伍实时房间（需携带登录 token，校验队伍成员身份）
  socket.on('team:join', async (payload = {}) => {
    try {
      const teamId = String(payload.teamId || '');
      if (!mongoose.isValidObjectId(teamId)) return;
      const decoded = jwt.verify(String(payload.token || ''), process.env.JWT_SECRET);
      const user = await User.findById(decoded.userId).select('nickname tokenVersion');
      if (!user) return;
      if ((Number(decoded.v) || 0) !== (Number(user.tokenVersion) || 0)) return;
      const team = await Team.findOne({ _id: teamId, members: user._id }).select('_id');
      if (!team) return;

      if (socket.data.teamId) socket.leave(teamRoom(socket.data.teamId));
      socket.join(teamRoom(teamId));
      socket.data.teamId = teamId;
      socket.data.userId = String(user._id);
      socket.data.nickname = user.nickname;

      // 只返回 5 分钟内的位置，避免展示早已离线的队友
      const since = new Date(Date.now() - 5 * 60 * 1000);
      const rows = await TeamLocation.find({
        teamId,
        updatedAt: { $gte: since }
      })
        .select('userId nickname lat lng accuracy updatedAt')
        .lean();
      const members = rows.map((row) => ({
        userId: String(row.userId),
        nickname: row.nickname || '队友',
        lat: row.lat,
        lng: row.lng,
        accuracy: row.accuracy,
        at: new Date(row.updatedAt).getTime()
      }));
      // 显式回执：客户端收到后再上报自己的位置，避免 join 未完成时位置被丢弃
      socket.emit('team:joined', { teamId, members });
    } catch (err) {
      // 无效 token 或队伍不存在时静默忽略
    }
  });

  // 队员位置上报：只接受合法经纬度，落库后广播给同队成员
  socket.on('team:location', (payload = {}) => {
    const teamId = socket.data.teamId;
    if (!teamId || !socket.data.userId) return;
    const lat = Number(payload.lat);
    const lng = Number(payload.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return;

    const accuracy = Number(payload.accuracy);
    const entry = {
      userId: socket.data.userId,
      nickname: socket.data.nickname,
      lat,
      lng,
      accuracy: Number.isFinite(accuracy) ? accuracy : null,
      at: Date.now()
    };
    TeamLocation.findOneAndUpdate(
      { teamId, userId: socket.data.userId },
      {
        $set: {
          nickname: socket.data.nickname || '',
          lat,
          lng,
          accuracy: Number.isFinite(accuracy) ? accuracy : null,
          updatedAt: new Date()
        }
      },
      { upsert: true }
    ).catch((err) => console.error('[team] 位置入库失败:', err.message));
    io.to(teamRoom(teamId)).emit('team:location', entry);
  });

  socket.on('disconnect', () => {
    const teamId = socket.data.teamId;
    if (teamId) {
      io.to(teamRoom(teamId)).emit('team:left', { userId: socket.data.userId });
    }
    console.log('User disconnected:', socket.id);
  });
});

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function connectDatabase() {
  try {
    // 显式限制连接池：单实例高并发读足够，同时避免打满数据库连接上限
    await mongoose.connect(config.mongoUri, {
      maxPoolSize: 50,
      serverSelectionTimeoutMS: 8000,
      socketTimeoutMS: 45000
    });
    console.log('MongoDB connected');
    return true;
  } catch (err) {
    console.error('MongoDB error:', err.message);
    return false;
  }
}

let shuttingDown = false;

function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[server] 收到 ${signal}，正在关闭…`);

  const forceTimer = setTimeout(() => {
    console.error('[server] 关闭超时，强制退出');
    process.exit(1);
  }, 10000);
  if (forceTimer.unref) forceTimer.unref();

  server.close(async () => {
    try {
      await closeRedis();
    } catch (err) {
      console.error('[server] 关闭 Redis 连接失败:', err.message);
    }
    try {
      await mongoose.connection.close();
    } catch (err) {
      console.error('[server] 关闭数据库连接失败:', err.message);
    }
    clearTimeout(forceTimer);
    console.log('[server] 已安全退出');
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

process.on('unhandledRejection', (reason) => {
  console.error('[process] unhandledRejection:', reason);
  if (config.isProduction) process.exit(1);
});

process.on('uncaughtException', (err) => {
  console.error('[process] uncaughtException:', err);
  if (config.isProduction) process.exit(1);
});

async function start() {
  let connected = await connectDatabase();

  // 开发环境允许数据库后启动：每 5 秒重试；生产环境连接失败直接退出
  while (!connected && !config.isProduction) {
    console.warn('[server] MongoDB 未连接，5 秒后重试…');
    await delay(5000);
    connected = await connectDatabase();
  }
  if (!connected) process.exit(1);

  try {
    await initRedis();
    const realtime = await initRealtime();
    if (realtime) {
      const { createAdapter } = require('@socket.io/redis-adapter');
      io.adapter(createAdapter(realtime.pubClient, realtime.subClient));
      console.log('[realtime] Redis adapter enabled');
    }
  } catch (err) {
    console.error('[realtime] Redis 初始化失败，退回单进程模式:', err.message);
  }

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`[server] 端口 ${config.port} 已被占用，请先停止占用进程`);
    } else {
      console.error('[server] 启动失败:', err.message);
    }
    process.exit(1);
  });

  server.listen(config.port, () => {
    console.log(`Server running on port ${config.port} (${config.nodeEnv})`);
  });
}

// 仅在直接运行时启动服务；测试可 require 后自行 listen(0)
if (require.main === module) {
  start();
}

module.exports = { app, io, start };
