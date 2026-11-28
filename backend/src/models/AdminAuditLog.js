const mongoose = require('mongoose');

// 管理员操作审计：谁在什么时间对哪个对象做了什么
const adminAuditLogSchema = new mongoose.Schema({
  actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  actorName: { type: String, default: '' },
  actorRole: { type: String, default: '' },
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', index: true },
  action: { type: String, required: true },
  targetType: { type: String, default: '' },
  targetId: { type: String, default: '' },
  detail: { type: mongoose.Schema.Types.Mixed, default: {} },
  ip: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now, index: true }
});

adminAuditLogSchema.index({ schoolId: 1, createdAt: -1 });

module.exports = mongoose.model('AdminAuditLog', adminAuditLogSchema);
