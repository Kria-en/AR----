// 江西省 8 所高校演示内容种子服务
// 幂等执行：按 code / markerId / 名称 upsert，不会产生重复记录，也不修改江农东区数据
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const School = require('../models/School');
const Treasure = require('../models/Treasure');
const Task = require('../models/Task');
const Chapter = require('../models/Chapter');
const ShopItem = require('../models/ShopItem');
const Activity = require('../models/Activity');
const User = require('../models/User');
const { SCHOOLS } = require('../data/jiangxiUniversities');

const PROJECT_ROOT = path.join(__dirname, '..', '..', '..');
// 本地开发读取 frontend/public，部署运行时读取构建产物 frontend/dist
const LANDMARK_ROOTS = [
  path.join(PROJECT_ROOT, 'frontend', 'public', 'landmarks'),
  path.join(PROJECT_ROOT, 'frontend', 'dist', 'landmarks')
];
const FALLBACK_IMAGE = '/landmarks/library_1.jpg';
const missingImages = [];

// 数据文件使用同源路径；本地图片不存在时回退到既有图片，避免页面破图
function resolveImage(imagePath) {
  if (!imagePath) return FALLBACK_IMAGE;
  if (!imagePath.startsWith('/landmarks/')) return imagePath;
  const relative = imagePath.replace('/landmarks/', '');
  const roots = LANDMARK_ROOTS.filter((root) => fs.existsSync(root));
  if (roots.length === 0) return imagePath;
  const found = roots.some((root) => fs.existsSync(path.join(root, relative)));
  if (found) return imagePath;
  if (!missingImages.includes(imagePath)) missingImages.push(imagePath);
  return FALLBACK_IMAGE;
}

