const mongoose = require('mongoose');

// 兑换记录：pending 待核销，fulfilled 已发放，rejected 已驳回（返还积分与库存）
const redemptionSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  itemId: { type: mongoose.Schema.Types.ObjectId, ref: 'ShopItem', index: true },
  // 商品名称快照，商品删除后仍可查看兑换历史
  itemName: { type: String, default: '' },
  cost: { type: Number, required: true, min: 0 },
  status: {
    type: String,
    enum: ['pending', 'fulfilled', 'rejected'],
    default: 'pending',
    index: true
  },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  reviewedAt: { type: Date },
  createdAt: { type: Date, default: Date.now, index: true }
});

redemptionSchema.index({ schoolId: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model('Redemption', redemptionSchema);
