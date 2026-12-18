// 宝藏周期刷新：常规宝藏每 refreshDays 天重新锁定，可再次识别解锁并得分；
// 避免校园内的地标被一次性识别完后再也没有可玩的目标。
// User.unlockedTreasures 仍保留为终身历史（成就/章节/统计依赖），
// 「本周期是否已解锁」由 User.treasureUnlockAt 的时间戳判断。
const Treasure = require('../models/Treasure');

const DAY_MS = 24 * 60 * 60 * 1000;

// 刷新周期（天）：0 表示永不刷新
function refreshDaysOf(treasure) {
  const days = Number(treasure && treasure.refreshDays);
  return Number.isFinite(days) && days > 0 ? days : 0;
}

// 读取用户对某个宝藏的最近解锁时间，兼容 Map 与普通对象两种形态
function unlockAtOf(user, treasureId) {
  const map = user && user.treasureUnlockAt;
  if (!map) return null;
  const key = String(treasureId);
  const value = typeof map.get === 'function' ? map.get(key) : map[key];
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

// 本周期内是否已解锁：永不刷新的宝藏只看历史，刷新过的宝藏看最近一次解锁时间
function isUnlockedInCycle(user, treasure, now = Date.now()) {
  const treasureId = treasure && (treasure._id || treasure);
  const inHistory = (user && user.unlockedTreasures ? user.unlockedTreasures : []).some(
    (id) => String(id) === String(treasureId)
  );
  if (!inHistory) return false;
  const refreshDays = refreshDaysOf(treasure);
  if (!refreshDays) return true;
  const unlockedAt = unlockAtOf(user, treasureId);
  // 历史数据没有时间戳时视为已进入新周期，允许重新解锁
  if (!unlockedAt) return false;
  return now - unlockedAt.getTime() < refreshDays * DAY_MS;
}

// 原子领取条件：刷新期内的宝藏要求时间戳缺失或已过期，否则要求历史中不存在
function claimFilter(userId, treasure, now = Date.now()) {
  const refreshDays = refreshDaysOf(treasure);
  const filter = { _id: userId };
  if (!refreshDays) {
    filter.unlockedTreasures = { $ne: treasure._id };
    return filter;
  }
  const key = `treasureUnlockAt.${treasure._id}`;
  filter.$or = [
    { [key]: { $exists: false } },
    { [key]: { $lt: new Date(now - refreshDays * DAY_MS) } }
  ];
  return filter;
}

// 领取时的写入内容：始终记录时间戳，历史解锁数组只增不减
function claimUpdate(treasure, extra = {}) {
  return {
    $addToSet: { unlockedTreasures: treasure._id },
    $set: { [`treasureUnlockAt.${treasure._id}`]: new Date() },
    ...extra
  };
}

// 当前周期有效的解锁列表：接口下发给前端用于地图/AR 的「已解锁」展示
async function activeUnlockIds(user) {
  const history = (user && user.unlockedTreasures) || [];
  if (history.length === 0) return [];
  const refreshable = await Treasure.find({ _id: { $in: history }, refreshDays: { $gt: 0 } })
    .select('refreshDays')
    .lean();
  if (refreshable.length === 0) return history;
  const now = Date.now();
  const expired = new Set(
    refreshable
      .filter((treasure) => {
        const unlockedAt = unlockAtOf(user, treasure._id);
        return !unlockedAt || now - unlockedAt.getTime() >= refreshDaysOf(treasure) * DAY_MS;
      })
      .map((treasure) => String(treasure._id))
  );
  if (expired.size === 0) return history;
  return history.filter((id) => !expired.has(String(id)));
}

module.exports = {
  DAY_MS,
  refreshDaysOf,
  unlockAtOf,
  isUnlockedInCycle,
  claimFilter,
  claimUpdate,
  activeUnlockIds
};
