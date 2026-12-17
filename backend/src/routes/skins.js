const express = require('express');
const User = require('../models/User');
const EventLog = require('../models/EventLog');
const { auth, optionalAuth } = require('../middleware/auth');
const { SKINS, findSkin, isOwned } = require('../data/skins');
const router = express.Router();

// 皮肤目录：附带「是否已拥有 / 是否使用中」，游客只能看到免费皮肤为已拥有
function decorate(skin, user) {
  return {
    ...skin,
    owned: isOwned(user, skin),
    active: Boolean(user) && (user.activeSkin || 'default') === skin.id
  };
}

router.get('/', optionalAuth, (req, res) => {
  res.json({
    skins: SKINS.map((skin) => decorate(skin, req.user)),
    balance: req.user ? Number(req.user.points) || 0 : 0,
    activeSkin: req.user ? req.user.activeSkin || 'default' : 'default'
  });
});

// 兑换皮肤：积分原子扣减；已拥有时直接返回 alreadyOwned，重复调用不会重复扣分
router.post('/:id/unlock', auth, async (req, res) => {
  try {
    const skin = findSkin(req.params.id);
    if (!skin) return res.status(404).json({ error: '皮肤不存在', code: 'NOT_FOUND' });
    if (isOwned(req.user, skin)) {
      return res.json({
        alreadyOwned: true,
        skinId: skin.id,
        points: Number(req.user.points) || 0,
        user: req.user
      });
    }

    if (skin.free) {
      const user = await User.findOneAndUpdate(
        { _id: req.user._id },
        { $addToSet: { ownedSkins: skin.id } },
        { new: true }
      );
      return res.json({
        alreadyOwned: false,
        skinId: skin.id,
        cost: 0,
        points: user ? Number(user.points) || 0 : 0,
        user
      });
    }

    // 原子扣分：余额不足时更新失败，不会出现「有皮肤但没扣分」
    const user = await User.findOneAndUpdate(
      { _id: req.user._id, points: { $gte: skin.cost } },
      { $inc: { points: -skin.cost }, $addToSet: { ownedSkins: skin.id } },
      { new: true }
    );
    if (!user) {
      return res.status(400).json({
        error: `积分不足，「${skin.name}」需要 ${skin.cost} 积分`,
        code: 'INSUFFICIENT_POINTS',
        balance: Number(req.user.points) || 0
      });
    }

    EventLog.create({
      type: 'skin',
      userId: req.user._id,
      schoolId: req.user.schoolId || null,
      points: -skin.cost
    }).catch((err) => console.warn('[eventlog] skin 写入失败:', err.message));

    res.json({
      alreadyOwned: false,
      skinId: skin.id,
      cost: skin.cost,
      points: Number(user.points) || 0,
      user
    });
  } catch (error) {
    res.status(500).json({ error: '兑换皮肤失败' });
  }
});

// 启用皮肤：未拥有时拒绝，避免直接改字段绕过兑换
router.post('/:id/apply', auth, async (req, res) => {
  try {
    const skin = findSkin(req.params.id);
    if (!skin) return res.status(404).json({ error: '皮肤不存在', code: 'NOT_FOUND' });
    if (!isOwned(req.user, skin)) {
      return res.status(403).json({ error: '还没有这款皮肤，先用积分兑换', code: 'NOT_OWNED' });
    }
    const user = await User.findOneAndUpdate(
      { _id: req.user._id },
      { $set: { activeSkin: skin.id } },
      { new: true }
    );
    res.json({ skinId: skin.id, user });
  } catch (error) {
    res.status(500).json({ error: '启用皮肤失败' });
  }
});

module.exports = router;
