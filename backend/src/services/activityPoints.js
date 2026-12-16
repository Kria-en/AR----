// 限时活动积分：活动专属宝藏产出，只在该活动期内有效，兑换限时奖励时原子扣减。
const ActivityPoint = require('../models/ActivityPoint');

function isActivityLive(activity, now = new Date()) {
  if (!activity) return false;
  if (activity.isActive === false) return false;
  const start = activity.startAt ? new Date(activity.startAt).getTime() : 0;
  const end = activity.endAt ? new Date(activity.endAt).getTime() : 0;
  const current = now.getTime();
  return current >= start && current <= end;
}

async function getBalance(activityId, userId) {
  if (!activityId || !userId) return 0;
  const record = await ActivityPoint.findOne({ activityId, userId }).select('points').lean();
  return record ? Math.max(0, Number(record.points) || 0) : 0;
}

// 发放活动积分：同一用户在同一活动下只有一条记录，$inc 保证并发安全
async function addPoints({ activityId, userId, schoolId, points }) {
  const delta = Math.max(0, Number(points) || 0);
  if (!activityId || !userId || delta <= 0) return getBalance(activityId, userId);
  const record = await ActivityPoint.findOneAndUpdate(
    { activityId, userId },
    {
      $inc: { points: delta },
      $setOnInsert: { activityId, userId, schoolId: schoolId || null }
    },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
  return Math.max(0, Number(record.points) || 0);
}

// 扣减活动积分：余额不足时返回 null，不产生任何写入
async function deductPoints({ activityId, userId, points }) {
  const need = Math.max(0, Number(points) || 0);
  if (!activityId || !userId) return null;
  const record = await ActivityPoint.findOneAndUpdate(
    { activityId, userId, points: { $gte: need } },
    { $inc: { points: -need } },
    { new: true }
  );
  if (!record) return null;
  return Math.max(0, Number(record.points) || 0);
}

// 回滚已扣减的活动积分（库存扣减失败等场景）
async function restorePoints({ activityId, userId, points }) {
  const delta = Math.max(0, Number(points) || 0);
  if (!activityId || !userId || delta <= 0) return getBalance(activityId, userId);
  return addPoints({ activityId, userId, points: delta });
}

module.exports = { isActivityLive, getBalance, addPoints, deductPoints, restorePoints };
