// HTTP 端到端验证：对着本地运行的后端调用 /api/vision/recognize。
// 用法：node scripts/verifyVisionApi.js [baseUrl]  默认 http://127.0.0.1:3055
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const Treasure = require('../src/models/Treasure');
const User = require('../src/models/User');

const BASE = process.argv[2] || 'http://127.0.0.1:3055';
const PUBLIC_DIR = path.resolve(__dirname, '../../frontend/public');

async function main() {
  await mongoose.connect(process.env.MONGODB_URI);

  // 取一个带参考图的宝藏作为唯一候选，确保结果可判定
  const target = await Treasure.findOne({
    isActive: true,
    landmarkImages: { $exists: true, $ne: [] }
  }).lean();
  if (!target) throw new Error('数据库中没有带参考图的宝藏');

  const refPath = path.join(PUBLIC_DIR, String(target.landmarkImages[0]).replace(/^\/+/, ''));
  if (!fs.existsSync(refPath)) throw new Error(`参考图不存在：${refPath}`);
  const image = `data:image/jpeg;base64,${fs.readFileSync(refPath).toString('base64')}`;

  const user = await User.create({
    username: `vision_probe_${Date.now()}`,
    passwordHash: '$2a$10$probeonlyprobeonlyprobeonlyprobeonlyprobeonlyprobeonl',
    nickname: '识别探针',
    schoolId: target.schoolId
  });

  try {
    const token = jwt.sign(
      { userId: user._id, v: user.tokenVersion || 0 },
      process.env.JWT_SECRET,
      { expiresIn: '5m' }
    );

    const startedAt = Date.now();
    const response = await fetch(`${BASE}/api/vision/recognize`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'X-School-Id': String(target.schoolId)
      },
      body: JSON.stringify({ image, candidateIds: [String(target._id)] })
    });
    const payload = await response.json();
    const elapsed = Date.now() - startedAt;

    console.log(`目标地标：${target.name} (${target.markerId})`);
    console.log(`HTTP ${response.status}，耗时 ${elapsed}ms`);
    console.log(JSON.stringify(payload, null, 2));

    const hit = payload.best && payload.best.treasureId === String(target._id);
    console.log(hit ? '端到端识别通过' : '端到端识别失败');
    if (!hit) process.exitCode = 1;
  } finally {
    await User.deleteOne({ _id: user._id });
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error('验证失败：', err.message);
  process.exit(1);
});
