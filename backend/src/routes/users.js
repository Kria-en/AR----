const express = require('express');
const mongoose = require('mongoose');
const School = require('../models/School');
const Treasure = require('../models/Treasure');
const Chapter = require('../models/Chapter');
const EventLog = require('../models/EventLog');
const Redemption = require('../models/Redemption');
const User = require('../models/User');
const { describeAchievements } = require('../utils/achievements');
const { countCompleted } = require('../services/chapter');
const { sendRequest } = require('../services/friends');
const { saveDataUrl } = require('../services/assetStore');
const { activeUnlockIds } = require('../services/treasureRefresh');
const { auth, isAdminUser, isSuperAdmin } = require('../middleware/auth');
const { schoolScope } = require('../middleware/school');
const { EXCLUDE_ADMINS } = require('./leaderboard');
const router = express.Router();

const DAY_MS = 24 * 60 * 60 * 1000;
const BEIJING_OFFSET = 8 * 60 * 60 * 1000;

// 北京时间自然日编号，用于把同一自然日的多条记录折叠成一天
function beijingDayKey(value) {
  return Math.floor((new Date(value).getTime() + BEIJING_OFFSET) / DAY_MS);
}

router.get('/me', auth, async (req, res) => {
  // 明确返回角色，避免旧数据缺少 role 时前端无法区分超级管理员
  const superAdmin = isSuperAdmin(req.user);
  const role = superAdmin ? 'superadmin' : isAdminUser(req.user) ? 'admin' : 'user';
  // unlockedTreasures 是终身历史；activeUnlockedTreasures 只保留当前刷新周期内有效的解锁
  const activeUnlockedTreasures = await activeUnlockIds(req.user);
  res.json({
    ...req.user.toJSON(),
    role,
    isAdmin: role !== 'user',
    activeUnlockedTreasures
  });
});

// 全部成就及进度（含未解锁），用于个人中心展示
router.get('/me/achievements', auth, async (req, res) => {
  try {
    const [totalTreasures, chapters, checkinCount, redemptionCount] = await Promise.all([
      Treasure.countDocuments({ isActive: true, ...schoolScope(req) }),
      Chapter.find({ isActive: true, ...schoolScope(req) }).select('treasureIds').lean(),
      EventLog.countDocuments({ type: 'checkin', userId: req.user._id }),
      Redemption.countDocuments({ userId: req.user._id, status: { $ne: 'rejected' } })
    ]);
    res.json(
      describeAchievements(req.user, {
        totalTreasures,
        chaptersCompleted: countCompleted(chapters, req.user.unlockedTreasures),
        totalChapters: chapters.length,
        checkinCount,
        redemptionCount
      })
    );
  } catch (error) {
    res.status(500).json({ error: '获取成就失败' });
  }
});

// 连续寻宝天数：按北京时间自然日去重，从今天（或昨天）往前数连续解锁的天数
router.get('/me/streak', auth, async (req, res) => {
  try {
    // 只取近一年数据，足够覆盖任意连续天数且避免全表扫描
    const since = new Date(Date.now() - 366 * DAY_MS);
    const logs = await EventLog.find({
      type: 'unlock',
      userId: req.user._id,
      createdAt: { $gte: since }
    })
      .select('createdAt')
      .lean();

    const days = new Set(logs.map((log) => beijingDayKey(log.createdAt)));
    const today = beijingDayKey(Date.now());
    const todayActive = days.has(today);
    // 今天还没解锁时从昨天开始数，连续记录不会因为「今天还没玩」而中断
    let cursor = todayActive ? today : today - 1;
    let streakDays = 0;
    while (days.has(cursor)) {
      streakDays += 1;
      cursor -= 1;
    }
    res.json({ streakDays, todayActive });
  } catch (error) {
    res.status(500).json({ error: '获取连续寻宝失败' });
  }
});

