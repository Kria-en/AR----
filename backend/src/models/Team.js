const mongoose = require('mongoose');

// 活动队伍：同一活动内通过队伍码加入，地图上共享队员位置
const teamSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', index: true },
  activityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Activity', index: true },
  name: { type: String, required: true, trim: true, maxlength: 30 },
  code: { type: String, required: true, uppercase: true, trim: true },
  leaderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  members: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  createdAt: { type: Date, default: Date.now }
});

teamSchema.index({ activityId: 1, code: 1 }, { unique: true });

module.exports = mongoose.model('Team', teamSchema);
