const express = require('express');
const mongoose = require('mongoose');
const Treasure = require('../models/Treasure');
const Chapter = require('../models/Chapter');
const Activity = require('../models/Activity');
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
const { buildRaceSnapshot } = require('../services/race');
const { emitLeaderboardUpdate, activityRoom, emitRaceProgress } = require('../utils/realtime');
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

// 列表接口：未设置封面时复用第一张地标参考图；参考图本身不直接返回，控制接口体积
router.get('/', async (req, res) => {
  try {
    const load = () =>
      Treasure.find({
        isActive: true,
        isCompetition: { $ne: true },
        ...schoolScope(req)
      });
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
      // 常规 AR 不识别竞赛专属打卡点
      filter.isCompetition = { $ne: true };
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

router.post('/:id/unlock', auth, async (req, res) => {
  try {
    const treasure = await Treasure.findOne({ _id: req.params.id, ...schoolScope(req) });
    if (!treasure) return res.status(404).json({ error: '宝藏不存在', code: 'NOT_FOUND' });

    const hasUnlocked = req.user.unlockedTreasures.some(
      (tid) => tid.toString() === treasure._id.toString()
    );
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

    // 活动专属宝藏：产物计入该活动的限时积分，活动结束后立即失效
    const limitedActivity = treasure.activityId ? await Activity.findById(treasure.activityId) : null;
    if (treasure.activityId && !isActivityLive(limitedActivity)) {
      return res.status(400).json({ error: '该活动已结束，限时宝藏不可解锁', code: 'ACTIVITY_ENDED' });
    }

    // 活动加成：倍率 + 固定加分，并受适用范围/人群/次数限制
    const activity = await getActiveActivity(treasure.schoolId || req.schoolId);
    const reward = await rewardFor({
      user: req.user,
      activity,
      treasureId: treasure._id,
      basePoints: treasure.rewardPoints
    });
    // 访客（跨校浏览）只能通过实地解锁得分：宝藏必须开启定位校验并已配置坐标
    const earnedPoints = visitorTreasureReward(req, treasure, reward.points);
    // 限时宝藏不增加全局积分，改为发放活动限时积分
    const awardedPoints = limitedActivity ? 0 : earnedPoints;

    // 原子占用解锁：只有尚未解锁时才写入，避免并发双击重复加分
    const updatedUser = await User.findOneAndUpdate(
      { _id: req.user._id, unlockedTreasures: { $ne: treasure._id } },
      {
        $addToSet: { unlockedTreasures: treasure._id },
        $inc: { points: awardedPoints }
      },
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
      multiplier: reward.multiplier,
      bonus: reward.bonus,
      distance: distance === null ? null : Math.round(distance),
      sponsor,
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

    const treasure = await Treasure.findOneAndUpdate(
      { _id: req.params.id, ...schoolScope(req) },
      payload,
      { new: true }
    );
    if (!treasure) return res.status(404).json({ error: '宝藏不存在', code: 'NOT_FOUND' });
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
    invalidate(TREASURE_CACHE_PREFIX);
    res.json({ message: '删除成功' });
  } catch (error) {
    res.status(500).json({ error: '删除宝藏失败' });
  }
});

module.exports = router;
