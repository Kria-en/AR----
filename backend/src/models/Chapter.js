const mongoose = require('mongoose');

// 主线剧情章节：按顺序串联若干宝藏，进度由用户已解锁宝藏推导，不额外存用户字段
const chapterSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', index: true },
  title: { type: String, required: true, trim: true, maxlength: 60 },
  summary: { type: String, default: '', maxlength: 200 },
  // 章节顺序，越小越靠前
  order: { type: Number, default: 0, min: 0, max: 999 },
  treasureIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Treasure' }],
  coverImage: { type: String, default: '' },
  storyIntro: { type: String, default: '', maxlength: 1000 },
  storyOutro: { type: String, default: '', maxlength: 1000 },
  // 前置章节：前置章节完成后本章才解锁；为空表示默认解锁
  requiredChapterId: { type: mongoose.Schema.Types.ObjectId, ref: 'Chapter', default: null },
  isActive: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now }
});

chapterSchema.index({ schoolId: 1, order: 1 });

module.exports = mongoose.model('Chapter', chapterSchema);
