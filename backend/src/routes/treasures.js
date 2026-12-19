const express = require('express');
const mongoose = require('mongoose');
const Treasure = require('../models/Treasure');
const Chapter = require('../models/Chapter');
const Activity = require('../models/Activity');
const Team = require('../models/Team');
const EventLog = require('../models/EventLog');
const Merchant = require('../models/Merchant');
const User = require('../models/User');
const { distanceMeters } = require('../utils/geo');
const { evaluateAchievements } = require('../utils/achievements');
const { countCompleted } = require('../services/chapter');
const { auth, requireAdmin, isSuperAdmin, isAdminUser } = require('../middleware/auth');
const { requireSchool, schoolScope } = require('../middleware/school');
const { normalizeTreasurePayload } = require('../services/treasurePayload');
const { materializeImages } = require('../services/assetStore');
const { getActiveActivity, getActiveRaceActivity } = require('../services/activity');
const { rewardFor } = require('../services/activityReward');
const { cached, invalidate, DEFAULT_TTL } = require('../services/responseCache');
const { visitorTreasureReward } = require('../services/rewardPolicy');
const { isActivityLive, addPoints: addActivityPoints } = require('../services/activityPoints');
const { ensureTeamParticipation } = require('../services/activityParticipation');
const {
  isUnlockedInCycle,
  claimFilter,
  claimUpdate
} = require('../services/treasureRefresh');
const { buildRaceSnapshot } = require('../services/race');
const { emitLeaderboardUpdate, activityRoom, emitRaceProgress } = require('../utils/realtime');
const { syncFromTreasure, detachTreasure } = require('../services/activityTreasureSync');
const router = express.Router();

// 列表短缓存时长：写操作会主动失效，这里只是跨实例/漏失效时的兜底
const LIST_CACHE_TTL = DEFAULT_TTL;
const TREASURE_CACHE_PREFIX = 'treasures:';

// 把参考图/封面图统一保存为 URL（dataURL 才会被转换，云端优先）
async function normalizeImages(payload) {
  if (payload.image) {
    const convertedCover = await materializeImages([payload.image]);
    payload.image = convertedCover[0] || '';
  }
  if (Array.isArray(payload.landmarkImages)) {
    payload.landmarkImages = await materializeImages(payload.landmarkImages);
    payload.landmarkImage = payload.landmarkImages[0] || '';
  } else if (payload.landmarkImage) {
    const converted = await materializeImages([payload.landmarkImage]);
    payload.landmarkImage = converted[0] || '';
  }
  return payload;
}

// 组队共享解锁：找到宝藏所属的进行中组队活动
// - 宝藏绑定了该活动，或活动配置的适用宝藏包含它；
// - 活动不限宝藏（scope=all）时，活动期间所有宝藏都参与队伍共享
async function findShareableTeamActivity(treasure, schoolId) {
  if (!schoolId) return null;
  const now = new Date();
  const activities = await Activity.find({
    schoolId,
    type: 'team',
    isActive: true,
    startAt: { $lte: now },
    endAt: { $gte: now }
  })
    .select('treasureIds scope')
    .lean();
  return (
    activities.find((activity) => {
      if (treasure.activityId && String(treasure.activityId) === String(activity._id)) {
        return true;
      }
      if (activity.scope !== 'treasures') return true;
      return (activity.treasureIds || []).some((id) => String(id) === String(treasure._id));
    }) || null
  );
}

// 列表接口：未设置封面时复用第一张地标参考图；参考图本身不直接返回，控制接口体积
router.get('/', async (req, res) => {
  try {
    const load = () => {
      const filter = { isActive: true, isCompetition: { $ne: true }, ...schoolScope(req) };
      // 活动限定宝藏只出现在活动地图，避免没参加活动的同学在主地图看到而疑惑
      if (!isAdminUser(req.user)) filter.activityId = null;
      return Treasure.find(filter);
    };
    // 普通用户与游客看到的内容一致，走 15 秒短缓存；管理员保持实时，便于编辑后立即核对
    const treasures = isAdminUser(req.user)
      ? await load()
      : await cached(`treasures:${req.schoolId || 'default'}`, LIST_CACHE_TTL, load);
    const list = treasures.map((item) => {
      const obj = item.toObject();
      const refs = Array.isArray(obj.landmarkImages) ? obj.landmarkImages.filter(Boolean) : [];
      const fallback = refs[0] || obj.landmarkImage || '';
      // 历史 base64 参考图不参与兜底，避免列表接口体积过大
      if (!obj.image && fallback && !String(fallback).startsWith('data:')) {
        obj.image = fallback;
      }
      delete obj.landmarkImage;
      delete obj.landmarkImages;
      return obj;
    });
    res.json(list);
  } catch (error) {
    res.status(500).json({ error: '获取宝藏列表失败' });
  }
});

