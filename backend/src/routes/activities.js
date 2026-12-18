const express = require('express');
const mongoose = require('mongoose');
const Activity = require('../models/Activity');
const EventLog = require('../models/EventLog');
const Notification = require('../models/Notification');
const Treasure = require('../models/Treasure');
const User = require('../models/User');
const { auth, requireAdmin, optionalAuth } = require('../middleware/auth');
const { requireSchool, schoolScope } = require('../middleware/school');
const { listActiveActivities } = require('../services/activity');
const { buildRaceSnapshot } = require('../services/race');
const { evaluateAchievements } = require('../utils/achievements');
const { emitLeaderboardUpdate } = require('../utils/realtime');
const { visitorBlockedReward } = require('../services/rewardPolicy');
const {
  addPoints: addActivityPoints,
  getBalance: getActivityPointBalance,
  isActivityLive
} = require('../services/activityPoints');
const { materializeImages } = require('../services/assetStore');
const { syncFromActivity, detachActivity } = require('../services/activityTreasureSync');

// 封面图若是本地上传的 dataURL，先转存对象存储，避免大体积 base64 直接进数据库
async function normalizeCoverImage(value) {
  const raw = String(value || '');
  if (!raw.startsWith('data:')) return raw;
  const [url] = await materializeImages([raw]);
  return url || '';
}
const router = express.Router();

const THEME_RE = /^#[0-9a-fA-F]{3,8}$/;

// 北京时间当天 0 点（用于签到去重）
function startOfToday() {
  const now = new Date();
  const shifted = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  const utc = Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate());
  return new Date(utc - 8 * 60 * 60 * 1000);
}

function parseBody(body = {}) {
  const name = String(body.name || '').trim().slice(0, 60);
  if (!name) return { ok: false, code: 'INVALID_NAME', message: '请填写活动名称' };

  const startAt = new Date(body.startAt);
  const endAt = new Date(body.endAt);
  if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) {
    return { ok: false, code: 'INVALID_TIME', message: '活动时间不合法' };
  }
  if (endAt <= startAt) {
    return { ok: false, code: 'INVALID_TIME', message: '结束时间需晚于开始时间' };
  }

  const multiplier = Number(body.rewardMultiplier);
  if (!Number.isFinite(multiplier) || multiplier < 1 || multiplier > 5) {
    return { ok: false, code: 'INVALID_MULTIPLIER', message: '积分倍率需在 1-5 之间' };
  }

  const bonusPoints = Number(body.bonusPoints) || 0;
  if (bonusPoints < 0 || bonusPoints > 200) {
    return { ok: false, code: 'INVALID_BONUS', message: '额外积分需在 0-200 之间' };
  }

  const scope = body.scope === 'treasures' ? 'treasures' : 'all';
  const treasureIds = Array.isArray(body.treasureIds)
    ? body.treasureIds.filter((id) => mongoose.isValidObjectId(id))
    : [];
  if (scope === 'treasures' && treasureIds.length === 0) {
    return { ok: false, code: 'TREASURES_REQUIRED', message: '请选择活动适用的宝藏' };
  }

  const maxRewardsPerUser = Number(body.maxRewardsPerUser) || 0;
  if (maxRewardsPerUser < 0 || maxRewardsPerUser > 999) {
    return { ok: false, code: 'INVALID_LIMIT', message: '每人奖励次数需在 0-999 之间' };
  }

  const checkinPoints = Number(body.checkinPoints) || 0;
  if (checkinPoints < 0 || checkinPoints > 100) {
    return { ok: false, code: 'INVALID_CHECKIN', message: '签到积分需在 0-100 之间' };
  }

  const teamSize = Number(body.teamSize) || 0;
  if (teamSize < 0 || teamSize > 20) {
    return { ok: false, code: 'INVALID_TEAM_SIZE', message: '队伍人数需在 0-20 之间' };
  }

  const raceDuration = Number(body.raceDuration) || 0;
  if (raceDuration < 0 || raceDuration > 180) {
    return { ok: false, code: 'INVALID_RACE_DURATION', message: '竞赛时长需在 0-180 分钟之间' };
  }

  const themeColor = String(body.themeColor || '#f5b544').trim();
  if (!THEME_RE.test(themeColor)) {
    return { ok: false, code: 'INVALID_THEME', message: '主题色需为十六进制颜色' };
  }

  // 封面图支持本地上传（dataURL 随表单提交，保存前转存对象存储）或站内路径 / http 链接
  const rawCover = String(body.coverImage || '').trim();
  const coverImage = /^data:image\//i.test(rawCover) ? rawCover : rawCover.slice(0, 300);
  if (
    coverImage &&
    !/^data:image\//i.test(coverImage) &&
    !coverImage.startsWith('/') &&
    !/^https?:\/\//i.test(coverImage)
  ) {
    return { ok: false, code: 'INVALID_COVER', message: '封面图需为上传图片、站内路径或 http(s) 链接' };
  }

  return {
    ok: true,
    value: {
      name,
      description: String(body.description || '').slice(0, 200),
      type: ['solo', 'team', 'race'].includes(body.type) ? body.type : 'solo',
      // 积分类型：默认常规积分，只有显式开启的活动才产出限时积分
      pointMode: body.pointMode === 'limited' ? 'limited' : 'normal',
      startAt,
      endAt,
      rewardMultiplier: multiplier,
      bonusPoints,
      scope,
      treasureIds: scope === 'treasures' ? treasureIds : [],
      maxRewardsPerUser,
      audience: body.audience === 'new' ? 'new' : 'all',
      bannerText: String(body.bannerText || '').slice(0, 80),
      themeColor,
      coverImage,
      checkinEnabled: body.checkinEnabled === undefined ? false : Boolean(body.checkinEnabled),
      checkinPoints,
      teamSize,
      raceDuration,
      isActive: body.isActive === undefined ? true : Boolean(body.isActive)
    }
  };
}

