// 活动 ↔ 宝藏 的绑定关系有两个编辑入口：活动的「适用宝藏」与宝藏的「归属限时活动」。
// 任一侧保存后同步另一侧，保证 activity.treasureIds 与 treasure.activityId 始终一致：
// - treasure.activityId 决定解锁时是否产出该活动的限时积分
// - activity.treasureIds 决定活动加成适用范围、竞赛赛场点位与竞赛统计口径
const Activity = require('../models/Activity');
const Treasure = require('../models/Treasure');

// 宝藏只能归属一个限时活动：被认领后从其他活动的适用宝藏列表移除，避免同一宝藏被两个活动重复统计
async function claimTreasures(activityId, ids) {
  if (!ids || ids.length === 0) return;
  await Activity.updateMany(
    { _id: { $ne: activityId }, treasureIds: { $in: ids } },
    { $pull: { treasureIds: { $in: ids } } }
  );
}

// 活动保存后：按勾选结果回写宝藏的归属活动；活动不限定宝藏（scope=all）时清空其名下所有宝藏
async function syncFromActivity(activity) {
  const selected = activity.scope === 'treasures' ? activity.treasureIds || [] : [];
  const ids = selected.map((id) => String(id));
  await Treasure.updateMany(
    { activityId: activity._id, _id: { $nin: ids } },
    { $set: { activityId: null } }
  );
  if (ids.length > 0) {
    await Treasure.updateMany({ _id: { $in: ids } }, { $set: { activityId: activity._id } });
    await claimTreasures(activity._id, ids);
  }
}

// 宝藏保存后：加入新活动的适用宝藏列表，并从原活动的列表中移出
async function syncFromTreasure(treasure, previousActivityId) {
  const nextId = treasure.activityId ? String(treasure.activityId) : '';
  const prevId = previousActivityId ? String(previousActivityId) : '';
  if (prevId && prevId !== nextId) {
    await Activity.updateOne({ _id: prevId }, { $pull: { treasureIds: treasure._id } });
  }
  if (!nextId) return;
  await Activity.updateOne({ _id: nextId }, { $addToSet: { treasureIds: treasure._id } });
  await claimTreasures(nextId, [String(treasure._id)]);
}

// 活动删除：解除其名下宝藏的归属，避免解锁时命中已失效的活动
async function detachActivity(activityId) {
  await Treasure.updateMany({ activityId }, { $set: { activityId: null } });
}

// 宝藏删除：从活动的适用宝藏列表移除，避免竞赛打卡点位统计到已删除的宝藏
async function detachTreasure(treasureId) {
  await Activity.updateMany({ treasureIds: treasureId }, { $pull: { treasureIds: treasureId } });
}

module.exports = { syncFromActivity, syncFromTreasure, detachActivity, detachTreasure };
