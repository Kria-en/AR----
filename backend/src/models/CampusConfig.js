// LEGACY: 仅迁移脚本使用，新代码请使用 School / SystemConfig
const mongoose = require('mongoose');

// 校园全局配置（单例）：校园中心、缩放、高德地图 Key
const campusConfigSchema = new mongoose.Schema({
  key: { type: String, default: 'default', unique: true },
  name: { type: String, default: '我的校园' },
  center: {
    lat: { type: Number, default: 39.908823 },
    lng: { type: Number, default: 116.39747 }
  },
  zoom: { type: Number, default: 16 },
  amapKey: { type: String, default: '' },
  amapSecurityCode: { type: String, default: '' },
  updatedAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('CampusConfig', campusConfigSchema);
