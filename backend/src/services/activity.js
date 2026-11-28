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

function multiplierOf(activity) {
  const value = activity && Number(activity.rewardMultiplier);
  return Number.isFinite(value) && value >= 1 ? value : 1;
}

module.exports = { getActiveActivity, multiplierOf };
