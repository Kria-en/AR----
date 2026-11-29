const mongoose = require('mongoose');

// 校园商户：由学校管理员维护，用于给商户做曝光与奖品/优惠券合作
const merchantSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', index: true },
  name: { type: String, required: true, trim: true, maxlength: 40 },
  category: {
    type: String,
    enum: ['food', 'drink', 'print', 'retail', 'service', 'other'],
    default: 'other'
  },
  logo: { type: String, default: '' },
  description: { type: String, default: '', maxlength: 200 },
  address: { type: String, default: '', maxlength: 120 },
  // GCJ-02 坐标，用于到店导航
  location: {
    lat: { type: Number, default: null },
    lng: { type: Number, default: null }
  },
  phone: { type: String, default: '', maxlength: 30 },
  tags: { type: [String], default: [] },
  sortOrder: { type: Number, default: 0, min: 0, max: 9999 },
  isActive: { type: Boolean, default: true },
  // 商户页曝光与点击计数
  viewCount: { type: Number, default: 0, min: 0 },
  clickCount: { type: Number, default: 0, min: 0 },
  createdAt: { type: Date, default: Date.now }
});

merchantSchema.index({ schoolId: 1, isActive: 1, sortOrder: 1 });

module.exports = mongoose.model('Merchant', merchantSchema);