// 当前校区进行中的活动列表（首页 Banner、组队入口使用）
router.get('/active', optionalAuth, async (req, res) => {
  try {
    const activities = await listActiveActivities(req.schoolId);
    let checkedIds = new Set();
    if (req.user && activities.length > 0) {
      const rows = await EventLog.find({
        type: 'checkin',
        userId: req.user._id,
        activityId: { $in: activities.map((item) => item._id) },
        createdAt: { $gte: startOfToday() }
      })
        .select('activityId')
        .lean();
      checkedIds = new Set(rows.map((row) => String(row.activityId)));
    }
    res.json(
      activities.map((activity) => ({
        ...activity,
        checkedInToday: checkedIds.has(String(activity._id))
      }))
    );
  } catch (error) {
    res.status(500).json({ error: '获取活动失败' });
  }
});

router.get('/', auth, requireAdmin, requireSchool, async (req, res) => {
  try {
    const activities = await Activity.find(schoolScope(req)).sort({ startAt: -1 });
    res.json(activities);
  } catch (error) {
    res.status(500).json({ error: '获取活动列表失败' });
  }
});

// 竞赛结算：按队伍聚合活动时间窗内的解锁数、积分与名次
router.get('/:id/result', auth, requireSchool, async (req, res) => {
  try {
    const activity = await Activity.findOne({
      _id: req.params.id,
      ...schoolScope(req)
    }).lean();
    if (!activity) return res.status(404).json({ error: '活动不存在', code: 'NOT_FOUND' });
    if (!['race', 'team'].includes(activity.type)) {
      return res.status(400).json({ error: '该活动没有队伍排行榜', code: 'NOT_TEAM_ACTIVITY' });
    }
    res.json(await buildRaceSnapshot(activity));
  } catch (error) {
    res.status(500).json({ error: '获取竞赛结果失败' });
  }
});

// 竞赛专属打卡点：只返回该活动配置的宝藏，供独立赛场和竞赛 AR 使用
router.get('/:id/treasures', optionalAuth, requireSchool, async (req, res) => {
  try {
    const activity = await Activity.findOne({
      _id: req.params.id,
      ...schoolScope(req)
    }).lean();
    if (!activity) return res.status(404).json({ error: '活动不存在', code: 'NOT_FOUND' });
    // 活动地图的宝藏范围：指定适用宝藏，或本校普通宝藏 + 本活动专属宝藏
    // （不限宝藏的活动也不能把其它活动的限定宝藏混进来）
    const filter =
      activity.scope === 'treasures'
        ? { _id: { $in: activity.treasureIds || [] }, isActive: true }
        : {
            isActive: true,
            schoolId: activity.schoolId,
            isCompetition: { $ne: true },
            $or: [{ activityId: null }, { activityId: activity._id }]
          };
    const treasures = await Treasure.find(filter);
    res.json(treasures);
  } catch (error) {
    res.status(500).json({ error: '获取竞赛打卡点失败' });
  }
});

