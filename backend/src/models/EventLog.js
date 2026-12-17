const mongoose = require('mongoose');

// 运营事件埋点：解锁、答题、活动签到、商城兑换、皮肤兑换与邀请好友，用于后台看板与次数限制
const eventLogSchema = new mongoose.Schema({
  type: {
    type: String,
    enum: ['unlock', 'answer', 'checkin', 'redeem', 'invite', 'skin'],
    required: true
  },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  // 邀请奖励记录「和谁成为好友」，用于防止删好友后重加刷分
  relatedUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', index: true },
  activityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Activity', index: true },
  treasureId: { type: mongoose.Schema.Types.ObjectId, ref: 'Treasure' },
  taskId: { type: mongoose.Schema.Types.ObjectId, ref: 'Task' },
  correct: { type: Boolean },
  points: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now, index: true }
});

eventLogSchema.index({ schoolId: 1, createdAt: -1 });

module.exports = mongoose.model('EventLog', eventLogSchema);
