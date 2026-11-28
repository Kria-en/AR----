// 校区内容复制：把源校区的宝藏与任务复制到目标校区（不含用户与活动记录）
const Treasure = require('../models/Treasure');
const Task = require('../models/Task');

// 生成目标校区内不冲突的 markerId
async function uniqueMarkerId(schoolId, base) {
  let candidate = base;
  let index = 0;
  // 上限保护，避免异常数据导致死循环
  while (index < 50) {
    const exists = await Treasure.exists({ schoolId, markerId: candidate });
    if (!exists) return candidate;
    index += 1;
    candidate = index === 1 ? `${base}-copy` : `${base}-copy${index}`;
  }
  return `${base}-copy-${Date.now()}`;
}

/**
 * 复制校区内容。
 * 返回 { treasures: {created, skipped}, tasks: {created, skipped} }。
 */
async function copySchoolContent(sourceSchoolId, targetSchoolId) {
  const sourceTreasures = await Treasure.find({ schoolId: sourceSchoolId });
  const result = {
    treasures: { created: 0, skipped: 0 },
    tasks: { created: 0, skipped: 0 }
  };
  const idMap = new Map();

  for (const item of sourceTreasures) {
    const existing = await Treasure.findOne({
      schoolId: targetSchoolId,
      markerId: item.markerId
    }).select('_id');
    if (existing) {
      idMap.set(String(item._id), existing._id);
      result.treasures.skipped += 1;
      continue;
    }

    const markerId = await uniqueMarkerId(targetSchoolId, item.markerId);
    const data = item.toObject();
    delete data._id;
    const copy = await Treasure.create({
      ...data,
      schoolId: targetSchoolId,
      markerId,
      createdAt: new Date()
    });
    idMap.set(String(item._id), copy._id);
    result.treasures.created += 1;
  }

  const sourceIds = Array.from(idMap.keys());
  const sourceTasks = await Task.find({
    schoolId: sourceSchoolId,
    treasure: { $in: sourceIds }
  });

  for (const task of sourceTasks) {
    const targetTreasureId = idMap.get(String(task.treasure));
    if (!targetTreasureId) continue;

    const existing = await Task.findOne({
      schoolId: targetSchoolId,
      treasure: targetTreasureId,
      question: task.question
    }).select('_id');
    if (existing) {
      result.tasks.skipped += 1;
      continue;
    }

    const data = task.toObject();
    delete data._id;
    await Task.create({
      ...data,
      schoolId: targetSchoolId,
      treasure: targetTreasureId,
      createdAt: new Date()
    });
    result.tasks.created += 1;
  }

  return result;
}

module.exports = { copySchoolContent, uniqueMarkerId };
