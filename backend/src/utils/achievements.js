// 成就规则：基于用户已有统计自动判定，命中即写入 user.achievements
// target / current 用于计算成就进度，test 用于判定是否达成
const RULES = [
  {
    id: 'first_treasure',
    name: '初出茅庐',
    description: '解锁第一个宝藏',
    target: () => 1,
    current: (user) => (user.unlockedTreasures || []).length,
    test: (user) => (user.unlockedTreasures || []).length >= 1
  },
  {
    id: 'collector_3',
    name: '寻宝达人',
    description: '解锁 3 个宝藏',
    target: () => 3,
    current: (user) => (user.unlockedTreasures || []).length,
    test: (user) => (user.unlockedTreasures || []).length >= 3
  },
  {
    id: 'collector_all',
    name: '校园通',
    description: '解锁全部宝藏',
    target: (user, totalTreasures) => totalTreasures || 0,
    current: (user) => (user.unlockedTreasures || []).length,
    test: (user, totalTreasures) =>
      totalTreasures > 0 && (user.unlockedTreasures || []).length >= totalTreasures
  },
  {
    id: 'task_master',
    name: '解谜高手',
    description: '完成 5 个任务',
    target: () => 5,
    current: (user) => (user.completedTasks || []).length,
    test: (user) => (user.completedTasks || []).length >= 5
  },
  {
    id: 'points_100',
    name: '百分玩家',
    description: '积分达到 100',
    target: () => 100,
    current: (user) => user.points || 0,
    test: (user) => (user.points || 0) >= 100
  }
];

/**
 * 评估成就，返回本次新获得的成就数组，并写入 user.achievements。
 * 调用方需在 user.save() 之前调用。
 */
function evaluateAchievements(user, options = {}) {
  const totalTreasures = options.totalTreasures || 0;
  if (!Array.isArray(user.achievements)) user.achievements = [];
  const owned = new Set(user.achievements.map((a) => a.id));
  const newlyUnlocked = [];

  for (const rule of RULES) {
    if (owned.has(rule.id)) continue;
    let passed = false;
    try {
      passed = Boolean(rule.test(user, totalTreasures));
    } catch (err) {
      passed = false;
    }
    if (passed) {
      const record = {
        id: rule.id,
        name: rule.name,
        description: rule.description,
        unlockedAt: new Date()
      };
      user.achievements.push(record);
      owned.add(rule.id);
      newlyUnlocked.push(record);
    }
  }

  return newlyUnlocked;
}

/**
 * 返回全部成就的解锁状态与进度，用于个人中心展示。
 */
function describeAchievements(user, options = {}) {
  const totalTreasures = options.totalTreasures || 0;
  const unlockedMap = new Map((user.achievements || []).map((a) => [a.id, a]));

  return RULES.map((rule) => {
    const record = unlockedMap.get(rule.id);
    let target = 0;
    let rawCurrent = 0;
    try {
      target = Math.max(0, Number(rule.target(user, totalTreasures)) || 0);
      rawCurrent = Math.max(0, Number(rule.current(user, totalTreasures)) || 0);
    } catch (err) {
      target = 0;
      rawCurrent = 0;
    }
    // 进度不超过目标值
    const current = target > 0 ? Math.min(rawCurrent, target) : 0;

    return {
      id: rule.id,
      name: rule.name,
      description: rule.description,
      target,
      current,
      percent: target > 0 ? Math.round((current / target) * 100) : 0,
      unlocked: Boolean(record),
      unlockedAt: record ? record.unlockedAt : null
    };
  });
}

module.exports = { RULES, evaluateAchievements, describeAchievements };
