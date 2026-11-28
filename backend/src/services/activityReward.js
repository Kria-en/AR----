// 活动奖励计算：倍率、固定加分、适用范围、人群与次数限制。
const EventLog = require('../models/EventLog');

function activityAppliesToTreasure(activity, treasureId) {
  if (!activity) return false;
  if (activity.scope !== 'treasures') return true;
  const ids = (activity.treasureIds || []).map((id) => String(id));
  return ids.includes(String(treasureId));
}

function isNewUser(user) {
  return (
    (user.unlockedTreasures || []).length === 0 && (user.completedTasks || []).length === 0
  );
}

/**
 * 计算一次解锁/答题最终获得的积分。
 * 不满足活动条件时返回基础积分，activityId 为空表示本次不计入活动次数。
 */
async function rewardFor({ user, activity, treasureId, basePoints }) {
  const base = Math.max(0, Number(basePoints) || 0);
  const none = { points: base, multiplier: 1, bonus: 0, activityId: null };
  if (!activity) return none;
  if (!activityAppliesToTreasure(activity, treasureId)) return none;
  if (activity.audience === 'new' && !isNewUser(user)) return none;

  const maxRewards = Number(activity.maxRewardsPerUser) || 0;
  if (maxRewards > 0) {
    const count = await EventLog.countDocuments({
      userId: user._id,
      activityId: activity._id,
      type: { $in: ['unlock', 'answer'] }
    });
    if (count >= maxRewards) return none;
  }

  const multiplier = Math.max(1, Number(activity.rewardMultiplier) || 1);
  const bonus = Math.max(0, Number(activity.bonusPoints) || 0);
  return {
    points: Math.round(base * multiplier) + bonus,
    multiplier,
    bonus,
    activityId: activity._id
  };
}

module.exports = { activityAppliesToTreasure, isNewUser, rewardFor };