router.post('/', auth, requireAdmin, requireSchool, async (req, res) => {
  try {
    const result = parseBody(req.body);
    if (!result.ok) return res.status(400).json({ error: result.message, code: result.code });

    const activity = await Activity.create({
      ...result.value,
      coverImage: await normalizeCoverImage(result.value.coverImage),
      schoolId: req.schoolId
    });
    // 适用宝藏与宝藏的「归属限时活动」是同一个关系，保存活动后同步回宝藏
    await syncFromActivity(activity);

    // 勾选「同步发布通知」时，写入一条本校活动通知
    if (req.body && req.body.notify) {
      Notification.create({
        schoolId: req.schoolId,
        title: activity.name,
        content: activity.bannerText || activity.description || '新的校园活动已上线',
        type: 'activity',
        link: '/',
        createdBy: req.user._id
      }).catch((err) => console.warn('[notify] 活动通知写入失败:', err.message));
    }

    res.json(activity);
  } catch (error) {
    res.status(500).json({ error: '创建活动失败' });
  }
});

router.put('/:id', auth, requireAdmin, async (req, res) => {
  try {
    const activity = await Activity.findOne({ _id: req.params.id, ...schoolScope(req) });
    if (!activity) return res.status(404).json({ error: '活动不存在', code: 'NOT_FOUND' });

    // 未提交积分类型时沿用原值，避免旧前端把限时积分活动改回普通积分
    const result = parseBody({
      pointMode: activity.pointMode,
      ...req.body,
      name: req.body.name ?? activity.name
    });
    if (!result.ok) return res.status(400).json({ error: result.message, code: result.code });

    Object.assign(activity, result.value, {
      coverImage: await normalizeCoverImage(result.value.coverImage)
    });
    await activity.save();
    await syncFromActivity(activity);
    res.json(activity);
  } catch (error) {
    res.status(500).json({ error: '更新活动失败' });
  }
});

router.delete('/:id', auth, requireAdmin, async (req, res) => {
  try {
    const activity = await Activity.findOneAndDelete({
      _id: req.params.id,
      ...schoolScope(req)
    });
    if (!activity) return res.status(404).json({ error: '活动不存在', code: 'NOT_FOUND' });
    await detachActivity(activity._id);
    res.json({ message: '删除成功' });
  } catch (error) {
    res.status(500).json({ error: '删除活动失败' });
  }
});

// 活动每日签到：每个活动每天限一次
router.post('/:id/checkin', auth, requireSchool, async (req, res) => {
  try {
    const activity = await Activity.findOne({
      _id: req.params.id,
      schoolId: req.schoolId,
      isActive: true,
      checkinEnabled: true,
      startAt: { $lte: new Date() },
      endAt: { $gte: new Date() }
    });
    if (!activity) {
      return res.status(404).json({ error: '活动不存在或未开启签到', code: 'NOT_FOUND' });
    }

    const existed = await EventLog.exists({
      type: 'checkin',
      userId: req.user._id,
      activityId: activity._id,
      createdAt: { $gte: startOfToday() }
    });
    if (existed) {
      return res.status(409).json({ error: '今天已经签到过了', code: 'ALREADY_CHECKED_IN' });
    }

    // 限时积分活动的签到发放活动积分，普通积分活动直接计入全局积分
    const awardedPoints = visitorBlockedReward(req, activity.checkinPoints);
    const limitedPoints = activity.pointMode === 'limited';
    if (!limitedPoints) req.user.points += awardedPoints;
    const activityPointsBalance = limitedPoints
      ? awardedPoints > 0
        ? await addActivityPoints({
            activityId: activity._id,
            userId: req.user._id,
            schoolId: req.schoolId,
            points: awardedPoints
          })
        : await getActivityPointBalance(activity._id, req.user._id)
      : 0;

    const [totalTreasures, priorCheckins] = await Promise.all([
      Treasure.countDocuments({
        isActive: true,
        ...schoolScope(req)
      }),
      EventLog.countDocuments({ type: 'checkin', userId: req.user._id })
    ]);
    const newAchievements = evaluateAchievements(req.user, {
      totalTreasures,
      checkedIn: true,
      checkinCount: priorCheckins + 1
    });
    await req.user.save();

    EventLog.create({
      type: 'checkin',
      userId: req.user._id,
      schoolId: req.schoolId,
      activityId: activity._id,
      points: awardedPoints
    }).catch((err) => console.warn('[eventlog] checkin 写入失败:', err.message));

    const io = req.app.get('io');
    emitLeaderboardUpdate(io, req.schoolId);

    res.json({
      message: awardedPoints > 0 ? '签到成功' : '签到成功，访客签到不计分',
      awardedPoints,
      activityId: activity._id,
      pointMode: limitedPoints ? 'limited' : 'normal',
      activityPoints: limitedPoints ? awardedPoints : 0,
      activityPointsBalance,
      visitorLimited: awardedPoints === 0 && Number(activity.checkinPoints) > 0,
      points: req.user.points,
      checkedInToday: true,
      newAchievements
    });
  } catch (error) {
    res.status(500).json({ error: '签到失败' });
  }
});

