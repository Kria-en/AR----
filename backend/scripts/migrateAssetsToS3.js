// 历史图片迁移（幂等）：把 MongoDB 中 Asset.data 的二进制上传到 S3 兼容对象存储，
// 写入 url 并清空 data。原 /api/assets/:id 链接会自动 301 到新地址，无需改业务文档。
// 用法：npm run migrate:assets           正式迁移
//      DRY_RUN=1 npm run migrate:assets  仅统计，不上传
const mongoose = require('mongoose');
require('dotenv').config();

const Asset = require('../src/models/Asset');
const { S3_ENABLED, saveImageToS3 } = require('../src/services/assetStore');

const DRY_RUN = ['1', 'true', 'yes', 'on'].includes(String(process.env.DRY_RUN || '').toLowerCase());
const PROGRESS_EVERY = 50;

// lean/cursor 读取 Buffer 字段可能得到 BSON Binary，统一转回 Node Buffer
function toBuffer(raw) {
  if (!raw) return null;
  if (Buffer.isBuffer(raw)) return raw;
  if (typeof raw === 'string') return Buffer.from(raw, 'base64');
  if (raw && typeof raw.value === 'function') {
    const value = raw.value(true);
    return typeof value === 'string' ? Buffer.from(value, 'base64') : Buffer.from(value);
  }
  if (raw && raw.buffer) {
    return typeof raw.buffer === 'string' ? Buffer.from(raw.buffer, 'base64') : Buffer.from(raw.buffer);
  }
  return null;
}

async function main() {
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI 未配置');
  if (!S3_ENABLED) {
    throw new Error(
      'S3 未配置：需要 S3_ENDPOINT、S3_BUCKET、S3_ACCESS_KEY_ID、S3_SECRET_ACCESS_KEY、S3_PUBLIC_BASE_URL'
    );
  }

  await mongoose.connect(process.env.MONGODB_URI);
  console.log('MongoDB connected');

  const total = await Asset.countDocuments({ data: { $exists: true } });
  console.log(`待迁移资产：${total}${DRY_RUN ? '（演练模式，不会上传或修改数据）' : ''}`);

  let migrated = 0;
  let skipped = 0;
  let failed = 0;
  const cursor = Asset.find({ data: { $exists: true } })
    .select('_id ext contentType url data')
    .cursor();

  for await (const asset of cursor) {
    try {
      const buffer = toBuffer(asset.data);
      if (!buffer || !buffer.length) throw new Error('图片数据为空');
      if (DRY_RUN) {
        skipped += 1;
        continue;
      }
      const url =
        asset.url ||
        (await saveImageToS3({
          buffer,
          ext: asset.ext || 'jpg',
          contentType: asset.contentType || 'image/jpeg'
        }));
      await Asset.updateOne(
        { _id: asset._id },
        { $set: { url, storage: 's3' }, $unset: { data: 1 } }
      );
      migrated += 1;
      if (migrated % PROGRESS_EVERY === 0) console.log(`已迁移 ${migrated}/${total}`);
    } catch (err) {
      failed += 1;
      console.warn(`迁移失败 ${asset._id}: ${err.message}`);
    }
  }

  console.log(`完成：成功 ${migrated}，失败 ${failed}，演练 ${skipped}`);
  await mongoose.disconnect();
  if (failed > 0) process.exitCode = 1;
}

main().catch(async (error) => {
  console.error('历史图片迁移失败：', error.message);
  try {
    await mongoose.disconnect();
  } catch (err) {
    // 忽略断开失败
  }
  process.exit(1);
});
