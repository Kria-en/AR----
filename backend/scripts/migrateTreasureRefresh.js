const mongoose = require('mongoose');
require('dotenv').config();

const Treasure = require('../src/models/Treasure');
const User = require('../src/models/User');

// 一次性迁移：
// 1. 常规宝藏开启 30 天刷新周期，到期后重新锁定，避免校园地标被一次性识别完；
// 2. 活动专属/竞赛宝藏保持不刷新（refreshDays = 0），避免活动期内重复刷分；
// 3. 为历史解锁补上时间戳（从迁移时刻起算），已解锁的宝藏不会立刻被重置。
async function migrate() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB');

    const regular = await Treasure.updateMany(
      { refreshDays: { $exists: false }, activityId: null, isCompetition: { $ne: true } },
      { $set: { refreshDays: 30 } }
    );
    const special = await Treasure.updateMany(
      {
        refreshDays: { $exists: false },
        $or: [{ activityId: { $ne: null } }, { isCompetition: true }]
      },
      { $set: { refreshDays: 0 } }
    );

    // 历史数据只有解锁数组、没有时间戳，这里统一记为迁移时刻
    const now = new Date();
    let patchedUsers = 0;
    const cursor = User.find({ unlockedTreasures: { $ne: [] } })
      .select('unlockedTreasures treasureUnlockAt')
      .cursor();
    for await (const user of cursor) {
      const map = user.treasureUnlockAt || new Map();
      let changed = false;
      for (const treasureId of user.unlockedTreasures) {
        const key = String(treasureId);
        if (!map.get(key)) {
          map.set(key, now);
          changed = true;
        }
      }
      if (changed) {
        user.treasureUnlockAt = map;
        await user.save();
        patchedUsers += 1;
      }
    }

    console.log(`常规宝藏开启 30 天刷新：${regular.modifiedCount} 个`);
    console.log(`活动/竞赛宝藏设为不刷新：${special.modifiedCount} 个`);
    console.log(`历史解锁补齐时间戳：${patchedUsers} 个用户`);
    process.exit(0);
  } catch (error) {
    console.error('迁移失败:', error);
    process.exit(1);
  }
}

migrate();
