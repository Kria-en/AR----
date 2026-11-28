// 多校区迁移（幂等）：
//   1) 把旧 CampusConfig 转成默认 School
//   2) 为存量 Treasure / Task / User 回填 schoolId
//   3) 把 markerId 的全局唯一索引改为 (schoolId, markerId) 复合唯一索引
// 执行前请先备份：mongodump --uri="<MONGODB_URI>" --out=backup
const mongoose = require('mongoose');
require('dotenv').config();

const CampusConfig = require('../src/models/CampusConfig');
const School = require('../src/models/School');
const Treasure = require('../src/models/Treasure');
const Task = require('../src/models/Task');
const User = require('../src/models/User');

async function ensureDefaultSchool() {
  const legacy = await CampusConfig.findOne({ key: 'default' }).lean();
  const school = await School.findOneAndUpdate(
    { code: 'default' },
    {
      $setOnInsert: {
        name: (legacy && legacy.name) || '我的校园',
        code: 'default',
        center: (legacy && legacy.center) || { lat: 39.908823, lng: 116.39747 },
        zoom: (legacy && legacy.zoom) || 16,
        amapKey: (legacy && legacy.amapKey) || '',
        amapSecurityCode: (legacy && legacy.amapSecurityCode) || '',
        isActive: true
      }
    },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
  return { school, created: Boolean(legacy) };
}

async function backfillTreasures(schoolId) {
  const result = await Treasure.updateMany({ schoolId: null }, { $set: { schoolId } });
  return result.modifiedCount;
}

// 任务优先继承所属宝藏的校区，找不到宝藏时回落到默认校区
async function backfillTasks(schoolId) {
  const tasks = await Task.find({ schoolId: null }).select('_id treasure');
  let modified = 0;
  for (const task of tasks) {
    const treasure = await Treasure.findById(task.treasure).select('schoolId').lean();
    await Task.updateOne(
      { _id: task._id },
      { $set: { schoolId: (treasure && treasure.schoolId) || schoolId } }
    );
    modified += 1;
  }
  return modified;
}

async function backfillUsers(schoolId) {
  const result = await User.updateMany({ schoolId: null }, { $set: { schoolId } });
  return result.modifiedCount;
}

// 历史管理员统一升级为超级管理员；其余用户补写 role=user
async function backfillRoles() {
  const promoted = await User.updateMany(
    {
      $or: [{ isAdmin: true }, { username: 'admin' }],
      role: { $ne: 'admin' }
    },
    { $set: { role: 'superadmin', isAdmin: true } }
  );
  const filled = await User.updateMany({ role: { $exists: false } }, { $set: { role: 'user' } });
  return { promoted: promoted.modifiedCount, filled: filled.modifiedCount };
}

async function rebuildTreasureIndexes() {
  try {
    await Treasure.collection.dropIndex('markerId_1');
  } catch (error) {
    // 索引不存在时忽略
  }
  await Treasure.syncIndexes();
}

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI 未配置');
  await mongoose.connect(uri);
  console.log('MongoDB connected');

  const { school } = await ensureDefaultSchool();
  console.log(`默认校区：${school.name}（${school.code} / ${school._id}）`);

  const treasures = await backfillTreasures(school._id);
  const tasks = await backfillTasks(school._id);
  const users = await backfillUsers(school._id);
  const roles = await backfillRoles();
  await rebuildTreasureIndexes();

  console.log(`回填宝藏：${treasures} 条`);
  console.log(`回填任务：${tasks} 条`);
  console.log(`回填用户：${users} 条`);
  console.log(`角色迁移：升级超级管理员 ${roles.promoted} 个，补写普通角色 ${roles.filled} 个`);
  console.log('索引已重建：(schoolId, markerId) 复合唯一');
  console.log('✅ 多校区迁移完成（可重复执行）');

  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error('多校区迁移失败：', error);
  try {
    await mongoose.disconnect();
  } catch (err) {
    // 忽略断开失败
  }
  process.exit(1);
});
