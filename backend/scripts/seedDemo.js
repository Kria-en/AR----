// 演示数据种子（幂等，可重复执行）
// 用法：
//   npm run seed              # 写入 AI 人格与演示账号，保留现有题目
//   npm run seed -- --offline # 额外用本地预置内容生成 AI 题目（断网演示用）
const mongoose = require('mongoose');
require('dotenv').config();

const User = require('../src/models/User');
const Treasure = require('../src/models/Treasure');
const Task = require('../src/models/Task');
const { PRESETS, mockDraft } = require('../src/services/aiMock');

const OFFLINE = process.argv.includes('--offline');

async function ensureDemoUser() {
  const existing = await User.findOne({ username: 'demo' });
  if (existing) {
    // 只补齐演示需要的字段，不覆盖用户自己改过的昵称/积分
    if (!existing.nickname) existing.nickname = '寻宝体验官';
    if (!existing.studentId) existing.studentId = '2026001';
    await existing.save();
    return 'exists';
  }

  await new User({
    username: 'demo',
    passwordHash: 'demo123',
    nickname: '寻宝体验官',
    studentId: '2026001',
    points: 0,
    isAdmin: false
  }).save();
  return 'created';
}

async function ensureAdminFlag() {
  const result = await User.updateOne(
    { username: 'admin', isAdmin: { $ne: true } },
    { $set: { isAdmin: true } }
  );
  return result.modifiedCount;
}

async function seedTreasures() {
  const treasures = await Treasure.find({}).sort({ markerId: 1 });
  const summary = { personas: 0, skipped: 0, tasks: 0 };

  for (const treasure of treasures) {
    const preset = PRESETS[treasure.markerId];

    if (preset) {
      treasure.aiPersona = preset.persona;
      // 只在没有故事时补写，避免覆盖管理员已经编辑过的内容
      if (!treasure.storyFragment) treasure.storyFragment = preset.storyFragment;
      await treasure.save();
      summary.personas += 1;
    } else {
      summary.skipped += 1;
    }

    if (!OFFLINE) continue;

    // 断网演示：用预置内容生成 3 道题，重复执行不会累加
    const draft = mockDraft(treasure);
    await Task.deleteMany({ treasure: treasure._id, source: 'ai' });
    const created = await Task.insertMany(
      draft.tasks.map((task) => ({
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
        aiGraded: task.type !== 'quiz',
        isActive: true
      }))
    );
    summary.tasks += created.length;
  }

  return summary;
}

async function main() {
  await mongoose.connect(process.env.MONGODB_URI);
  console.log('MongoDB connected');

  const demo = await ensureDemoUser();
  const adminFixed = await ensureAdminFlag();
  const summary = await seedTreasures();

  console.log(`\n演示账号：demo / demo123（${demo}）`);
  console.log(`管理员标记修正：${adminFixed} 条`);
  console.log(`AI 人格写入：${summary.personas} 个，跳过（无预置内容）：${summary.skipped} 个`);
  if (OFFLINE) {
    console.log(`离线题目写入：${summary.tasks} 道（已替换旧的 AI 题目）`);
  } else {
    console.log('题目未改动；如需断网演示，运行：npm run seed -- --offline');
  }
  console.log('\n✅ 演示数据就绪');
  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error('种子数据写入失败：', error);
  try {
    await mongoose.disconnect();
  } catch (err) {
    // 忽略断开失败
  }
  process.exit(1);
});
