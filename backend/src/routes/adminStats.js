// 运营数据看板：按校区（或全部校区）汇总解锁/答题事件。
const express = require('express');
const mongoose = require('mongoose');
const EventLog = require('../models/EventLog');
const Treasure = require('../models/Treasure');
const User = require('../models/User');
const School = require('../models/School');
const AdminAuditLog = require('../models/AdminAuditLog');
const { auth, isSuperAdmin, requireAdmin } = require('../middleware/auth');
const router = express.Router();

const DAY_MS = 24 * 60 * 60 * 1000;
const dateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
});

function clampDays(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 7;
  return Math.min(90, Math.max(1, Math.round(num)));
}

// 生成最近 N 天的日期键（升序），与聚合时区保持一致
function buildDayKeys(days) {
  const now = Date.now();
  const keys = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    keys.push(dateFormatter.format(new Date(now - i * DAY_MS)));
  }
  return keys;
}

const countIf = (condition) => ({ $sum: { $cond: [condition, 1, 0] } });
const isUnlock = { $eq: ['$type', 'unlock'] };
const isAnswer = { $eq: ['$type', 'answer'] };
const isCorrectAnswer = { $and: [isAnswer, { $eq: ['$correct', true] }] };

router.get('/stats', auth, requireAdmin, async (req, res) => {
  try {
    const days = clampDays(req.query.days);
    const start = new Date(Date.now() - (days - 1) * DAY_MS);
    start.setHours(0, 0, 0, 0);

    // 跨校区统计只对超级管理员开放；校区管理员强制统计自己校区
    const superAdmin = isSuperAdmin(req.user);
    const modeAll = superAdmin && req.query.schoolId === 'all';
    const requested = superAdmin ? req.query.schoolId : null;
    let schoolId = req.schoolId;

    if (!modeAll && requested && requested !== 'all') {
      if (!mongoose.isValidObjectId(requested)) {
        return res.status(400).json({ error: '校区参数不合法', code: 'INVALID_SCHOOL' });
      }
      schoolId = requested;
    }
    if (!modeAll && !schoolId) {
      return res.status(400).json({ error: '尚未配置校区', code: 'SCHOOL_REQUIRED' });
    }

    const match = { createdAt: { $gte: start } };
    if (!modeAll) match.schoolId = schoolId;

    const userFilter = modeAll ? {} : { schoolId };
    const treasureFilter = { isActive: true, ...(modeAll ? {} : { schoolId }) };

    const [userCount, treasureCount, aggRows, dailyRows] = await Promise.all([
      User.countDocuments(userFilter),
      Treasure.countDocuments(treasureFilter),
      EventLog.aggregate([
        { $match: match },
        {
          $group: {
            _id: null,
            unlocks: countIf(isUnlock),
            answers: countIf(isAnswer),
            correct: countIf(isCorrectAnswer),
            points: { $sum: '$points' }
          }
        }
      ]),
      EventLog.aggregate([
        { $match: match },
        {
          $group: {
            _id: {
              $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Shanghai' }
            },
            unlocks: countIf(isUnlock),
            answers: countIf(isAnswer)
          }
        }
      ])
    ]);

    const agg = aggRows[0] || { unlocks: 0, answers: 0, correct: 0, points: 0 };
    const dailyMap = new Map(dailyRows.map((row) => [row._id, row]));
    const daily = buildDayKeys(days).map((date) => {
      const row = dailyMap.get(date);
      return { date, unlocks: row ? row.unlocks : 0, answers: row ? row.answers : 0 };
    });

    const [topTreasureRows, topUserRows] = await Promise.all([
      EventLog.aggregate([
        { $match: { ...match, type: 'unlock', treasureId: { $ne: null } } },
        { $group: { _id: '$treasureId', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 5 }
      ]),
      EventLog.aggregate([
        { $match: { ...match, userId: { $ne: null } } },
        { $group: { _id: '$userId', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 5 }
      ])
    ]);

    const treasureIds = topTreasureRows.map((row) => row._id);
    const userIds = topUserRows.map((row) => row._id);
    const [treasures, users] = await Promise.all([
      Treasure.find({ _id: { $in: treasureIds } }).select('name').lean(),
      User.find({ _id: { $in: userIds } }).select('nickname').lean()
    ]);
    const treasureNameMap = new Map(treasures.map((t) => [String(t._id), t.name]));
    const userNameMap = new Map(users.map((u) => [String(u._id), u.nickname]));

    let bySchool;
    if (modeAll) {
      const rows = await EventLog.aggregate([
        { $match: match },
        {
          $group: {
            _id: '$schoolId',
            unlocks: countIf(isUnlock),
            answers: countIf(isAnswer)
          }
        },
        { $sort: { unlocks: -1 } }
      ]);
      const schoolIds = rows.map((row) => row._id).filter(Boolean);
      const schoolDocs = await School.find({ _id: { $in: schoolIds } }).select('name').lean();
      const schoolNameMap = new Map(schoolDocs.map((s) => [String(s._id), s.name]));
      bySchool = rows.map((row) => ({
        schoolId: row._id,
        name: row._id ? schoolNameMap.get(String(row._id)) || '未知校区' : '未归属',
        unlocks: row.unlocks,
        answers: row.answers
      }));
    }

    res.json({
      range: { days, from: start.toISOString(), to: new Date().toISOString() },
      scope: modeAll ? 'all' : String(schoolId),
      overview: {
        users: userCount,
        treasures: treasureCount,
        unlocks: agg.unlocks || 0,
        answers: agg.answers || 0,
        correctAnswers: agg.correct || 0,
        pointsAwarded: agg.points || 0
      },
      daily,
      topTreasures: topTreasureRows.map((row) => ({
        treasureId: row._id,
        name: row._id ? treasureNameMap.get(String(row._id)) || '已删除宝藏' : '未知宝藏',
        count: row.count
      })),
      topUsers: topUserRows.map((row) => ({
        userId: row._id,
        nickname: row._id ? userNameMap.get(String(row._id)) || '未知用户' : '未知用户',
        count: row.count
      })),
      ...(modeAll ? { bySchool } : {})
    });
  } catch (error) {
    console.error('[admin] 统计失败:', error);
    res.status(500).json({ error: '获取统计数据失败' });
  }
});

// 操作记录：超级管理员可跨校查看，校区管理员只看本校
router.get('/audit', auth, requireAdmin, async (req, res) => {
  try {
    const days = clampDays(req.query.days);
    const since = new Date(Date.now() - days * DAY_MS);
    const query = { createdAt: { $gte: since } };

    if (isSuperAdmin(req.user)) {
      if (req.query.schoolId && req.query.schoolId !== 'all') {
        if (!mongoose.isValidObjectId(req.query.schoolId)) {
          return res.status(400).json({ error: '校区参数不合法', code: 'INVALID_SCHOOL' });
        }
        query.schoolId = req.query.schoolId;
      }
    } else {
      if (!req.user.schoolId) return res.json([]);
      query.schoolId = req.user.schoolId;
    }

    const logs = await AdminAuditLog.find(query)
      .sort({ createdAt: -1 })
      .limit(200)
      .select('actorName actorRole schoolId action targetType targetId detail createdAt')
      .lean();
    res.json(logs);
  } catch (error) {
    res.status(500).json({ error: '获取操作记录失败' });
  }
});

module.exports = router;
