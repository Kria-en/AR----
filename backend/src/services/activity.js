// 活动加成：查询当前校区进行中的活动并给出积分倍率。
const Activity = require('../models/Activity');

async function getActiveActivity(schoolId, now = new Date()) {
  if (!schoolId) return null;
  return Activity.findOne({
    schoolId,
    isActive: true,
    startAt: { $lte: now },
    endAt: { $gte: now }
  })
    .sort({ startAt: -1 })
    .lean();
}

// 当前校区全部进行中的活动（首页可同时展示积分活动与组队活动）
async function listActiveActivities(schoolId, now = new Date()) {
  if (!schoolId) return [];
  return Activity.find({
    schoolId,
    isActive: true,
    startAt: { $lte: now },
    endAt: { $gte: now }
  })
    .sort({ startAt: -1 })
    .lean();
}

function multiplierOf(activity) {
  const value = activity && Number(activity.rewardMultiplier);
  return Number.isFinite(value) && value >= 1 ? value : 1;
}

// 当前校区进行中的实时竞赛（用于解锁后广播进度）
async function getActiveRaceActivity(schoolId, now = new Date()) {
  if (!schoolId) return null;
  return Activity.findOne({
    schoolId,
    type: 'race',
    isActive: true,
    startAt: { $lte: now },
    endAt: { $gte: now }
  })
    .sort({ startAt: -1 })
    .lean();
}

module.exports = {
  getActiveActivity,
  listActiveActivities,
  multiplierOf,
  getActiveRaceActivity
};
