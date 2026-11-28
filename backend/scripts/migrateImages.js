// 地标参考图资产化（幂等）：把仍以 base64 存储的图片落盘为 /uploads 下的文件 URL。
const mongoose = require('mongoose');
require('dotenv').config();

const Treasure = require('../src/models/Treasure');
const { saveDataUrl } = require('../src/services/assetStore');

const DATA_URL_RE = /^data:image\//;

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI 未配置');
  await mongoose.connect(uri);
  console.log('MongoDB connected');

  const treasures = await Treasure.find({
    $or: [
      { landmarkImage: { $regex: '^data:image/' } },
      { landmarkImages: { $elemMatch: { $regex: '^data:image/' } } }
    ]
  });

  let updated = 0;
  let converted = 0;

  for (const treasure of treasures) {
    const images =
      Array.isArray(treasure.landmarkImages) && treasure.landmarkImages.length > 0
        ? treasure.landmarkImages
        : treasure.landmarkImage
          ? [treasure.landmarkImage]
          : [];

    const next = [];
    for (const src of images) {
      const value = String(src || '').trim();
      if (!value) continue;
      if (DATA_URL_RE.test(value)) {
        const url = saveDataUrl(value);
        if (url) {
          next.push(url);
          converted += 1;
        }
      } else {
        next.push(value);
      }
    }

    if (next.length === 0) continue;

    treasure.landmarkImages = next.slice(0, 3);
    treasure.landmarkImage = next[0];
    await treasure.save();
    updated += 1;
  }

  console.log(`处理宝藏：${updated} 个，转换图片：${converted} 张`);
  console.log('✅ 图片资产化完成（可重复执行）');

  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error('图片资产化失败：', error);
  try {
    await mongoose.disconnect();
  } catch (err) {
    // 忽略断开失败
  }
  process.exit(1);
});
