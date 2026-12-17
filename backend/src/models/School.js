const mongoose = require('mongoose');

// 校区：单实例多校区，业务数据通过 schoolId 逻辑隔离
const schoolSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 40 },
  code: { type: String, required: true, unique: true, trim: true, lowercase: true },
  address: { type: String, default: '', trim: true, maxlength: 120 },
  // 省级行政区：用于省级排行榜口径，仅超级管理员可维护，旧数据为空
  province: { type: String, default: '', trim: true, maxlength: 20, index: true },
  center: {
    lat: { type: Number, default: 39.908823 },
    lng: { type: Number, default: 116.39747 }
  },
  zoom: { type: Number, default: 16 },
  amapKey: { type: String, default: '' },
  amapSecurityCode: { type: String, default: '' },
  // 邀请码：学生凭码注册自动归入该校，6-8 位大写字母数字，可重置
  inviteCode: { type: String, uppercase: true, trim: true, unique: true, sparse: true, index: true },
  // 模板校区：仅超管可标记，新建校区时可一键克隆其宝藏与任务
  isTemplate: { type: Boolean, default: false },
  // 来源：admin 后台创建；user 用户注册时自建；catalog 由高校名录按需创建
  source: { type: String, enum: ['admin', 'user', 'catalog'], default: 'admin' },
  isActive: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('School', schoolSchema);