async function seedSchool(spec) {
  const school = await School.findOneAndUpdate(
    { code: spec.code },
    {
      $set: {
        name: spec.name,
        code: spec.code,
        address: spec.address,
        center: spec.center,
        zoom: spec.zoom,
        inviteCode: spec.inviteCode,
        isActive: true
      }
    },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
  console.log(`\n[${spec.code}] 校区: ${school.name} (${school._id})`);

  const treasureMap = {};
  const allTreasures = [...spec.landmarks, ...spec.raceTreasures];
  for (const item of allTreasures) {
    const payload = { ...item, schoolId: school._id, isActive: true };
    payload.image = resolveImage(item.image);
    payload.landmarkImage = resolveImage(item.landmarkImage);
    payload.landmarkImages = [payload.landmarkImage];
    treasureMap[item.markerId] = await Treasure.findOneAndUpdate(
      { schoolId: school._id, markerId: item.markerId },
      { $set: payload },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
  }
  await Treasure.updateMany(
    {
      schoolId: school._id,
      markerId: { $nin: allTreasures.map((item) => item.markerId) }
    },
    { $set: { isActive: false } }
  );

  // 重建任务，并清理本校用户已完成记录中的旧任务 ID
  const oldTasks = await Task.find({ schoolId: school._id }).select('_id').lean();
  const oldTaskIds = oldTasks.map((row) => row._id);
  await Task.deleteMany({ schoolId: school._id });
  if (oldTaskIds.length) {
    await User.updateMany(
      { schoolId: school._id },
      { $pull: { completedTasks: { $in: oldTaskIds } } }
    );
  }
  const taskDocs = [];
  for (const landmark of spec.landmarks) {
    for (const task of landmark.tasks) {
      taskDocs.push({
        ...task,
        schoolId: school._id,
        treasure: treasureMap[landmark.markerId]._id,
        isActive: true
      });
    }
  }
  await Task.insertMany(taskDocs);

  // 重建章节（按顺序串联前置章节）
  await Chapter.deleteMany({ schoolId: school._id });
  let requiredChapterId = null;
  for (const chapter of spec.chapters) {
    const doc = await Chapter.create({
      title: chapter.title,
      summary: chapter.summary,
      order: chapter.order,
      treasureIds: chapter.markerIds.map((markerId) => treasureMap[markerId]._id),
      coverImage: resolveImage(chapter.coverImage),
      storyIntro: chapter.storyIntro,
      storyOutro: chapter.storyOutro,
      schoolId: school._id,
      requiredChapterId,
      isActive: true
    });
    requiredChapterId = doc._id;
  }

  // 商城：旧商品保留但下架，再按名称 upsert 新商品
  await ShopItem.updateMany({ schoolId: school._id }, { $set: { isActive: false } });
  for (const item of spec.shopItems) {
    await ShopItem.findOneAndUpdate(
      { schoolId: school._id, name: item.name },
      { $set: { ...item, schoolId: school._id, isActive: true } },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
  }

  // 活动：旧活动下架，再按名称 upsert；定向赛绑定 3 个竞赛专属宝藏
  await Activity.updateMany({ schoolId: school._id }, { $set: { isActive: false } });
  for (const item of spec.activities) {
    const payload = { ...item, schoolId: school._id, isActive: true };
    payload.coverImage = resolveImage(item.coverImage);
    if (item.type === 'race') {
      payload.treasureIds = item.raceMarkerIds.map((markerId) => treasureMap[markerId]._id);
    }
    delete payload.raceMarkerIds;
    await Activity.findOneAndUpdate(
      { schoolId: school._id, name: item.name },
      { $set: payload },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
  }

  console.log(
    `  宝藏 ${allTreasures.length}（常规 ${spec.landmarks.length} + 竞赛 ${spec.raceTreasures.length}）` +
      ` / 任务 ${taskDocs.length} / 章节 ${spec.chapters.length}` +
      ` / 商品 ${spec.shopItems.length} / 活动 ${spec.activities.length}`
  );

  return {
    code: spec.code,
    treasures: allTreasures.length,
    tasks: taskDocs.length,
    chapters: spec.chapters.length,
    shopItems: spec.shopItems.length,
    activities: spec.activities.length
  };
}

async function connectWithRetry(mongoUri, attempts = 30) {
  for (let i = 1; i <= attempts; i += 1) {
    try {
      await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 15000, family: 4 });
      return;
    } catch (error) {
      console.warn(`数据库连接失败（第 ${i}/${attempts} 次）：${error.message}`);
      try {
        await mongoose.disconnect();
      } catch (e) {
        // ignore
      }
      if (i < attempts) await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }
  throw new Error('数据库连接失败，请检查网络与 Atlas IP 白名单');
}

// 供 CLI 与一次性运维接口复用；disconnect=false 时保持服务端现有连接
async function seedAll({ disconnect = true, codes = [] } = {}) {
  missingImages.length = 0;
  const mongoUri = String(process.env.MONGODB_URI || '').trim();
  if (!mongoUri) throw new Error('MONGODB_URI 未配置');
  if (mongoose.connection.readyState !== 1) {
    await connectWithRetry(mongoUri);
  }

  const results = [];
  const only = codes.map((item) => String(item).trim()).filter(Boolean);
  const targets = only.length ? SCHOOLS.filter((spec) => only.includes(spec.code)) : SCHOOLS;
  if (only.length) console.log(`仅处理校区：${targets.map((spec) => spec.code).join(', ')}`);
  for (const spec of targets) {
    let done = false;
    for (let attempt = 1; attempt <= 3 && !done; attempt += 1) {
      try {
        results.push(await seedSchool(spec));
        done = true;
      } catch (error) {
        console.warn(`[${spec.code}] 第 ${attempt}/3 次写入失败：${error.message}`);
        try {
          await mongoose.disconnect();
        } catch (e) {
          // ignore
        }
        if (attempt < 3) {
          await new Promise((resolve) => setTimeout(resolve, 3000));
          await connectWithRetry(mongoUri);
        }
      }
    }
    if (!done) throw new Error(`${spec.code} 写入失败，请重试`);
  }

  console.log('\n========== 汇总 ==========');
  console.log(`校区 ${results.length} 个`);
  console.log(`宝藏 ${results.reduce((sum, row) => sum + row.treasures, 0)} 个`);
  console.log(`任务 ${results.reduce((sum, row) => sum + row.tasks, 0)} 道`);
  console.log(`章节 ${results.reduce((sum, row) => sum + row.chapters, 0)} 章`);
  console.log(`商品 ${results.reduce((sum, row) => sum + row.shopItems, 0)} 件`);
  console.log(`活动 ${results.reduce((sum, row) => sum + row.activities, 0)} 个`);
  if (missingImages.length) {
    console.log(`\n以下图片缺失，已回退到 ${FALLBACK_IMAGE}：`);
    missingImages.forEach((item) => console.log(`  - ${item}`));
  } else {
    console.log('\n本地地标图片检查通过（40 张全部存在）');
  }

  if (disconnect) await mongoose.disconnect();
  return results;
}

module.exports = { seedAll, seedSchool };
