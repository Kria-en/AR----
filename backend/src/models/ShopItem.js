const mongoose = require('mongoose');

// 积分商城商品：按校区隔离，库存与每人限兑用于防刷
const shopItemSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', index: true },
  name: { type: String, required: true, trim: true, maxlength: 60 },
  description: { type: String, default: '', maxlength: 200 },
  image: { type: String, default: '' },
  cost: { type: Number, required: true, min: 1, max: 100000 },
  // 商品分类，用于商城筛选
  category: {
    type: String,
    enum: ['merch', 'coupon', 'food', 'service', 'virtual'],
    default: 'merch'
  },
  // 精选商品在商城顶部优先展示
  featured: { type: Boolean, default: false },
  sortOrder: { type: Number, default: 0, min: 0, max: 9999 },
  // 库存为 0 表示已售罄
  stock: { type: Number, default: 0, min: 0, max: 100000 },
  // 每人最多兑换次数，0 表示不限
  limitPerUser: { type: Number, default: 0, min: 0, max: 99 },
  // 商户赞助商品：为空表示学校自营
  merchantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Merchant', default: null },
  // 限时奖励：绑定活动后只能用该活动的限时积分兑换，活动结束自动下架
  activityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Activity', default: null, index: true },
  // 兑换后有效天数，0 表示长期有效
  validDays: { type: Number, default: 30, min: 0, max: 365 },
  // 使用说明（限堂食、每人限用一张等）
  terms: { type: String, default: '', maxlength: 200 },
  isActive: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now }
});

shopItemSchema.index({ schoolId: 1, isActive: 1 });

module.exports = mongoose.model('ShopItem', shopItemSchema);
