const mongoose = require('mongoose');

// 平台级配置（单例）：校区未单独配置高德 Key 时使用这里的默认值
const systemConfigSchema = new mongoose.Schema(
  {
    key: { type: String, unique: true, default: 'default' },
    amapKey: { type: String, default: '' },
    amapSecurityCode: { type: String, default: '' },
    // 高德「Web 服务」Key：仅后端地理编码使用，不下发前端
    webServiceKey: { type: String, default: '' }
  },
  { timestamps: true }
);

module.exports = mongoose.model('SystemConfig', systemConfigSchema);
