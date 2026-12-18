const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { schedulePasswordTask } = require('../utils/passwordQueue');

const userSchema = new mongoose.Schema({
  // 用户归属校区：积分/成就全局累计，排行榜按校区过滤
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', index: true },
  username: { type: String, required: true, unique: true },
  passwordHash: { type: String, required: true },
  nickname: { type: String, required: true },
  studentId: { type: String },
  // 找回密码用邮箱：注册时必填（接口层校验），管理员/小程序创建的账号可能为空；唯一但允许为空
  email: { type: String, trim: true, lowercase: true, sparse: true, unique: true },
  // 微信小程序 openid：用于小程序静默登录；账号密码登录的用户可为空
  wxOpenId: { type: String, index: true, sparse: true, unique: true },
  avatar: { type: String, default: '' },
  points: { type: Number, default: 0 },
  achievements: [{
    id: String,
    name: String,
    description: String,
    unlockedAt: { type: Date, default: Date.now }
  }],
  unlockedTreasures: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Treasure' }],
  // 每个宝藏的最近一次解锁时间（键为宝藏 id）：用于判断是否已进入新的刷新周期，
  // unlockedTreasures 继续保留为终身历史，成就/章节/统计口径不变
  treasureUnlockAt: { type: Map, of: Date, default: {} },
  completedTasks: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Task' }],
  friends: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  // 角色：user 普通用户；admin 校区管理员（绑定 schoolId）；superadmin 超级管理员（可跨校）
  role: {
    type: String,
    enum: ['user', 'admin', 'superadmin'],
    default: 'user',
    index: true
  },
  // 管理员标记；历史数据里 admin 用户名仍可通过 isAdminUser() 兜底识别
  isAdmin: { type: Boolean, default: false },
  // 会话版本：登出时自增，使已签发的 JWT 立即失效
  tokenVersion: { type: Number, default: 0 },
  // 探索手册进度："journeyId:stationId:stepId"，重复提交只保留一条
  journeySteps: [{ type: String }],
  // 界面皮肤：已兑换的皮肤 id 与当前启用皮肤（默认皮肤不写入列表）
  ownedSkins: [{ type: String }],
  activeSkin: { type: String, default: 'default' },
  createdAt: { type: Date, default: Date.now }
});

userSchema.pre('save', async function(next) {
  if (this.isModified('passwordHash') && !this.passwordHash.startsWith('$2')) {
    // 走排队闸门，避免注册高峰时 bcrypt 占满 CPU 拖慢其他接口
    this.passwordHash = await schedulePasswordTask(() => bcrypt.hash(this.passwordHash, 10));
  }
  next();
});

// 排行榜按积分排序：本校榜按校区过滤、全国榜全表排序，各补一条复合/单字段索引
userSchema.index({ schoolId: 1, points: -1 });
userSchema.index({ points: -1 });

userSchema.methods.comparePassword = function(password) {
  return schedulePasswordTask(() => bcrypt.compare(password, this.passwordHash));
};

// 返回给前端时始终剔除密码哈希
userSchema.set('toJSON', {
  transform: (doc, ret) => {
    delete ret.passwordHash;
    delete ret.__v;
    // 解锁时间戳只用于后端周期判断，不随用户信息下发
    delete ret.treasureUnlockAt;
    return ret;
  }
});

module.exports = mongoose.model('User', userSchema);
