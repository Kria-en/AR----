const mongoose = require('mongoose');

// 队伍实时位置：落库以便多实例部署下也能互看，过期的自动清理
const teamLocationSchema = new mongoose.Schema({
  teamId: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  nickname: { type: String, default: '' },
  lat: { type: Number, required: true },
  lng: { type: Number, required: true },
  accuracy: { type: Number, default: null },
  updatedAt: { type: Date, default: Date.now }
});

teamLocationSchema.index({ teamId: 1, userId: 1 }, { unique: true });
// 10 分钟未更新自动清理
teamLocationSchema.index({ updatedAt: 1 }, { expireAfterSeconds: 600 });

module.exports = mongoose.model('TeamLocation', teamLocationSchema);
