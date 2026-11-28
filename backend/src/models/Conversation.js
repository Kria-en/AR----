const mongoose = require('mongoose');

// 聊天会话：direct 一对一，group 为校区广场；key 保证同一会话唯一
const conversationSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', index: true },
  type: { type: String, enum: ['direct', 'group'], required: true },
  key: { type: String, required: true },
  name: { type: String, default: '', maxlength: 40 },
  participants: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true }],
  lastMessage: { type: String, default: '', maxlength: 200 },
  lastMessageAt: { type: Date, default: Date.now, index: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  createdAt: { type: Date, default: Date.now }
});

conversationSchema.index({ schoolId: 1, key: 1 }, { unique: true });
conversationSchema.index({ schoolId: 1, lastMessageAt: -1 });

module.exports = mongoose.model('Conversation', conversationSchema);
