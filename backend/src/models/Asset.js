const mongoose = require('mongoose');

// 图片资产：新数据写入对象存储，仅历史数据保留在数据库。
// 迁移后 data 被清空，读取接口会 301 跳转到 url。
const assetSchema = new mongoose.Schema(
  {
    hash: { type: String, required: true, unique: true, index: true },
    contentType: { type: String, required: true },
    ext: { type: String, default: 'jpg' },
    size: { type: Number, default: 0 },
    storage: { type: String, enum: ['mongo', 's3'], default: 'mongo' },
    url: { type: String },
    data: { type: Buffer }
  },
  { timestamps: true }
);

module.exports = mongoose.model('Asset', assetSchema);
