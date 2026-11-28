const express = require('express');
const mongoose = require('mongoose');
const ShopItem = require('../models/ShopItem');
const Redemption = require('../models/Redemption');
const EventLog = require('../models/EventLog');
const User = require('../models/User');
const { auth, requireAdmin } = require('../middleware/auth');
const { requireSchool, schoolScope } = require('../middleware/school');
const { normalizeShopItem, checkRedeemEligibility } = require('../services/shop');
const { evaluateAchievements } = require('../utils/achievements');
const router = express.Router();

// 本人对各商品的已兑换数量（被驳回的不计入）
async function redeemedCounts(userId) {
  const rows = await Redemption.aggregate([
    { $match: { userId: new mongoose.Types.ObjectId(userId), status: { $ne: 'rejected' } } },
    { $group: { _id: '$itemId', count: { $sum: 1 } } }
  ]);
  const map = new Map();
  rows.forEach((row) => map.set(String(row._id), row.count));
  return map;
}

// 玩家：本校上架商品 + 个人剩余可兑换次数
router.get('/items', auth, requireSchool, async (req, res) => {
  try {
    const [items, counts] = await Promise.all([
      ShopItem.find({ schoolId: req.schoolId, isActive: true }).sort({ cost: 1 }).lean(),
      redeemedCounts(req.user._id)
    ]);
    res.json(
      items.map((item) => {
        const redeemed = counts.get(String(item._id)) || 0;
        const limit = Number(item.limitPerUser) || 0;
        return {
          ...item,
          redeemedCount: redeemed,
          remainingLimit: limit > 0 ? Math.max(0, limit - redeemed) : null
        };
      })
    );
  } catch (error) {
    res.status(500).json({ error: '获取商品失败' });
  }
});

// 玩家：我的兑换记录
router.get('/redemptions', auth, async (req, res) => {
  try {
    const rows = await Redemption.find({ userId: req.user._id })
      .sort({ createdAt: -1 })
      .limit(50)
      .populate('itemId', 'image')
      .lean();
    res.json(
      rows.map((row) => ({
        ...row,
        image: row.itemId ? row.itemId.image : ''
      }))
    );
  } catch (error) {
    res.status(500).json({ error: '获取兑换记录失败' });
  }
});

router.post('/redeem', auth, requireSchool, async (req, res) => {
  try {
    const itemId = req.body && req.body.itemId;
    if (!mongoose.isValidObjectId(itemId)) {
      return res.status(400).json({ error: '商品参数不合法', code: 'INVALID_ITEM' });
    }
    const item = await ShopItem.findOne({ _id: itemId, schoolId: req.schoolId });
    if (!item) return res.status(404).json({ error: '商品不存在', code: 'NOT_FOUND' });

    const redeemed = await Redemption.countDocuments({
      userId: req.user._id,
      itemId: item._id,
      status: { $ne: 'rejected' }
    });
    const problem = checkRedeemEligibility({
      item,
      points: req.user.points || 0,
      redeemedCount: redeemed
    });
    if (problem) {
      const status = problem.code === 'INSUFFICIENT_POINTS' ? 400 : 409;
      return res.status(status).json({ error: problem.message, code: problem.code });
    }

    // 原子扣分，避免并发超兑
    const user = await User.findOneAndUpdate(
      { _id: req.user._id, points: { $gte: item.cost } },
      { $inc: { points: -item.cost } },
      { new: true }
    );
    if (!user) {
      return res.status(400).json({ error: '积分不足', code: 'INSUFFICIENT_POINTS' });
    }

    // 原子扣库存，失败时回滚积分
    const stocked = await ShopItem.findOneAndUpdate(
      { _id: item._id, stock: { $gte: 1 } },
      { $inc: { stock: -1 } },
      { new: true }
    );
    if (!stocked) {
      await User.updateOne({ _id: req.user._id }, { $inc: { points: item.cost } });
      return res.status(409).json({ error: '商品已售罄', code: 'OUT_OF_STOCK' });
    }

    const redemption = await Redemption.create({
      schoolId: req.schoolId,
      userId: req.user._id,
      itemId: item._id,
      itemName: item.name,
      cost: item.cost
    });

    EventLog.create({
      type: 'redeem',
      userId: req.user._id,
      schoolId: req.schoolId,
      points: -item.cost
    }).catch((err) => console.warn('[eventlog] redeem 写入失败:', err.message));

    const newAchievements = evaluateAchievements(user, { redemptionCount: redeemed + 1 });
    if (newAchievements.length > 0) await user.save();

    res.json({
      message: '兑换成功',
      points: user.points,
      redemption,
      newAchievements
    });
  } catch (error) {
    res.status(500).json({ error: '兑换失败' });
  }
});

