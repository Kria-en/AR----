// 地标图片资产化：优先存入数据库（云端持久化），数据库不可用时回退本地磁盘。
// 以内容哈希去重；同一张图重复上传不会产生新资产。
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Asset = require('../models/Asset');

// 允许通过环境变量把上传目录指向可写路径（本地磁盘回退时使用）
const UPLOAD_BASE_DIR = process.env.UPLOAD_DIR
  ? path.resolve(process.env.UPLOAD_DIR)
  : path.join(__dirname, '../../uploads');
const UPLOAD_DIR = path.join(UPLOAD_BASE_DIR, 'landmarks');
const URL_PREFIX = '/uploads/landmarks';
const DATA_URL_RE = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$/i;
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;

function parseImage(dataUrl) {
  const match = DATA_URL_RE.exec(String(dataUrl || '').trim());
  if (!match) return null;
  const rawExt = match[1].toLowerCase();
  const ext = rawExt === 'jpeg' ? 'jpg' : rawExt;
  const buffer = Buffer.from(match[2].replace(/\s/g, ''), 'base64');
  if (!buffer.length) return null;
  return { buffer, ext, contentType: rawExt === 'jpg' ? 'image/jpeg' : `image/${rawExt}` };
}

// 数据库资产：按内容哈希复用，返回 /api/assets/:id
async function saveToCloud(image) {
  const hash = crypto.createHash('sha1').update(image.buffer).digest('hex');
  let asset = await Asset.findOne({ hash }).select('_id');
  if (!asset) {
    try {
      asset = await Asset.create({
        hash,
        ext: image.ext,
        contentType: image.contentType,
        size: image.buffer.length,
        data: image.buffer
      });
    } catch (err) {
      if (err.code === 11000) {
        asset = await Asset.findOne({ hash }).select('_id');
      } else {
        throw err;
      }
    }
  }
  if (!asset) throw new Error('ASSET_WRITE_FAILED');
  return `/api/assets/${asset._id}`;
}

// 本地磁盘回退（数据库不可用或历史环境）
function saveToDisk(image, options = {}) {
  const dir = options.dir || 'landmarks';
  const prefix = options.prefix || `/uploads/${dir}`;
  const hash = crypto.createHash('sha1').update(image.buffer).digest('hex');
  const filename = `${hash}.${image.ext}`;
  const targetDir = path.join(UPLOAD_BASE_DIR, dir);
  const target = path.join(targetDir, filename);
  if (!fs.existsSync(target)) {
    fs.mkdirSync(targetDir, { recursive: true });
    fs.writeFileSync(target, image.buffer);
  }
  return `${prefix}/${filename}`;
}

// 保存 DataURL：返回可直接用于 img 的 URL
async function saveDataUrl(dataUrl, options = {}) {
  const image = parseImage(dataUrl);
  if (!image) return null;
  if (image.buffer.length > MAX_IMAGE_BYTES) {
    const error = new Error('图片过大，请压缩后再上传');
    error.code = 'IMAGE_TOO_LARGE';
    throw error;
  }
  try {
    return await saveToCloud(image);
  } catch (err) {
    return saveToDisk(image, options);
  }
}

// dataURL → URL；普通 URL 原样保留；无法解析的项丢弃
async function materializeImages(list) {
  if (!Array.isArray(list)) return [];
  const result = [];
  for (const item of list) {
    const value = String(item || '').trim();
    if (!value) continue;
    if (value.startsWith('data:image/')) {
      try {
        const url = await saveDataUrl(value);
        if (url) result.push(url);
      } catch (err) {
        // 单张失败不影响其余图片
      }
    } else {
      result.push(value);
    }
  }
  return result;
}

module.exports = { saveDataUrl, materializeImages, UPLOAD_DIR, UPLOAD_BASE_DIR };