// AR 识别专用：返回用于构建参考向量库的字段（含地标参考图）
// 注意：必须定义在 /:id 之前，避免被动态路由吞掉
router.get('/landmarks', async (req, res) => {
  try {
    const raceId = String(req.query.race || '');
    const filter = { isActive: true, ...schoolScope(req) };
    if (raceId && mongoose.isValidObjectId(raceId)) {
      const activity = await Activity.findOne({ _id: raceId, ...schoolScope(req) }).lean();
      if (!activity) return res.json([]);
      filter._id = { $in: activity.treasureIds || [] };
    } else {
      // 常规 AR 不识别竞赛打卡点与活动限定宝藏（活动宝藏从活动地图进入）
      filter.isCompetition = { $ne: true };
      filter.activityId = null;
    }
    const raw = await Treasure.find(filter).select(
      'name markerId description image landmarkImage landmarkImages modelUrl rewardPoints difficulty recognitionThreshold recognitionRadius location radius requireLocation aiPersona'
    );
    const landmarks = raw.map((item) => {
      const obj = item.toObject();
      const images = Array.isArray(obj.landmarkImages) ? obj.landmarkImages.filter(Boolean) : [];
      // 兼容旧的单张参考图
      const normalized = images.length > 0 ? images.slice(0, 3) : obj.landmarkImage ? [obj.landmarkImage] : [];
      return {
        ...obj,
        landmarkImages: normalized,
        recognitionRadius:
          typeof obj.recognitionRadius === 'number' ? obj.recognitionRadius : 150
      };
    });
    res.json(landmarks);
  } catch (error) {
    res.status(500).json({ error: '获取地标数据失败' });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const scope = schoolScope(req);
    let treasure = null;

    if (mongoose.isValidObjectId(req.params.id)) {
      treasure = await Treasure.findOne({ _id: req.params.id, ...scope });
    }

    if (!treasure) {
      treasure = await Treasure.findOne({ markerId: req.params.id, ...scope });
    }

    if (!treasure) return res.status(404).json({ error: '宝藏不存在' });
    let sponsor = null;
    if (treasure.sponsorMerchantId) {
      sponsor = await Merchant.findById(treasure.sponsorMerchantId)
        .select('name logo address phone location')
        .lean();
    }
    res.json({ ...treasure.toObject(), sponsor });
  } catch (error) {
    res.status(500).json({ error: '获取宝藏失败' });
  }
});

// 解锁活动专属宝藏时自动参加活动：组队活动与实时竞赛只有队伍维度才统计积分，
// 未组队时自动建队，保证「扫码/识别到活动宝藏点即计分」。已参加时返回 null。
async function autoJoinActivity({ treasure, boundActivity, req }) {
  try {
    const schoolId = treasure.schoolId || req.schoolId;
    let activity = null;
    if (boundActivity && isActivityLive(boundActivity) && ['team', 'race'].includes(boundActivity.type)) {
      activity = boundActivity;
    } else if (treasure.isCompetition) {
      // 竞赛专属点可能只挂在活动的打卡点列表里，没有回写宝藏的归属活动
      const race = await getActiveRaceActivity(schoolId);
      if (race && (race.treasureIds || []).some((id) => String(id) === String(treasure._id))) {
        activity = race;
      }
    }
    if (!activity) return null;
    const { joined, team } = await ensureTeamParticipation({
      activity,
      schoolId,
      user: req.user
    });
    if (!joined || !team) return null;
    return {
      activityId: String(activity._id),
      activityName: activity.name,
      teamName: team.name,
      teamCode: team.code
    };
  } catch (error) {
    console.warn('[activity] 自动参加活动失败:', error.message);
    return null;
  }
}