// ---------- 管理员 ----------

// 管理员：包含停用商品的完整列表
router.get('/items/admin', auth, requireAdmin, requireSchool, async (req, res) => {
  try {
    const items = await ShopItem.find({ schoolId: req.schoolId }).sort({ createdAt: -1 }).lean();
    res.json(items);
  } catch (error) {
    res.status(500).json({ error: '获取商品失败' });
  }
});

router.post('/items', auth, requireAdmin, requireSchool, async (req, res) => {
  try {
    const result = normalizeShopItem(req.body);
    if (!result.ok) return res.status(400).json({ error: result.message, code: result.code });
    const item = await ShopItem.create({ ...result.value, schoolId: req.schoolId });
    res.json(item);
  } catch (error) {
    res.status(500).json({ error: '创建商品失败' });
  }
});

router.put('/items/:id', auth, requireAdmin, async (req, res) => {
  try {
    const result = normalizeShopItem(req.body);
    if (!result.ok) return res.status(400).json({ error: result.message, code: result.code });
    const item = await ShopItem.findOneAndUpdate(
      { _id: req.params.id, ...schoolScope(req) },
      result.value,
      { new: true }
    );
    if (!item) return res.status(404).json({ error: '商品不存在', code: 'NOT_FOUND' });
    res.json(item);
  } catch (error) {
    res.status(500).json({ error: '更新商品失败' });
  }
});

router.delete('/items/:id', auth, requireAdmin, async (req, res) => {
  try {
    const item = await ShopItem.findOneAndDelete({ _id: req.params.id, ...schoolScope(req) });
    if (!item) return res.status(404).json({ error: '商品不存在', code: 'NOT_FOUND' });
    res.json({ message: '删除成功' });
  } catch (error) {
    res.status(500).json({ error: '删除商品失败' });
  }
});

// 管理员：本校兑换记录（待核销优先）
router.get('/redemptions/admin', auth, requireAdmin, requireSchool, async (req, res) => {
  try {
    const rows = await Redemption.find({ schoolId: req.schoolId })
      .sort({ status: 1, createdAt: -1 })
      .limit(200)
      .populate('userId', 'nickname username')
      .lean();
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: '获取兑换记录失败' });
  }
});

router.post('/redemptions/:id/fulfill', auth, requireAdmin, async (req, res) => {
  try {
    const redemption = await Redemption.findOneAndUpdate(
      { _id: req.params.id, ...schoolScope(req), status: 'pending' },
      { $set: { status: 'fulfilled', reviewedBy: req.user._id, reviewedAt: new Date() } },
      { new: true }
    );
    if (!redemption) {
      return res.status(404).json({ error: '记录不存在或已处理', code: 'NOT_PENDING' });
    }
    res.json(redemption);
  } catch (error) {
    res.status(500).json({ error: '核销失败' });
  }
});

// 驳回：返还积分与库存，状态变更保证只返一次
router.post('/redemptions/:id/reject', auth, requireAdmin, async (req, res) => {
  try {
    const redemption = await Redemption.findOneAndUpdate(
      { _id: req.params.id, ...schoolScope(req), status: 'pending' },
      { $set: { status: 'rejected', reviewedBy: req.user._id, reviewedAt: new Date() } },
      { new: true }
    );
    if (!redemption) {
      return res.status(404).json({ error: '记录不存在或已处理', code: 'NOT_PENDING' });
    }
    await User.updateOne({ _id: redemption.userId }, { $inc: { points: redemption.cost } });
    await ShopItem.updateOne({ _id: redemption.itemId }, { $inc: { stock: 1 } });
    res.json(redemption);
  } catch (error) {
    res.status(500).json({ error: '驳回失败' });
  }
});

module.exports = router;
