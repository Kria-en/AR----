const mongoose = require('mongoose');

const taskSchema = new mongoose.Schema({
  // 所属校区：创建时从关联宝藏继承，便于列表与看板过滤
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', index: true },
  treasure: { type: mongoose.Schema.Types.ObjectId, ref: 'Treasure', required: true },
  type: { type: String, enum: ['quiz', 'puzzle', 'spot'], required: true },
  question: { type: String },
  options: [{ type: String }],
  answer: { type: String, required: true },
  hint: { type: String },
  rewardPoints: { type: Number, default: 5 },
  timeLimit: { type: Number },
  difficulty: { type: Number, default: 1 },
  // 题目来源：人工录入 or AI 工坊生成
  source: { type: String, enum: ['manual', 'ai'], default: 'manual' },
  // 是否交给 LLM 语义判题（选择题通常为 false；填空/发现题默认 true）
  aiGraded: { type: Boolean, default: true },
  // 答对后展示的解析
  explanation: { type: String, default: '' },
  isActive: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Task', taskSchema);
