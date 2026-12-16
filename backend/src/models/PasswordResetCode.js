const mongoose = require('mongoose');

// 邮箱验证码：只存哈希，过期由 TTL 索引自动清理，避免长期堆积
const passwordResetCodeSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  email: { type: String, required: true, trim: true, lowercase: true },
  // reset：忘记密码；bind：个人中心绑定/换绑邮箱
  purpose: { type: String, enum: ['reset', 'bind'], required: true, index: true },
  codeHash: { type: String, required: true },
  attempts: { type: Number, default: 0 },
  consumedAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, required: true }
});

// 过期文档由 MongoDB 自动删除；查询按用户 + 用途 + 时间倒序取最新一条
passwordResetCodeSchema.index({ userId: 1, purpose: 1, createdAt: -1 });
passwordResetCodeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('PasswordResetCode', passwordResetCodeSchema);
