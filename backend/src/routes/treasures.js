const express = require('express');
const Treasure = require('../models/Treasure');
const { distanceMeters } = require('../utils/geo');
const { evaluateAchievements } = require('../utils/achievements');
const { auth, requireAdmin } = require('../middleware/auth');
const router = express.Router();

const MAX_REFERENCE_IMAGES = 3;
// base64 字符串约 300KB 图片
const MAX_IMAGE_LENGTH = 400000;

// 统一清洗宝藏写入参数：参考图数量/体积、识别围栏半径
function normalizeTreasurePayload(body) {
  const payload = { ...(body || {}) };

  if (Array.isArray(payload.landmarkImages)) {
    const images = payload.landmarkImages
      .filter((src) => typeof src === 'string' && src)
      .slice(0, MAX_REFERENCE_IMAGES);
    if (images.some((src) => src.length > MAX_IMAGE_LENGTH)) {
      const error = new Error('单张参考图过大，请压缩后重试');
      error.code = 'IMAGE_TOO_LARGE';
      throw error;
    }
    payload.landmarkImages = images;
    // 同步首图到旧字段，兼容旧逻辑
    if (!payload.landmarkImage) payload.landmarkImage = images[0] || '';
  }

  if (payload.recognitionRadius !== undefined) {
    const radius = Number(payload.recognitionRadius);
    payload.recognitionRadius = Number.isFinite(radius)
      ? Math.min(1000, Math.max(20, radius))
      : 150;
  }

  return payload;
}

// 列表接口保持轻量，排除体积较大的地标参考图
router.get('/', async (req, res) => {
  try {
    const treasures = await Treasure.find({ isActive: true }).select(
      '-landmarkImage -landmarkImages'
    );
    res.json(treasures);
  } catch (error) {
    res.status(500).json({ error: '获取宝藏列表失败' });
  }
});

// AR 识别专用：返回用于构建参考向量库的字段（含地标参考图）
// 注意：必须定义在 /:id 之前，避免被动态路由吞掉
router.get('/landmarks', async (req, res) => {
  try {
    const raw = await Treasure.find({ isActive: true }).select(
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
    let treasure = null;

    if (req.params.id.length === 24) {
      treasure = await Treasure.findById(req.params.id);
    }

    if (!treasure) {
      treasure = await Treasure.findOne({ markerId: req.params.id });
    }

    if (!treasure) return res.status(404).json({ error: '宝藏不存在' });
    res.json(treasure);
  } catch (error) {
    res.status(500).json({ error: '获取宝藏失败' });
  }
});

router.post('/:id/unlock', auth, async (req, res) => {
  try {
    const treasure = await Treasure.findById(req.params.id);
    if (!treasure) return res.status(404).json({ error: '宝藏不存在', code: 'NOT_FOUND' });

    const hasUnlocked = req.user.unlockedTreasures.some(
      (tid) => tid.toString() === treasure._id.toString()
    );
    // 重复领取按幂等处理，避免前端把已领取当成失败
    if (hasUnlocked) {
      return res.json({
        message: '该宝藏已领取过',
        alreadyUnlocked: true,
        points: req.user.points,
        distance: null,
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

    req.user.unlockedTreasures.push(treasure._id);
    req.user.points += treasure.rewardPoints;

    const totalTreasures = await Treasure.countDocuments({ isActive: true });
    const newAchievements = evaluateAchievements(req.user, { totalTreasures });
    await req.user.save();

    const io = req.app.get('io');
    if (io) io.emit('leaderboard:update');

    res.json({
      message: '解锁成功',
      alreadyUnlocked: false,
      points: req.user.points,
      distance: distance === null ? null : Math.round(distance),
      newAchievements
    });
  } catch (error) {
    res.status(500).json({ error: '解锁失败' });
  }
});

router.post('/', auth, requireAdmin, async (req, res) => {
  try {
    const treasure = new Treasure(normalizeTreasurePayload(req.body));
    await treasure.save();
    res.json(treasure);
  } catch (error) {
    if (error.code === 'IMAGE_TOO_LARGE') {
      return res.status(413).json({ error: error.message, code: error.code });
    }
    res.status(500).json({ error: '创建宝藏失败' });
  }
});

router.put('/:id', auth, requireAdmin, async (req, res) => {
  try {
    const treasure = await Treasure.findByIdAndUpdate(
      req.params.id,
      normalizeTreasurePayload(req.body),
      { new: true }
    );
    if (!treasure) return res.status(404).json({ error: '宝藏不存在' });
    res.json(treasure);
  } catch (error) {
    if (error.code === 'IMAGE_TOO_LARGE') {
      return res.status(413).json({ error: error.message, code: error.code });
    }
    res.status(500).json({ error: '更新宝藏失败' });
  }
});

router.delete('/:id', auth, requireAdmin, async (req, res) => {
  try {
    const treasure = await Treasure.findByIdAndDelete(req.params.id);
    if (!treasure) return res.status(404).json({ error: '宝藏不存在' });
    res.json({ message: '删除成功' });
  } catch (error) {
    res.status(500).json({ error: '删除宝藏失败' });
  }
});

module.exports = router;
