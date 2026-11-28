const mongoose = require('mongoose');

// 校区：单实例多校区，业务数据通过 schoolId 逻辑隔离
const schoolSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 40 },
  code: { type: String, required: true, unique: true, trim: true, lowercase: true },
  address: { type: String, default: '', trim: true, maxlength: 120 },
  center: {
    lat: { type: Number, default: 39.908823 },
    lng: { type: Number, default: 116.39747 }
  },
  zoom: { type: Number, default: 16 },
  amapKey: { type: String, default: '' },
  amapSecurityCode: { type: String, default: '' },
  isActive: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('School', schoolSchema);