// 本周周报：近 7 天的解锁 / 答题 / 签到 / 积分，以及本校当前积分排名
router.get('/me/weekly', auth, async (req, res) => {
  try {
    const since = new Date(Date.now() - 7 * DAY_MS);
    const logs = await EventLog.find({ userId: req.user._id, createdAt: { $gte: since } })
      .select('type correct points')
      .lean();

    const weekly = { unlocks: 0, answers: 0, correctAnswers: 0, checkins: 0, points: 0 };
    logs.forEach((log) => {
      weekly.points += Number(log.points) || 0;
      if (log.type === 'unlock') weekly.unlocks += 1;
      else if (log.type === 'answer') {
        weekly.answers += 1;
        if (log.correct) weekly.correctAnswers += 1;
      } else if (log.type === 'checkin') weekly.checkins += 1;
    });

    // 排名口径与排行榜一致：排除管理员，本校积分更高的人数 + 1；无校区或管理员返回 0
    let rank = 0;
    if (!isAdminUser(req.user) && req.user.schoolId) {
      rank =
        (await User.countDocuments({
          schoolId: req.user.schoolId,
          ...EXCLUDE_ADMINS,
          points: { $gt: req.user.points }
        })) + 1;
    }
    res.json({ ...weekly, rank });
  } catch (error) {
    res.status(500).json({ error: '获取本周周报失败' });
  }
});

const POINTS_LOG_TITLES = {
  unlock: '解锁宝藏',
  answer: '完成答题任务',
  checkin: '活动签到',
  invite: '邀请好友奖励',
  skin: '兑换界面皮肤'
};

// 积分明细：收入来自解锁 / 答题 / 签到 / 邀请，支出为商城兑换与皮肤兑换；读取失败不影响个人中心
router.get('/me/points-log', auth, async (req, res) => {
  try {
    const [logs, redemptions, earnedRows, spentRows, skinSpentRows] = await Promise.all([
      EventLog.find({
        userId: req.user._id,
        type: { $in: ['unlock', 'answer', 'checkin', 'invite', 'skin'] },
        points: { $ne: 0 }
      })
        .sort({ createdAt: -1 })
        .limit(60)
        .select('type points treasureId createdAt')
        .lean(),
      Redemption.find({ userId: req.user._id, status: { $ne: 'rejected' } })
        .sort({ createdAt: -1 })
        .limit(40)
        .select('itemName cost createdAt')
        .lean(),
      EventLog.aggregate([
        { $match: { userId: new mongoose.Types.ObjectId(req.user._id), points: { $gt: 0 } } },
        { $group: { _id: null, total: { $sum: '$points' } } }
      ]),
      Redemption.aggregate([
        {
          $match: {
            userId: new mongoose.Types.ObjectId(req.user._id),
            status: { $ne: 'rejected' }
          }
        },
        { $group: { _id: null, total: { $sum: '$cost' } } }
      ]),
      // 皮肤兑换走积分直扣，不在商城兑换记录里，单独汇总支出
      EventLog.aggregate([
        {
          $match: {
            userId: new mongoose.Types.ObjectId(req.user._id),
            type: 'skin',
            points: { $lt: 0 }
          }
        },
        { $group: { _id: null, total: { $sum: '$points' } } }
      ])
    ]);

    // 宝藏名称用于「解锁宝藏 · 图书馆」这类可读文案，缺失时只显示类型
    const treasureIds = logs.map((log) => log.treasureId).filter(Boolean);
    const treasures = treasureIds.length
      ? await Treasure.find({ _id: { $in: treasureIds } }).select('name').lean()
      : [];
    const treasureNames = new Map(treasures.map((item) => [String(item._id), item.name]));

    const entries = [
      ...logs.map((log) => ({
        id: `log-${log._id}`,
        type: log.type,
        title: POINTS_LOG_TITLES[log.type] || '积分变动',
        // 解锁记录附带宝藏名称，方便用户回忆是哪一次寻宝
        detail: log.type === 'unlock' ? treasureNames.get(String(log.treasureId)) || '' : '',
        points: Number(log.points) || 0,
        createdAt: log.createdAt
      })),
      ...redemptions.map((row) => ({
        id: `redeem-${row._id}`,
        type: 'redeem',
        title: '积分商城兑换',
        detail: row.itemName || '',
        points: -(Number(row.cost) || 0),
        createdAt: row.createdAt
      }))
    ]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 60);

    res.json({
      balance: Number(req.user.points) || 0,
      earned: earnedRows.length ? earnedRows[0].total : 0,
      // 皮肤支出在 EventLog 里记为负数，取反后与商城兑换一起计入累计消耗
      spent:
        (spentRows.length ? spentRows[0].total : 0) -
        (skinSpentRows.length ? skinSpentRows[0].total : 0),
      entries
    });
  } catch (error) {
    res.status(500).json({ error: '获取积分明细失败' });
  }
});

