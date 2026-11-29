const mongoose = require('mongoose');

// 站内通知：按校区隔离，readBy 记录已读用户
const notificationSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', index: true },
  title: { type: String, required: true, trim: true, maxlength: 60 },
  content: { type: String, default: '', maxlength: 500 },
  type: { type: String, enum: ['system', 'activity'], default: 'system' },
  link: { type: String, default: '', maxlength: 200 },
  // 指定接收人；为空表示全校广播（好友申请等个人提醒使用）
  toId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  readBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  createdAt: { type: Date, default: Date.now, index: true }
});

notificationSchema.index({ schoolId: 1, createdAt: -1 });

module.exports = mongoose.model('Notification', notificationSchema);
