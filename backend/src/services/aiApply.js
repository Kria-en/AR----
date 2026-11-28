// 采纳 AI 草稿：写入故事碎片并用 AI 任务替换旧 AI 任务（人工任务保留）。
const Task = require('../models/Task');

async function applyDraftToTreasure(treasure, draft) {
  const { storyFragment, tasks } = draft;
  treasure.storyFragment = storyFragment;
  await treasure.save();

  const removed = await Task.deleteMany({ treasure: treasure._id, source: 'ai' });
  const created = await Task.insertMany(
    tasks.map((task) => ({
      treasure: treasure._id,
      type: task.type,
      question: task.question,
      ...(task.options ? { options: task.options } : {}),
      answer: task.answer,
      hint: task.hint,
      explanation: task.explanation,
      rewardPoints: task.rewardPoints,
      difficulty: task.difficulty,
      source: 'ai',
      aiGraded: task.type !== 'quiz' || !task.options || task.options.length === 0,
      isActive: true
    }))
  );

  return {
    treasure,
    tasks: created,
    replaced: removed.deletedCount,
    created: created.length
  };
}

module.exports = { applyDraftToTreasure };
