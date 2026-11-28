// 成就规则：基于用户已有统计自动判定，命中即写入 user.achievements 并发放奖励积分。
// target / current 用于计算进度，test 用于判定是否达成。
const CATEGORY_ORDER = ['explore', 'puzzle', 'chapter', 'points', 'social', 'special'];
const CATEGORY_NAMES = {
  explore: '探索',
  puzzle: '解谜',
  chapter: '剧情',
  points: '积分',
  social: '社交',
  special: '特殊'
};

const countUnlocked = (user) => (user.unlockedTreasures || []).length;
const countTasks = (user) => (user.completedTasks || []).length;

const RULES = [
  {
    id: 'first_treasure',
    name: '初出茅庐',
    description: '解锁第一个宝藏',
    category: 'explore',
    rewardPoints: 10,
    target: () => 1,
    current: countUnlocked,
    test: (user) => countUnlocked(user) >= 1
  },
  {
    id: 'collector_3',
    name: '寻宝达人',
    description: '解锁 3 个宝藏',
    category: 'explore',
    rewardPoints: 15,
    target: () => 3,
    current: countUnlocked,
    test: (user) => countUnlocked(user) >= 3
  },
  {
    id: 'collector_5',
    name: '校园探险家',
    description: '解锁 5 个宝藏',
    category: 'explore',
    rewardPoints: 20,
    target: () => 5,
    current: countUnlocked,
    test: (user) => countUnlocked(user) >= 5
  },
  {
    id: 'collector_all',
    name: '校园通',
    description: '解锁当前校区全部宝藏',
    category: 'explore',
    rewardPoints: 50,
    target: (user, options) => options.totalTreasures || 0,
    current: countUnlocked,
    test: (user, options) =>
      options.totalTreasures > 0 && countUnlocked(user) >= options.totalTreasures
  },
  {
    id: 'task_first',
    name: '初次解谜',
    description: '完成第一个任务',
    category: 'puzzle',
    rewardPoints: 10,
    target: () => 1,
    current: countTasks,
    test: (user) => countTasks(user) >= 1
  },
  {
    id: 'task_5',
    name: '解谜高手',
    description: '完成 5 个任务',
    category: 'puzzle',
    rewardPoints: 20,
    target: () => 5,
    current: countTasks,
    test: (user) => countTasks(user) >= 5
  },
  {
    id: 'task_10',
    name: '谜题终结者',
    description: '完成 10 个任务',
    category: 'puzzle',
    rewardPoints: 30,
    target: () => 10,
    current: countTasks,
    test: (user) => countTasks(user) >= 10
  },
  {
    id: 'chapter_first',
    name: '序章开启',
    description: '完成第一章主线剧情',
    category: 'chapter',
    rewardPoints: 20,
    target: () => 1,
    current: (user, options) => options.chaptersCompleted || 0,
    test: (user, options) => (options.chaptersCompleted || 0) >= 1
  },
  {
    id: 'chapter_all',
    name: '主线通关',
    description: '完成当前校区全部主线章节',
    category: 'chapter',
    rewardPoints: 50,
    target: (user, options) => options.totalChapters || 1,
    current: (user, options) => options.chaptersCompleted || 0,
    test: (user, options) =>
      (options.totalChapters || 0) > 0 &&
      (options.chaptersCompleted || 0) >= options.totalChapters
  },
  {
    id: 'friend_first',
    name: '广结好友',
    description: '添加第一位好友',
    category: 'social',
    rewardPoints: 10,
    target: () => 1,
    current: (user) => (user.friends || []).length,
    test: (user) => (user.friends || []).length >= 1
  },
  {
    id: 'points_100',
    name: '百分玩家',
    description: '积分达到 100',
    category: 'points',
    rewardPoints: 10,
    target: () => 100,
    current: (user) => user.points || 0,
    test: (user) => (user.points || 0) >= 100
  },
  {
    id: 'points_300',
    name: '寻宝富翁',
    description: '积分达到 300',
    category: 'points',
    rewardPoints: 25,
    target: () => 300,
    current: (user) => user.points || 0,
    test: (user) => (user.points || 0) >= 300
  },
  {
    id: 'points_600',
    name: '传奇收藏家',
    description: '积分达到 600',
    category: 'points',
    rewardPoints: 40,
    target: () => 600,
    current: (user) => user.points || 0,
    test: (user) => (user.points || 0) >= 600
  },
  {
    id: 'difficulty_3',
    name: '挑战者',
    description: '解锁一个难度 3 星及以上的宝藏',
    category: 'special',
    rewardPoints: 20,
    target: () => 1,
    current: (user, options) => (Number(options.treasure?.difficulty) >= 3 ? 1 : 0),
    test: (user, options) => Number(options.treasure?.difficulty) >= 3
  },
  {
    id: 'night_owl',
    name: '夜行者',
    description: '在 22:00 - 05:59 之间解锁宝藏',
    category: 'special',
    rewardPoints: 20,
    hidden: true,
    target: () => 1,
    current: (user, options) => (isNight(options.now) ? 1 : 0),
    test: (user, options) => isNight(options.now)
  },
  {
    id: 'early_bird',
    name: '早起的鸟儿',
    description: '在 05:00 - 07:59 之间解锁宝藏',
    category: 'special',
    rewardPoints: 20,
    hidden: true,
    target: () => 1,
    current: (user, options) => (isMorning(options.now) ? 1 : 0),
    test: (user, options) => isMorning(options.now)
  },
  {
    id: 'activity_hunter',
    name: '活动猎手',
    description: '在活动期间解锁宝藏',
    category: 'special',
    rewardPoints: 25,
    hidden: true,
    target: () => 1,
    current: (user, options) => (options.activity ? 1 : 0),
    test: (user, options) => Boolean(options.activity)
  },
  {
    id: 'checkin_star',
    name: '签到新星',
    description: '完成一次活动签到',
    category: 'special',
    rewardPoints: 10,
    target: () => 1,
    current: (user, options) => (options.checkedIn ? 1 : 0),
    test: (user, options) => Boolean(options.checkedIn)
  },
  {
    id: 'checkin_3',
    name: '活动常客',
    description: '累计完成 3 次活动签到',
    category: 'special',
    rewardPoints: 15,
    target: () => 3,
    current: (user, options) => options.checkinCount || 0,
    test: (user, options) => (options.checkinCount || 0) >= 3
  },
  {
    id: 'shop_first',
    name: '兑换达人',
    description: '在积分商城完成首次兑换',
    category: 'special',
    rewardPoints: 10,
    target: () => 1,
    current: (user, options) => options.redemptionCount || 0,
    test: (user, options) => (options.redemptionCount || 0) >= 1
  }
];

