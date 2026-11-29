const mongoose = require('mongoose');

// 宝藏点回忆照片：用户在地标打卡留存的照片
const memorySchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  treasureId: { type: mongoose.Schema.Types.ObjectId, ref: 'Treasure', required: true, index: true },
  image: { type: String, required: true },
  caption: { type: String, default: '', maxlength: 100 },
  createdAt: { type: Date, default: Date.now }
});

memorySchema.index({ schoolId: 1, treasureId: 1, createdAt: -1 });

module.exports = mongoose.model('Memory', memorySchema);
