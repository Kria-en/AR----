const mongoose = require('mongoose');

// 云端图片资产：直接存入数据库（Atlas），避免部署重启后本地文件丢失
const assetSchema = new mongoose.Schema(
  {
    hash: { type: String, required: true, unique: true, index: true },
    contentType: { type: String, required: true },
    ext: { type: String, default: 'jpg' },
    size: { type: Number, default: 0 },
    data: { type: Buffer, required: true }
  },
  { timestamps: true }
);

module.exports = mongoose.model('Asset', assetSchema);
