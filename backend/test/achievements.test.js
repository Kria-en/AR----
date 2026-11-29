const test = require('node:test');
const assert = require('node:assert/strict');

const { evaluateAchievements, describeAchievements } = require('../src/utils/achievements');
const { activityAppliesToTreasure, isNewUser } = require('../src/services/activityReward');

function makeUser(overrides = {}) {
  return {
    points: 0,
    unlockedTreasures: [],
    completedTasks: [],
    achievements: [],
    ...overrides
  };
}

test('解锁第一个宝藏会获得成就和奖励积分', () => {
  const user = makeUser({ unlockedTreasures: ['t1'] });
  // 固定为白天：夜间运行会额外触发“夜行者”隐藏成就，导致积分断言不稳定
  const unlocked = evaluateAchievements(user, {
    totalTreasures: 5,
    now: new Date('2026-01-01T12:00:00')
  });

  const first = unlocked.find((item) => item.id === 'first_treasure');
  assert.ok(first);
  assert.equal(first.category, 'explore');
  assert.equal(first.rewardPoints, 10);
  assert.equal(user.points, 10);
  assert.equal(user.achievements.length, 1);
});

test('解锁全部宝藏需要 totalTreasures 匹配', () => {
  const user = makeUser({ unlockedTreasures: ['t1', 't2', 't3'] });
  const unlocked = evaluateAchievements(user, { totalTreasures: 5 });
  assert.equal(unlocked.some((item) => item.id === 'collector_all'), false);

  const fullUser = makeUser({ unlockedTreasures: ['t1', 't2', 't3'] });
  const full = evaluateAchievements(fullUser, { totalTreasures: 3 });
  assert.ok(full.some((item) => item.id === 'collector_all'));
});

test('隐藏成就按时间与活动条件触发', () => {
  const night = new Date('2026-01-01T23:30:00');
  const user = makeUser({ unlockedTreasures: ['t1'] });
  const unlocked = evaluateAchievements(user, { totalTreasures: 5, now: night });
  assert.ok(unlocked.some((item) => item.id === 'night_owl'));

  const dayUser = makeUser({ unlockedTreasures: ['t1'] });
  const day = evaluateAchievements(dayUser, {
    totalTreasures: 5,
    now: new Date('2026-01-01T12:00:00')
  });
  assert.equal(day.some((item) => item.id === 'night_owl'), false);

  const activityUser = makeUser({ unlockedTreasures: ['t1'] });
  const inActivity = evaluateAchievements(activityUser, {
    totalTreasures: 5,
    activity: { _id: 'a1' },
    now: new Date('2026-01-01T12:00:00')
  });
  assert.ok(inActivity.some((item) => item.id === 'activity_hunter'));
});

test('未解锁的隐藏成就在列表中打码', () => {
  const list = describeAchievements(makeUser(), { totalTreasures: 5 });
  const hidden = list.find((item) => item.id === 'night_owl');
  assert.equal(hidden.unlocked, false);
  assert.equal(hidden.name, '隐藏成就');
  assert.equal(hidden.percent, 0);
  assert.equal(hidden.target, 0);
});

test('成就口径按分类返回', () => {
  const list = describeAchievements(makeUser(), { totalTreasures: 5 });
  const categories = [...new Set(list.map((item) => item.categoryName))];
  assert.deepEqual(categories, ['探索', '解谜', '剧情', '积分', '社交', '特殊']);
});

test('活动适用范围与新人判定', () => {
  const activity = { scope: 'treasures', treasureIds: ['t1'] };
  assert.equal(activityAppliesToTreasure(activity, 't1'), true);
  assert.equal(activityAppliesToTreasure(activity, 't2'), false);
  assert.equal(activityAppliesToTreasure({ scope: 'all' }, 't2'), true);

  assert.equal(isNewUser(makeUser()), true);
  assert.equal(isNewUser(makeUser({ unlockedTreasures: ['t1'] })), false);
  assert.equal(isNewUser(makeUser({ completedTasks: ['task1'] })), false);
});
