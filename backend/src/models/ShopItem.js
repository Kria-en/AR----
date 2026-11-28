const mongoose = require('mongoose');

// 积分商城商品：按校区隔离，库存与每人限兑用于防刷
const shopItemSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', index: true },
  name: { type: String, required: true, trim: true, maxlength: 60 },
  description: { type: String, default: '', maxlength: 200 },
  image: { type: String, default: '' },
  cost: { type: Number, required: true, min: 1, max: 100000 },
  // 库存为 0 表示已售罄
  stock: { type: Number, default: 0, min: 0, max: 100000 },
  // 每人最多兑换次数，0 表示不限
  limitPerUser: { type: Number, default: 0, min: 0, max: 99 },
  isActive: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now }
});

shopItemSchema.index({ schoolId: 1, isActive: 1 });

module.exports = mongoose.model('ShopItem', shopItemSchema);
