// 服务端识别链路验证：用本地参考图库自测「参考图自匹配」与「模拟现场照」两种场景。
// 用法：node scripts/verifyVision.js [参考图目录]
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const recognizer = require('../src/services/visionRecognizer');

const DEFAULT_DIR = path.resolve(__dirname, '../../frontend/public/landmarks/jx/ncu');

// 模拟现场拍摄：降分辨率 + 轻微压暗 + 有损压缩，制造与参考图的差异
async function simulateShot(file) {
  const buffer = await sharp(file)
    .resize({ width: 720 })
    .modulate({ brightness: 0.92 })
    .jpeg({ quality: 70 })
    .toBuffer();
  return `data:image/jpeg;base64,${buffer.toString('base64')}`;
}

function relative(root, file) {
  const parts = path.relative(path.resolve(root, '../../..'), file).split(path.sep);
  return `/${parts.join('/')}`;
}

async function main() {
  const dir = process.argv[2] ? path.resolve(process.argv[2]) : DEFAULT_DIR;
  const files = fs
    .readdirSync(dir)
    .filter((name) => /\.(jpe?g|png|webp)$/i.test(name))
    .sort();

  if (files.length === 0) {
    console.error(`未找到参考图：${dir}`);
    process.exit(1);
  }

  const treasures = files.map((name, index) => ({
    _id: `t${index + 1}`,
    name: name.replace(/\.\w+$/, ''),
    landmarkImages: [relative(dir, path.join(dir, name))],
    recognitionThreshold: 0.72
  }));

  console.log(`参考图目录：${dir}`);
  console.log(`参考地标数：${treasures.length}`);

  const warm = await recognizer.warmup(treasures);
  console.log(`模型与向量预热：${warm.costMs}ms，向量数 ${warm.vectors}`);
  if (warm.failed.length > 0) {
    warm.failed.forEach((item) => console.warn(`  参考图失败 ${item.name}：${item.reason}`));
  }

  let selfOk = 0;
  let shotOk = 0;
  let shotCost = 0;
  let shotCount = 0;

  for (const treasure of treasures) {
    const image = treasure.landmarkImages[0];

    // 场景一：参考图直接作为查询帧，必须命中自己
    const self = await recognizer.recognize({ image, treasures });
    const selfHit = self.best && self.best.treasureId === treasure._id;
    if (selfHit) selfOk += 1;
    console.log(
      `[自匹配] ${treasure.name} → ${self.best ? `${self.best.name} ${self.best.score}` : '未命中'} ${
        selfHit ? 'OK' : 'FAIL'
      } (${self.costMs}ms)`
    );

    // 场景二：模拟现场照，应命中自己且得分明显高于其他地标
    const shot = await simulateShot(path.join(dir, path.basename(image)));
    const result = await recognizer.recognize({ image: shot, treasures });
    const hit = result.best && result.best.treasureId === treasure._id;
    if (hit) shotOk += 1;
    shotCost += result.costMs;
    shotCount += 1;
    console.log(
      `[模拟照] ${treasure.name} → ${result.best ? `${result.best.name} ${result.best.score}` : '未命中'} ${
        hit ? 'OK' : 'FAIL'
      } (${result.costMs}ms) top3=${result.top3
        .map((item) => `${item.name}:${item.score}`)
        .join(' | ')}`
    );
  }

  console.log('---- 汇总 ----');
  console.log(`参考图自匹配：${selfOk}/${treasures.length}`);
  console.log(`模拟现场照：${shotOk}/${shotCount}`);
  console.log(`单帧平均耗时：${Math.round(shotCost / Math.max(1, shotCount))}ms`);
  console.log(`识别器状态：${JSON.stringify(recognizer.status())}`);

  if (selfOk !== treasures.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error('验证失败：', err);
  process.exit(1);
});
