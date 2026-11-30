// 图片资产读取：/api/assets/:id 直接返回二进制，供 img 标签与 AR 使用
const express = require('express');
const mongoose = require('mongoose');
const Asset = require('../models/Asset');

const router = express.Router();

router.get('/:id', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: '图片不存在' });
    }
    const asset = await Asset.findById(req.params.id).select('url data contentType').lean();
    if (!asset) {
      return res.status(404).json({ error: '图片不存在' });
    }
    // 已迁移到对象存储的历史图片：直接跳转，浏览器会缓存 301
    if (asset.url) {
      res.set('Cache-Control', 'public, max-age=86400');
      return res.redirect(301, asset.url);
    }
    // lean() 读取 Buffer 字段会得到 BSON Binary，需转回 Node Buffer 再返回；
    // 直接 res.send(Binary) 会被当成对象序列化成 base64 文本，导致 img 破图
    const raw = asset.data;
    let buffer = null;
    if (Buffer.isBuffer(raw)) {
      buffer = raw;
    } else if (typeof raw === 'string') {
      buffer = Buffer.from(raw, 'base64');
    } else if (raw && typeof raw.value === 'function') {
      const value = raw.value(true);
      buffer = typeof value === 'string' ? Buffer.from(value, 'base64') : Buffer.from(value);
      const position = Number(raw.position);
      if (Number.isFinite(position) && position > 0 && position < buffer.length) {
        buffer = buffer.subarray(0, position);
      }
    } else if (raw && raw.buffer) {
      buffer = typeof raw.buffer === 'string' ? Buffer.from(raw.buffer, 'base64') : Buffer.from(raw.buffer);
    }
    if (!buffer || !buffer.length) {
      return res.status(404).json({ error: '图片不存在' });
    }
    res.set('Content-Type', asset.contentType || 'application/octet-stream');
    res.set('Content-Length', buffer.length);
    res.set('Cache-Control', 'public, max-age=604800, immutable');
    res.end(buffer);
  } catch (error) {
    res.status(500).json({ error: '读取图片失败' });
  }
});

module.exports = router;