// 我的活动限时积分：活动结束后余额自动失效返回 0
router.get('/:id/my-points', auth, async (req, res) => {
  try {
    const activity = await Activity.findById(req.params.id)
      .select('name startAt endAt isActive pointMode')
      .lean();
    if (!activity) return res.status(404).json({ error: '活动不存在', code: 'NOT_FOUND' });
    const live = isActivityLive(activity);
    // 只有限时积分活动才有活动积分余额，普通积分活动统一记在用户总积分里
    const pointMode = activity.pointMode === 'limited' ? 'limited' : 'normal';
    const points =
      live && pointMode === 'limited' ? await getActivityPointBalance(activity._id, req.user._id) : 0;
    res.json({
      activityId: activity._id,
      name: activity.name,
      pointMode,
      points,
      endsAt: activity.endAt,
      isLive: live
    });
  } catch (error) {
    res.status(500).json({ error: '获取活动积分失败' });
  }
});

// 活动限时积分排行榜：按活动时间窗内累计获得的限时积分排名，
// 兑换商品消耗的是积分余额，不影响这里的累计名次。
router.get('/:id/leaderboard', auth, requireSchool, async (req, res) => {
  try {
    const activity = await Activity.findOne({
      _id: req.params.id,
      ...schoolScope(req)
    }).lean();
    if (!activity) return res.status(404).json({ error: '活动不存在', code: 'NOT_FOUND' });
    // 普通积分活动没有限时积分榜，直接返回空榜，避免把全局积分算进来
    if (activity.pointMode !== 'limited') {
      return res.json({
        activityId: activity._id,
        total: 0,
        rows: [],
        mine: {
          userId: String(req.user._id),
          nickname: req.user.nickname || '',
          points: 0,
          rank: null
        }
      });
    }

    const startAt = activity.startAt ? new Date(activity.startAt) : new Date(0);
    const endAt = activity.endAt ? new Date(activity.endAt) : new Date();

    // 管理员不参与活动排行榜，与全校积分榜口径保持一致
    const adminIds = (
      await User.find({
        $or: [{ isAdmin: true }, { role: { $in: ['admin', 'superadmin'] } }]
      })
        .select('_id')
        .lean()
    ).map((item) => item._id);

    const ranked = await EventLog.aggregate([
      {
        $match: {
          activityId: activity._id,
          userId: { $nin: adminIds },
          type: { $in: ['unlock', 'answer', 'checkin'] },
          points: { $gt: 0 },
          createdAt: { $gte: startAt, $lte: endAt }
        }
      },
      { $group: { _id: '$userId', points: { $sum: '$points' } } },
      { $sort: { points: -1, _id: 1 } }
    ]);

    const top = ranked.slice(0, 20);
    const ids = [...new Set([...top.map((row) => row._id), req.user._id])];
    const users = await User.find({ _id: { $in: ids } }).select('nickname avatar').lean();
    const userMap = new Map(users.map((item) => [String(item._id), item]));
    const decorate = (row) => {
      const user = userMap.get(String(row._id)) || {};
      return {
        userId: String(row._id),
        nickname: user.nickname || '寻宝玩家',
        avatar: user.avatar || '',
        points: row.points
      };
    };

    const mineIndex = ranked.findIndex((row) => String(row._id) === String(req.user._id));
    res.json({
      activityId: activity._id,
      total: ranked.length,
      rows: top.map((row, index) => ({
        ...decorate(row),
        rank: index + 1,
        mine: String(row._id) === String(req.user._id)
      })),
      mine:
        mineIndex >= 0
          ? { ...decorate(ranked[mineIndex]), rank: mineIndex + 1 }
          : { userId: String(req.user._id), nickname: req.user.nickname || '', points: 0, rank: null }
    });
  } catch (error) {
    res.status(500).json({ error: '获取活动排行榜失败' });
  }
});

module.exports = router;