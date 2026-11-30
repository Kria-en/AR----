// 图片资产化：优先写入 S3 兼容对象存储；未配置时存入数据库（云端持久化），
// 仅开发环境在数据库失败时回退本地磁盘。以内容哈希去重，重复上传不会产生新对象。
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Asset = require('../models/Asset');

// 允许通过环境变量把上传目录指向可写路径（仅本地磁盘回退时使用）
const UPLOAD_BASE_DIR = process.env.UPLOAD_DIR
  ? path.resolve(process.env.UPLOAD_DIR)
  : path.join(__dirname, '../../uploads');
const UPLOAD_DIR = path.join(UPLOAD_BASE_DIR, 'landmarks');
const URL_PREFIX = '/uploads/landmarks';
const DATA_URL_RE = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$/i;
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;

// 对象存储配置：支持独立 S3_* 变量，或用 ASSET_STORAGE 一个 JSON 变量传全部字段
function readObjectStorageConfig(env) {
  let extra = {};
  if (env.ASSET_STORAGE) {
    try {
      extra = JSON.parse(env.ASSET_STORAGE) || {};
    } catch (err) {
      extra = {};
    }
  }
  return {
    endpoint: String(extra.endpoint || env.S3_ENDPOINT || '').replace(/\/+$/, ''),
    region: extra.region || env.S3_REGION || 'auto',
    bucket: extra.bucket || env.S3_BUCKET || '',
    accessKeyId: extra.accessKeyId || env.S3_ACCESS_KEY_ID || '',
    secretAccessKey: extra.secretAccessKey || env.S3_SECRET_ACCESS_KEY || '',
    publicBaseUrl: String(extra.publicBaseUrl || env.S3_PUBLIC_BASE_URL || '').replace(/\/+$/, ''),
    forcePathStyle: ['1', 'true', 'yes', 'on'].includes(
      String(
        extra.forcePathStyle !== undefined ? extra.forcePathStyle : env.S3_FORCE_PATH_STYLE || ''
      ).toLowerCase()
    )
  };
}

const S3_CONFIG = readObjectStorageConfig(process.env);
const S3_ENABLED = Boolean(
  S3_CONFIG.endpoint &&
    S3_CONFIG.bucket &&
    S3_CONFIG.accessKeyId &&
    S3_CONFIG.secretAccessKey &&
    S3_CONFIG.publicBaseUrl
);
// 生产环境禁止写本地磁盘：FunctionWeb 的 /tmp 重启即丢，会留下无法访问的图片地址
const ALLOW_DISK_FALLBACK = process.env.NODE_ENV !== 'production';

let s3Client = null;
function getS3Client() {
  if (!s3Client) {
    // 延迟加载：未启用对象存储时不承担 SDK 初始化开销
    const { S3Client } = require('@aws-sdk/client-s3');
    s3Client = new S3Client({
      region: S3_CONFIG.region,
      endpoint: S3_CONFIG.endpoint,
      forcePathStyle: S3_CONFIG.forcePathStyle,
      credentials: {
        accessKeyId: S3_CONFIG.accessKeyId,
        secretAccessKey: S3_CONFIG.secretAccessKey
      },
      // 兼容非 AWS 的 S3 实现（阿里云 OSS / COS / R2）：不附加默认 CRC32 校验头
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED'
    });
  }
  return s3Client;
}

function parseImage(dataUrl) {
  const match = DATA_URL_RE.exec(String(dataUrl || '').trim());
  if (!match) return null;
  const rawExt = match[1].toLowerCase();
  const ext = rawExt === 'jpeg' ? 'jpg' : rawExt;
  const buffer = Buffer.from(match[2].replace(/\s/g, ''), 'base64');
  if (!buffer.length) return null;
  return { buffer, ext, contentType: rawExt === 'jpg' ? 'image/jpeg' : `image/${rawExt}` };
}

function buildS3Key(hash, ext) {
  return `assets/${hash}.${ext}`;
}

function buildS3PublicUrl(key) {
  return `${S3_CONFIG.publicBaseUrl}/${key}`;
}

// 对象存储：按内容哈希作为对象键，已存在则直接复用
async function saveImageToS3(image) {
  const { HeadObjectCommand, PutObjectCommand } = require('@aws-sdk/client-s3');
  const client = getS3Client();
  const hash = crypto.createHash('sha1').update(image.buffer).digest('hex');
  const key = buildS3Key(hash, image.ext);
  try {
    await client.send(new HeadObjectCommand({ Bucket: S3_CONFIG.bucket, Key: key }));
  } catch (err) {
    await client.send(
      new PutObjectCommand({
        Bucket: S3_CONFIG.bucket,
        Key: key,
        Body: image.buffer,
        ContentType: image.contentType,
        CacheControl: 'public, max-age=31536000, immutable'
      })
    );
  }
  return buildS3PublicUrl(key);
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

// 本地磁盘回退（仅开发环境）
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
  if (S3_ENABLED) {
    try {
      return await saveImageToS3(image);
    } catch (err) {
      // 对象存储临时故障时回退数据库，保证上传不中断
      console.warn('[assets] 对象存储写入失败，回退数据库：', err.message);
    }
  }
  try {
    return await saveToCloud(image);
  } catch (err) {
    if (!ALLOW_DISK_FALLBACK) throw err;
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

module.exports = {
  saveDataUrl,
  materializeImages,
  UPLOAD_DIR,
  UPLOAD_BASE_DIR,
  S3_ENABLED,
  saveImageToS3,
  buildS3Key,
  buildS3PublicUrl
};