router.post('/:id/unlock', auth, async (req, res) => {
  try {
    const treasure = await Treasure.findOne({ _id: req.params.id, ...schoolScope(req) });
    if (!treasure) return res.status(404).json({ error: '宝藏不存在', code: 'NOT_FOUND' });

    // 活动专属宝藏：先自动参加活动，确保本次解锁能计入队伍/竞赛积分
    const boundActivity = treasure.activityId ? await Activity.findById(treasure.activityId) : null;
    const autoJoinedActivity = await autoJoinActivity({ treasure, boundActivity, req });

    // 常规宝藏有刷新周期：超过周期后重新锁定，可再次解锁并获得积分
    const hasUnlocked = isUnlockedInCycle(req.user, treasure);
    // 赞助商户：开箱奖励弹窗展示
    let sponsor = null;
    if (treasure.sponsorMerchantId) {
      sponsor = await Merchant.findById(treasure.sponsorMerchantId)
        .select('name logo address phone location')
        .lean();
    }
    // 重复领取按幂等处理，避免前端把已领取当成失败
    if (hasUnlocked) {
      return res.json({
        message: '该宝藏已领取过',
        alreadyUnlocked: true,
        points: req.user.points,
        awardedPoints: 0,
        multiplier: 1,
        distance: null,
        sponsor,
        autoJoinedActivity,
        newAchievements: []
      });
    }

    // 强制定位的宝藏必须携带坐标，避免绕过距离校验
    let distance = null;
    const { lat, lng } = req.body || {};
    if (
      treasure.requireLocation &&
      treasure.location &&
      typeof treasure.location.lat === 'number' &&
      typeof treasure.location.lng === 'number'
    ) {
      if (typeof lat !== 'number' || typeof lng !== 'number') {
        return res.status(400).json({
          error: '需要开启定位后才能领取',
          code: 'LOCATION_REQUIRED'
        });
      }
      distance = distanceMeters(treasure.location, { lat, lng });
      const radius = treasure.radius || 80;
      if (distance !== null && distance > radius) {
        return res.status(400).json({
          error: '距离过远，请靠近宝藏点后再解锁',
          code: 'OUT_OF_RANGE',
          distance: Math.round(distance),
          radius
        });
      }
    }

    // 活动专属宝藏：仅「限时积分」活动产出限时积分，普通积分活动按常规积分发放
    if (treasure.activityId && !isActivityLive(boundActivity)) {
      return res.status(400).json({ error: '该活动已结束，活动宝藏不可解锁', code: 'ACTIVITY_ENDED' });
    }
    const limitedActivity =
      boundActivity && boundActivity.pointMode === 'limited' ? boundActivity : null;

    // 活动加成：倍率 + 固定加分，并受适用范围/人群/次数限制
    const activity = await getActiveActivity(treasure.schoolId || req.schoolId);
    const reward = await rewardFor({
      user: req.user,
      activity,
      treasureId: treasure._id,
      basePoints: treasure.rewardPoints
    });
    // 活动专属宝藏产出的是活动积分：限时积分单独记账，普通积分活动按活动规则计入总积分，
    // 二者都不受跨校访客限制（活动本身允许跨校参加，扫码即计分）；
    // 常规宝藏的访客仍只能通过实地解锁得分：必须开启定位校验并已配置坐标
    const earnedPoints =
      limitedActivity || (boundActivity && isActivityLive(boundActivity))
        ? Math.max(0, Number(reward.points) || 0)
        : visitorTreasureReward(req, treasure, reward.points);
    // 限时宝藏不增加全局积分，改为发放活动限时积分
    const awardedPoints = limitedActivity ? 0 : earnedPoints;

    // 原子占用解锁：只有尚未解锁（或已进入新刷新周期）时才写入，避免并发双击重复加分
    const updatedUser = await User.findOneAndUpdate(
      claimFilter(req.user._id, treasure),
      claimUpdate(treasure, { $inc: { points: awardedPoints } }),
      { new: true }
    );
    if (!updatedUser) {
      // 并发请求下已被另一个请求领取，按幂等返回
      return res.json({
        message: '该宝藏已领取过',
        alreadyUnlocked: true,
        points: req.user.points,
        awardedPoints: 0,
        multiplier: 1,
        distance: distance === null ? null : Math.round(distance),
        sponsor,
        autoJoinedActivity,
        newAchievements: []
      });
    }

    const schoolId = treasure.schoolId || req.schoolId;
    // 限时宝藏发放活动积分：不写全局积分，余额单独维护
    let activityAwardedPoints = 0;
    let activityPointsBalance = null;
    if (limitedActivity) {
      activityAwardedPoints = earnedPoints;
      activityPointsBalance =
        activityAwardedPoints > 0
          ? await addActivityPoints({
              activityId: limitedActivity._id,
              userId: req.user._id,
              schoolId,
              points: activityAwardedPoints
            })
          : 0;
    }
    const [totalTreasures, chapters] = await Promise.all([
      Treasure.countDocuments({
        isActive: true,
        isCompetition: { $ne: true },
        ...schoolScope(req)
      }),
      Chapter.find({ isActive: true, ...(schoolId ? { schoolId } : {}) })
        .select('treasureIds')
        .lean()
    ]);
    const newAchievements = evaluateAchievements(updatedUser, {
      totalTreasures,
      treasure,
      activity: reward.activityId ? activity : null,
      chaptersCompleted: countCompleted(chapters, updatedUser.unlockedTreasures),
      totalChapters: chapters.length
    });
    await updatedUser.save();

    // 埋点失败不影响主流程；竞赛快照依赖本次事件，需等待写入完成
    await EventLog.create({
      type: 'unlock',
      userId: req.user._id,
      schoolId: treasure.schoolId || req.schoolId || null,
      activityId: limitedActivity ? limitedActivity._id : reward.activityId,
      treasureId: treasure._id,
      points: limitedActivity ? activityAwardedPoints : awardedPoints
    }).catch((err) => console.warn('[eventlog] unlock 写入失败:', err.message));

    // 组队共享：组队活动里任一成员解锁后，同队其他成员自动解锁该宝藏
    // 限时宝藏各发一份限时积分；普通宝藏按解锁者所得同步全局积分
    let sharedMembers = 0;
    try {
      const sharedActivity = await findShareableTeamActivity(treasure, schoolId);
      if (sharedActivity) {
        const teams = await Team.find({
          activityId: sharedActivity._id,
          members: req.user._id
        })
          .select('members')
          .lean();
        const teammateIds = [
          ...new Set(teams.flatMap((team) => (team.members || []).map(String)))
        ].filter((id) => id !== String(req.user._id));
        const sharedPoints = limitedActivity ? 0 : earnedPoints;
        for (const memberId of teammateIds) {
          const synced = await User.findOneAndUpdate(
            claimFilter(memberId, treasure),
            claimUpdate(treasure, sharedPoints > 0 ? { $inc: { points: sharedPoints } } : {}),
            { new: true }
          )
            .select('_id')
            .lean();
          if (!synced) continue;
          sharedMembers += 1;
          if (limitedActivity && activityAwardedPoints > 0) {
            await addActivityPoints({
              activityId: limitedActivity._id,
              userId: memberId,
              schoolId,
              points: activityAwardedPoints
            });
            EventLog.create({
              type: 'unlock',
              userId: memberId,
              schoolId,
              activityId: limitedActivity._id,
              treasureId: treasure._id,
              points: activityAwardedPoints
            }).catch((err) => console.warn('[eventlog] 队伍同步解锁写入失败:', err.message));
          } else if (sharedPoints > 0) {
            EventLog.create({
              type: 'unlock',
              userId: memberId,
              schoolId,
              treasureId: treasure._id,
              points: sharedPoints
            }).catch((err) => console.warn('[eventlog] 队伍同步解锁写入失败:', err.message));
          }
        }
      }
    } catch (err) {
      console.warn('[team] 队伍共享解锁失败:', err.message);
    }

    const io = req.app.get('io');
    emitLeaderboardUpdate(io, treasure.schoolId || req.schoolId);

    // 实时竞赛：有队伍在线时推送最新进度
    const raceActivity = await getActiveRaceActivity(schoolId);
    if (raceActivity) {
      const room = activityRoom(raceActivity._id);
      const clients = io && io.sockets.adapter.rooms.get(room);
      if (clients && clients.size > 0) {
        emitRaceProgress(io, raceActivity._id, await buildRaceSnapshot(raceActivity));
      }
    }

    res.json({
      message: '解锁成功',
      alreadyUnlocked: false,
      points: updatedUser.points,
      awardedPoints,
      activityId: limitedActivity ? limitedActivity._id : null,
      activityPoints: activityAwardedPoints,
      activityPointsBalance,
      // 本次解锁同步给多少位队友：前端用于提示队伍共享进度
      sharedMembers,
      multiplier: reward.multiplier,
      bonus: reward.bonus,
      // 本次因跨校访客且宝藏未开启现场定位而未能计分，前端据此给出明确提示
      visitorLimited: !limitedActivity && earnedPoints === 0 && Number(reward.points) > 0,
      distance: distance === null ? null : Math.round(distance),
      sponsor,
      // 本次活动自动加入的活动与队伍，前端用于提示「已自动参加活动」
      autoJoinedActivity,
      newAchievements
    });
  } catch (error) {
    res.status(500).json({ error: '解锁失败' });
  }
});