// 切换所属校区（积分与成就全局保留，排行榜按校区统计）
router.put('/me/school', auth, async (req, res) => {
  try {
    // 管理员所属校区由超级管理员分配，避免通过切换校区越权
    if (isAdminUser(req.user)) {
      return res.status(403).json({ error: '管理员账号不能自行切换校区', code: 'FORBIDDEN' });
    }
    const { schoolId } = req.body || {};
    if (!schoolId || !mongoose.isValidObjectId(schoolId)) {
      return res.status(400).json({ error: '校区参数不合法', code: 'INVALID_SCHOOL' });
    }
    const school = await School.findOne({ _id: schoolId, isActive: true });
    if (!school) {
      return res.status(400).json({ error: '校区不存在或已停用', code: 'INVALID_SCHOOL' });
    }
    req.user.schoolId = school._id;
    await req.user.save();
    res.json(req.user);
  } catch (error) {
    res.status(500).json({ error: '切换校区失败' });
  }
});

router.put('/profile', auth, async (req, res) => {
  try {
    const { nickname, studentId, avatar } = req.body;
    const update = { nickname, studentId };
    if (avatar !== undefined) {
      const value = String(avatar || '');
      if (!value) {
        update.avatar = '';
      } else if (value.startsWith('data:image/')) {
        if (value.length > 4 * 1024 * 1024) {
          return res.status(400).json({ error: '头像图片过大，请换一张', code: 'IMAGE_TOO_LARGE' });
        }
        const url = await saveDataUrl(value, { dir: 'avatars', prefix: '/uploads/avatars' });
        if (!url) {
          return res.status(400).json({ error: '头像格式不支持', code: 'INVALID_IMAGE' });
        }
        update.avatar = url;
      } else {
        update.avatar = value.slice(0, 500);
      }
    }
    Object.assign(req.user, update);
    await req.user.save();
    res.json(req.user);
  } catch (error) {
    res.status(500).json({ error: '更新失败' });
  }
});

router.get('/friends', auth, async (req, res) => {
  try {
    const user = await req.user.populate('friends', 'nickname points achievements');
    res.json(user.friends);
  } catch (error) {
    res.status(500).json({ error: '获取好友失败' });
  }
});

router.post('/friends/:friendId', auth, async (req, res) => {
  try {
    const { friendId } = req.params;
    if (!mongoose.isValidObjectId(friendId)) {
      return res.status(400).json({ error: '好友参数不合法', code: 'INVALID_FRIEND' });
    }
    // 统一走好友申请流程，通过后双方互为好友
    const result = await sendRequest({
      schoolId: req.schoolId || req.user.schoolId,
      fromUser: req.user,
      toId: friendId
    });
    if (result.status === 'self') {
      return res.status(400).json({ error: '不能添加自己为好友', code: 'INVALID_FRIEND' });
    }
    if (result.status === 'notfound') {
      return res.status(404).json({ error: '用户不存在', code: 'NOT_FOUND' });
    }
    if (result.status === 'friends') {
      return res.status(409).json({ error: '你们已经是好友了', code: 'ALREADY_FRIENDS' });
    }
    if (result.status === 'pending') {
      return res.status(409).json({ error: '申请已发送，等待对方处理', code: 'ALREADY_PENDING' });
    }
    res.json({
      message: result.status === 'accepted' ? '已互相添加为好友' : '好友申请已发送',
      status: result.status
    });
  } catch (error) {
    res.status(500).json({ error: '添加好友失败' });
  }
});

module.exports = router;
