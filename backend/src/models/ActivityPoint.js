// 限时活动积分余额：每个用户在每场活动下一条记录，与全局 points 完全独立。
const mongoose = require('mongoose');

const activityPointSchema = new mongoose.Schema({
  activityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Activity', required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', index: true },
  points: { type: Number, default: 0, min: 0 },
  updatedAt: { type: Date, default: Date.now }
});

// 一个用户在一场活动下只有一条余额记录
activityPointSchema.index({ activityId: 1, userId: 1 }, { unique: true });

module.exports = mongoose.model('ActivityPoint', activityPointSchema);
