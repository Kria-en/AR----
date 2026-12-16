// 跨校积分策略：积分只奖励「人到现场做的事」。
// 访客（浏览校区 ≠ 账号归属校区）只能在当前浏览校区实地解锁宝藏获得积分；
// 答题、签到、跨校区邀请等非实地点位行为一律不计分，但进度与徽章照常保留。
function isVisitor(req) {
  return Boolean(req && req.isVisitor);
}

// 访客解锁得分的前提：宝藏显式开启定位校验且配置了坐标。
// 未配置定位的宝藏对访客只发徽章不发分，避免管理员漏配后出现远程刷分。
function isTreasureRewardableForVisitor(treasure) {
  const location = treasure && treasure.location;
  return Boolean(
    treasure &&
      treasure.requireLocation &&
      location &&
      typeof location.lat === 'number' &&
      typeof location.lng === 'number'
  );
}

function visitorTreasureReward(req, treasure, points) {
  const value = Math.max(0, Number(points) || 0);
  if (!isVisitor(req)) return value;
  return isTreasureRewardableForVisitor(treasure) ? value : 0;
}

// 答题、签到等非实地点位奖励：访客一律 0 分
function visitorBlockedReward(req, points) {
  if (isVisitor(req)) return 0;
  return Math.max(0, Number(points) || 0);
}

// 邀请好友奖励：仅双方同校区才发放，避免现场互加好友刷邀请分
function canAwardInvite(userA, userB) {
  const schoolA = userA && userA.schoolId ? String(userA.schoolId) : '';
  const schoolB = userB && userB.schoolId ? String(userB.schoolId) : '';
  return Boolean(schoolA && schoolB && schoolA === schoolB);
}

module.exports = {
  isVisitor,
  isTreasureRewardableForVisitor,
  visitorTreasureReward,
  visitorBlockedReward,
  canAwardInvite
};
