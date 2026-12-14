// 运营数据看板：按校区（或全部校区）汇总解锁/答题事件。
const express = require('express');
const mongoose = require('mongoose');
const EventLog = require('../models/EventLog');
const Treasure = require('../models/Treasure');
const User = require('../models/User');
const School = require('../models/School');
const Activity = require('../models/Activity');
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
// 「发放积分」只统计发放类事件的正向积分，排除兑换等消耗型事件（points 为负数）
const isAwardPoints = {
  $and: [{ $in: ['$type', ['unlock', 'answer', 'checkin']] }, { $gt: ['$points', 0] }]
};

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
            points: { $sum: { $cond: [isAwardPoints, '$points', 0] } }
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

// ---------- CSV 报表导出 ----------
const EXPORT_MAX_ROWS = 50000;
const EXPORT_LABELS = { users: '用户', events: '事件', leaderboard: '排行榜' };

function csvCell(value) {
  const text = String(value === undefined || value === null ? '' : value);
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function buildCsv(columns, rows) {
  const header = columns.map((column) => csvCell(column[1])).join(',');
  const body = rows.map((row) => columns.map((column) => csvCell(row[column[0]])).join(','));
  // BOM 让 Excel 正确识别中文
  return `\uFEFF${[header, ...body].join('\r\n')}`;
}

const dateTimeFormatter = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false
});

function formatDateTime(value) {
  if (!value) return '';
  return dateTimeFormatter.format(new Date(value));
}

router.get('/export', auth, requireAdmin, async (req, res) => {
  try {
    const type = String(req.query.type || 'users');
    if (!EXPORT_LABELS[type]) {
      return res.status(400).json({ error: '不支持的导出类型', code: 'INVALID_TYPE' });
    }

    // 事件导出限制 90 天，其余类型忽略 days
    const days = Math.min(90, clampDays(req.query.days));
    const superAdmin = isSuperAdmin(req.user);
    const requested = superAdmin ? req.query.schoolId : null;
    const modeAll = superAdmin && requested === 'all';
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

    const scope = modeAll ? {} : { schoolId };
    const schoolDocs = await School.find(modeAll ? {} : { _id: schoolId })
      .select('name')
      .lean();
    const schoolNameMap = new Map(schoolDocs.map((item) => [String(item._id), item.name]));
    const schoolName = (id) => schoolNameMap.get(String(id)) || '未归属';

    let columns;
    let rows;

    if (type === 'users') {
      const users = await User.find(scope)
        .select('username nickname studentId points unlockedTreasures schoolId createdAt')
        .sort({ createdAt: 1 })
        .limit(EXPORT_MAX_ROWS)
        .lean();
      columns = [
        ['nickname', '昵称'],
        ['username', '用户名'],
        ['studentId', '学号'],
        ['school', '校区'],
        ['points', '积分'],
        ['unlocks', '解锁数'],
        ['createdAt', '注册时间']
      ];
      rows = users.map((user) => ({
        nickname: user.nickname,
        username: user.username,
        studentId: user.studentId || '',
        school: schoolName(user.schoolId),
        points: user.points || 0,
        unlocks: (user.unlockedTreasures || []).length,
        createdAt: formatDateTime(user.createdAt)
      }));
    } else if (type === 'leaderboard') {
      const users = await User.find(scope)
        .select('username nickname points unlockedTreasures schoolId')
        .sort({ points: -1 })
        .limit(100)
        .lean();
      columns = [
        ['rank', '排名'],
        ['nickname', '昵称'],
        ['username', '用户名'],
        ['points', '积分'],
        ['unlocks', '解锁数'],
        ['school', '校区']
      ];
      rows = users.map((user, index) => ({
        rank: index + 1,
        nickname: user.nickname,
        username: user.username,
        points: user.points || 0,
        unlocks: (user.unlockedTreasures || []).length,
        school: schoolName(user.schoolId)
      }));
    } else {
      const since = new Date(Date.now() - days * DAY_MS);
      const logs = await EventLog.find({ ...scope, createdAt: { $gte: since } })
        .sort({ createdAt: -1 })
        .limit(EXPORT_MAX_ROWS)
        .lean();

      const userIds = [...new Set(logs.map((row) => row.userId).filter(Boolean).map(String))];
      const treasureIds = [...new Set(logs.map((row) => row.treasureId).filter(Boolean).map(String))];
      const activityIds = [...new Set(logs.map((row) => row.activityId).filter(Boolean).map(String))];
      const [users, treasures, activities] = await Promise.all([
        User.find({ _id: { $in: userIds } }).select('nickname username').lean(),
        Treasure.find({ _id: { $in: treasureIds } }).select('name').lean(),
        Activity.find({ _id: { $in: activityIds } }).select('name').lean()
      ]);
      const userMap = new Map(users.map((item) => [String(item._id), item.nickname]));
      const treasureMap = new Map(treasures.map((item) => [String(item._id), item.name]));
      const activityMap = new Map(activities.map((item) => [String(item._id), item.name]));
      const typeLabels = { unlock: '解锁', answer: '答题', checkin: '签到', redeem: '兑换' };

      columns = [
        ['createdAt', '时间'],
        ['type', '事件'],
        ['user', '用户'],
        ['treasure', '宝藏'],
        ['activity', '活动'],
        ['points', '积分'],
        ['correct', '是否正确'],
        ['school', '校区']
      ];
      rows = logs.map((log) => ({
        createdAt: formatDateTime(log.createdAt),
        type: typeLabels[log.type] || log.type,
        user: log.userId ? userMap.get(String(log.userId)) || '未知用户' : '',
        treasure: log.treasureId ? treasureMap.get(String(log.treasureId)) || '已删除宝藏' : '',
        activity: log.activityId ? activityMap.get(String(log.activityId)) || '已删除活动' : '',
        points: log.points || 0,
        correct: log.correct === true ? '是' : log.correct === false ? '否' : '',
        school: schoolName(log.schoolId)
      }));
    }

    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const filename = `校园${EXPORT_LABELS[type]}-${stamp}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${type}-${stamp}.csv"; filename*=UTF-8''${encodeURIComponent(filename)}`
    );
    res.send(buildCsv(columns, rows));
  } catch (error) {
    console.error('[admin] 导出失败:', error);
    res.status(500).json({ error: '导出失败' });
  }
});

module.exports = router;
