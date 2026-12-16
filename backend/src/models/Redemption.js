const mongoose = require('mongoose');

// 兑换记录：pending 待核销，fulfilled 已发放，rejected 已驳回（返还积分与库存）
const redemptionSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  itemId: { type: mongoose.Schema.Types.ObjectId, ref: 'ShopItem', index: true },
  // 商品名称快照，商品删除后仍可查看兑换历史
  itemName: { type: String, default: '' },
  cost: { type: Number, required: true, min: 0 },
  // 限时奖励：记录所属活动与支付方式，便于活动对账
  activityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Activity', default: null, index: true },
  paidWith: { type: String, enum: ['points', 'activity'], default: 'points' },
  // 线下核销凭证：8 位兑换码，展示为 XXXX-XXXX；历史记录可缺失
  code: { type: String },
  // 下单时的商户快照，便于按商户统计与结算
  merchantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Merchant', default: null },
  merchantName: { type: String, default: '' },
  // 兑换后的有效期，为空表示长期有效
  expiresAt: { type: Date, default: null },
  usedAt: { type: Date, default: null },
  verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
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
redemptionSchema.index({ schoolId: 1, code: 1 }, { unique: true, sparse: true });
redemptionSchema.index({ merchantId: 1, status: 1 });

module.exports = mongoose.model('Redemption', redemptionSchema);