function isNight(now) {
  const hour = (now instanceof Date ? now : new Date()).getHours();
  return hour >= 22 || hour < 6;
}

function isMorning(now) {
  const hour = (now instanceof Date ? now : new Date()).getHours();
  return hour >= 5 && hour < 8;
}

/**
 * 评估成就，返回本次新获得的成就数组，并写入 user.achievements。
 * 达成成就会直接把奖励积分加到 user.points，调用方需在 user.save() 之前调用。
 *
 * options: { totalTreasures, treasure, activity, checkedIn, now }
 */
function evaluateAchievements(user, options = {}) {
  const ctx = {
    totalTreasures: options.totalTreasures || 0,
    treasure: options.treasure || null,
    activity: options.activity || null,
    checkedIn: Boolean(options.checkedIn),
    chaptersCompleted: options.chaptersCompleted || 0,
    totalChapters: options.totalChapters || 0,
    checkinCount: options.checkinCount || 0,
    redemptionCount: options.redemptionCount || 0,
    now: options.now instanceof Date ? options.now : new Date()
  };

  if (!Array.isArray(user.achievements)) user.achievements = [];
  const owned = new Set(user.achievements.map((a) => a.id));
  const newlyUnlocked = [];

  for (const rule of RULES) {
    if (owned.has(rule.id)) continue;
    let passed = false;
    try {
      passed = Boolean(rule.test(user, ctx));
    } catch (err) {
      passed = false;
    }
    if (passed) {
      const rewardPoints = Number(rule.rewardPoints) || 0;
      const record = {
        id: rule.id,
        name: rule.name,
        description: rule.description,
        category: rule.category,
        rewardPoints,
        unlockedAt: new Date()
      };
      user.achievements.push(record);
      user.points = (user.points || 0) + rewardPoints;
      owned.add(rule.id);
      newlyUnlocked.push(record);
    }
  }

  return newlyUnlocked;
}

/**
 * 返回全部成就的解锁状态与进度，用于个人中心展示。
 * 未解锁的隐藏成就只显示占位信息。
 */
function describeAchievements(user, options = {}) {
  const ctx = {
    totalTreasures: options.totalTreasures || 0,
    chaptersCompleted: options.chaptersCompleted || 0,
    totalChapters: options.totalChapters || 0,
    checkinCount: options.checkinCount || 0,
    redemptionCount: options.redemptionCount || 0,
    now: options.now instanceof Date ? options.now : new Date()
  };
  const unlockedMap = new Map((user.achievements || []).map((a) => [a.id, a]));

  const list = RULES.map((rule) => {
    const record = unlockedMap.get(rule.id);
    let target = 0;
    let rawCurrent = 0;
    try {
      target = Math.max(0, Number(rule.target(user, ctx)) || 0);
      rawCurrent = Math.max(0, Number(rule.current(user, ctx)) || 0);
    } catch (err) {
      target = 0;
      rawCurrent = 0;
    }
    const current = target > 0 ? Math.min(rawCurrent, target) : 0;
    const hidden = Boolean(rule.hidden) && !record;

    return {
      id: rule.id,
      name: hidden ? '隐藏成就' : rule.name,
      description: hidden ? '达成条件将在解锁后揭晓' : rule.description,
      category: rule.category,
      categoryName: CATEGORY_NAMES[rule.category] || '其他',
      rewardPoints: Number(rule.rewardPoints) || 0,
      hidden: Boolean(rule.hidden),
      target: hidden ? 0 : target,
      current: hidden ? 0 : current,
      percent: hidden ? 0 : target > 0 ? Math.round((current / target) * 100) : 0,
      unlocked: Boolean(record),
      unlockedAt: record ? record.unlockedAt : null
    };
  });

  return list.sort(
    (a, b) => CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category)
  );
}

module.exports = {
  RULES,
  CATEGORY_ORDER,
  CATEGORY_NAMES,
  evaluateAchievements,
  describeAchievements
};