router.post('/', auth, requireAdmin, requireSchool, async (req, res) => {
  try {
    const payload = await normalizeImages(normalizeTreasurePayload(req.body));
    delete payload._id;
    // 未填写 MarkerID 时自动生成，避免保存失败
    if (!String(payload.markerId || '').trim()) {
      payload.markerId = `marker-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    }
    payload.schoolId = req.schoolId;
    const treasure = new Treasure(payload);
    await treasure.save();
    // 宝藏的「归属限时活动」与活动的「适用宝藏」是同一个关系，保存后同步进活动列表
    await syncFromTreasure(treasure, null);
    invalidate(TREASURE_CACHE_PREFIX);
    res.json(treasure);
  } catch (error) {
    if (error.code === 'IMAGE_TOO_LARGE') {
      return res.status(413).json({ error: error.message, code: error.code });
    }
    if (error.code === 11000) {
      return res.status(409).json({ error: '该校区内 MarkerID 已存在', code: 'MARKER_EXISTS' });
    }
    res.status(500).json({ error: '创建宝藏失败' });
  }
});

router.put('/:id', auth, requireAdmin, async (req, res) => {
  try {
    const payload = await normalizeImages(normalizeTreasurePayload(req.body));
    // 不允许通过请求体改变归属校区或主键
    delete payload.schoolId;
    delete payload._id;

    // 改动归属活动时需要知道原活动，才能把它从旧活动的适用宝藏列表里移出
    const previous = await Treasure.findOne({ _id: req.params.id, ...schoolScope(req) })
      .select('activityId')
      .lean();
    const treasure = await Treasure.findOneAndUpdate(
      { _id: req.params.id, ...schoolScope(req) },
      payload,
      { new: true }
    );
    if (!treasure) return res.status(404).json({ error: '宝藏不存在', code: 'NOT_FOUND' });
    await syncFromTreasure(treasure, previous ? previous.activityId : null);
    invalidate(TREASURE_CACHE_PREFIX);
    res.json(treasure);
  } catch (error) {
    if (error.code === 'IMAGE_TOO_LARGE') {
      return res.status(413).json({ error: error.message, code: error.code });
    }
    if (error.code === 11000) {
      return res.status(409).json({ error: '该校区内 MarkerID 已存在', code: 'MARKER_EXISTS' });
    }
    res.status(500).json({ error: '更新宝藏失败' });
  }
});

router.delete('/:id', auth, requireAdmin, async (req, res) => {
  try {
    let treasure = await Treasure.findOneAndDelete({
      _id: req.params.id,
      ...schoolScope(req)
    });
    // 超级管理员可跨校区删除：校区上下文不一致时兜底按 ID 删除
    if (!treasure && isSuperAdmin(req.user)) {
      treasure = await Treasure.findOneAndDelete({ _id: req.params.id });
    }
    if (!treasure) return res.status(404).json({ error: '宝藏不存在', code: 'NOT_FOUND' });
    await detachTreasure(treasure._id);
    invalidate(TREASURE_CACHE_PREFIX);
    res.json({ message: '删除成功' });
  } catch (error) {
    res.status(500).json({ error: '删除宝藏失败' });
  }
});

module.exports = router;
