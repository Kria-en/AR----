const mongoose = require('mongoose');

// 好友申请：pending 待处理，accepted 已通过，rejected 已拒绝
const friendRequestSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', index: true },
  fromId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  toId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  status: {
    type: String,
    enum: ['pending', 'accepted', 'rejected'],
    default: 'pending',
    index: true
  },
  createdAt: { type: Date, default: Date.now },
  handledAt: { type: Date, default: null }
});

friendRequestSchema.index({ schoolId: 1, toId: 1, status: 1 });
friendRequestSchema.index({ schoolId: 1, fromId: 1, toId: 1 });

module.exports = mongoose.model('FriendRequest', friendRequestSchema);
