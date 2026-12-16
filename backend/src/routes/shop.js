const express = require('express');
const mongoose = require('mongoose');
const ShopItem = require('../models/ShopItem');
const Redemption = require('../models/Redemption');
const Merchant = require('../models/Merchant');
const EventLog = require('../models/EventLog');
const User = require('../models/User');
const Notification = require('../models/Notification');
const { auth, optionalAuth, requireAdmin } = require('../middleware/auth');
const { requireSchool, schoolScope } = require('../middleware/school');
const { userRoom } = require('../utils/realtime');
const {
  normalizeShopItem,
  checkRedeemEligibility,
  checkCampusLocation,
  CATEGORIES,
  generateRedemptionCode,
  normalizeRedemptionCode,
  isCodeExpired
} = require('../services/shop');
const { evaluateAchievements } = require('../utils/achievements');
const { materializeImages } = require('../services/assetStore');
const Activity = require('../models/Activity');
const {
  isActivityLive,
  getBalance: getActivityPointBalance,
  deductPoints: deductActivityPoints,
  restorePoints: restoreActivityPoints
} = require('../services/activityPoints');
const router = express.Router();

// 商品图：前端上传的 DataURL 落盘为可访问 URL，已是 URL 的保持原样
async function resolveItemImage(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (!raw.startsWith('data:image/')) return raw.slice(0, 500);
  const [url] = await materializeImages([raw]);
  return url || '';
}

function redemptionUserId(redemption) {
  const value = redemption && redemption.userId;
  if (!value) return null;
  return typeof value === 'object' && value._id ? value._id : value;
}

// 兑换状态变化时提醒用户：站内通知 + 实时推送给本人（只刷自己的铃铛）
function notifyRedemptionStatus(req, redemption, status) {
  const userId = redemptionUserId(redemption);
  if (!userId) return;
  const approved = status === 'fulfilled';
  const itemName = redemption.itemName || '兑换商品';
  const timeText = new Date().toLocaleString('zh-CN', {
    timeZone: 'Asia/Shanghai',
    hour12: false
  });
  const title = approved ? `兑换已核销：${itemName}` : `兑换已驳回：${itemName}`;
  const content = approved
    ? `${redemption.merchantName ? `核销门店：${redemption.merchantName}。` : ''}核销时间：${timeText}。兑换码已失效，可在商城「我的兑换」里查看。`
    : `本次兑换消耗的 ${redemption.cost || 0} 积分与库存已返还，可在商城「我的兑换」里查看。`;
  Notification.create({
    schoolId: redemption.schoolId,
    title: String(title).slice(0, 60),
    content: String(content).slice(0, 500),
    type: 'system',
    link: '/shop',
    toId: userId,
    createdBy: req.user ? req.user._id : null
  })
    .then((item) => {
      const io = req.app.get('io');
      if (io) io.to(userRoom(userId)).emit('notification:new', { title: item.title });
    })
    .catch(() => {});
}

// 生成兑换码并写入记录；唯一索引冲突时自动重试
async function createRedemptionWithCode(doc) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      return await Redemption.create({ ...doc, code: generateRedemptionCode() });
    } catch (error) {
      if (error && error.code === 11000) continue;
      throw error;
    }
  }
  const error = new Error('CODE_GENERATION_FAILED');
  error.code = 'CODE_GENERATION_FAILED';
  throw error;
}

// 校验商品绑定的商户属于本校，返回商户文档或 null（自营）
async function resolveMerchant(schoolId, merchantId) {
  if (!merchantId) return null;
  if (!mongoose.isValidObjectId(merchantId)) return null;
  return Merchant.findOne({ _id: merchantId, schoolId }).lean();
}

// 批量取商户摘要，附带在商品上展示
async function loadMerchantMap(schoolId) {
  const rows = await Merchant.find({ schoolId }).select('name logo').lean();
  const map = new Map();
  rows.forEach((row) => map.set(String(row._id), row));
  return map;
}

function merchantBrief(merchant) {
  if (!merchant) return null;
  return {
    _id: merchant._id,
    name: merchant.name,
    logo: merchant.logo || ''
  };
}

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

// 玩家：本校上架商品 + 个人剩余可兑换次数（游客可浏览，兑换仍需登录）
router.get('/items', optionalAuth, requireSchool, async (req, res) => {
  try {
    const filter = { schoolId: req.schoolId, isActive: true };
    if (CATEGORIES.includes(req.query.category)) filter.category = req.query.category;
    const [items, counts, merchantMap] = await Promise.all([
      ShopItem.find(filter).sort({ featured: -1, sortOrder: 1, cost: 1 }).lean(),
      req.user ? redeemedCounts(req.user._id) : Promise.resolve(new Map()),
      loadMerchantMap(req.schoolId)
    ]);
    res.json(
      items.map((item) => {
        const redeemed = counts.get(String(item._id)) || 0;
        const limit = Number(item.limitPerUser) || 0;
        return {
          ...item,
          merchant: item.merchantId
            ? merchantBrief(merchantMap.get(String(item.merchantId)))
            : null,
          redeemedCount: redeemed,
          remainingLimit: req.user && limit > 0 ? Math.max(0, limit - redeemed) : null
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
    // 兑换不限账号归属校区，只要当前定位落在浏览校区范围内即可
    const campusProblem = checkCampusLocation({
      school: req.school,
      coords: { lat: req.body && req.body.lat, lng: req.body && req.body.lng }
    });
    if (campusProblem) {
      return res.status(403).json({ error: campusProblem.message, code: campusProblem.code });
    }
    const itemId = req.body && req.body.itemId;
    if (!mongoose.isValidObjectId(itemId)) {
      return res.status(400).json({ error: '商品参数不合法', code: 'INVALID_ITEM' });
    }
    const item = await ShopItem.findOne({ _id: itemId, schoolId: req.schoolId });
    if (!item) return res.status(404).json({ error: '商品不存在', code: 'NOT_FOUND' });

    // 限时奖励：只能在绑定的活动进行中兑换，使用活动限时积分结算
    const limitedActivity = item.activityId ? await Activity.findById(item.activityId) : null;
    if (item.activityId && !isActivityLive(limitedActivity)) {
      return res.status(400).json({ error: '该限时奖励已结束', code: 'ACTIVITY_ENDED' });
    }

    const redeemed = await Redemption.countDocuments({
      userId: req.user._id,
      itemId: item._id,
      status: { $ne: 'rejected' }
    });
    // 余额来源：限时奖励看活动积分，其余看全局积分
    const availablePoints = limitedActivity
      ? await getActivityPointBalance(item.activityId, req.user._id)
      : req.user.points || 0;
    const problem = checkRedeemEligibility({
      item,
      points: availablePoints,
      redeemedCount: redeemed
    });
    if (problem) {
      const status = problem.code === 'INSUFFICIENT_POINTS' ? 400 : 409;
      const code = problem.code === 'INSUFFICIENT_POINTS' && limitedActivity
        ? 'INSUFFICIENT_ACTIVITY_POINTS'
        : problem.code;
      return res.status(status).json({ error: problem.message, code, balance: availablePoints });
    }

    let user;
    let activityPointsBalance = null;
    if (limitedActivity) {
      // 原子扣活动积分，余额不足直接失败
      activityPointsBalance = await deductActivityPoints({
        activityId: item.activityId,
        userId: req.user._id,
        points: item.cost
      });
      if (activityPointsBalance === null) {
        return res.status(400).json({
          error: '限时积分不足',
          code: 'INSUFFICIENT_ACTIVITY_POINTS',
          balance: availablePoints
        });
      }
      user = await User.findById(req.user._id);
      if (!user) return res.status(401).json({ error: '登录状态失效', code: 'UNAUTHORIZED' });
    } else {
      // 原子扣分，避免并发超兑
      user = await User.findOneAndUpdate(
        { _id: req.user._id, points: { $gte: item.cost } },
        { $inc: { points: -item.cost } },
        { new: true }
      );
      if (!user) {
        return res.status(400).json({ error: '积分不足', code: 'INSUFFICIENT_POINTS' });
      }
    }

    // 原子扣库存，失败时回滚对应积分
    const stocked = await ShopItem.findOneAndUpdate(
      { _id: item._id, stock: { $gte: 1 } },
      { $inc: { stock: -1 } },
      { new: true }
    );
    if (!stocked) {
      if (limitedActivity) {
        await restoreActivityPoints({
          activityId: item.activityId,
          userId: req.user._id,
          points: item.cost
        });
      } else {
        await User.updateOne({ _id: req.user._id }, { $inc: { points: item.cost } });
      }
      return res.status(409).json({ error: '商品已售罄', code: 'OUT_OF_STOCK' });
    }

    const merchant = item.merchantId
      ? await resolveMerchant(req.schoolId, item.merchantId)
      : null;
    const validDays = Number(item.validDays) || 0;
    const expiresAt =
      validDays > 0 ? new Date(Date.now() + validDays * 24 * 60 * 60 * 1000) : null;

    let redemption;
    try {
      redemption = await createRedemptionWithCode({
        schoolId: req.schoolId,
        userId: req.user._id,
        itemId: item._id,
        itemName: item.name,
        cost: item.cost,
        activityId: limitedActivity ? limitedActivity._id : null,
        paidWith: limitedActivity ? 'activity' : 'points',
        merchantId: merchant ? merchant._id : null,
        merchantName: merchant ? merchant.name : '',
        expiresAt
      });
    } catch (error) {
      // 凭证写入失败时回滚积分与库存
      if (limitedActivity) {
        await restoreActivityPoints({
          activityId: item.activityId,
          userId: req.user._id,
          points: item.cost
        });
      } else {
        await User.updateOne({ _id: req.user._id }, { $inc: { points: item.cost } });
      }
      await ShopItem.updateOne({ _id: item._id }, { $inc: { stock: 1 } });
      throw error;
    }

    EventLog.create({
      type: 'redeem',
      userId: req.user._id,
      schoolId: req.schoolId,
      activityId: limitedActivity ? limitedActivity._id : null,
      points: -item.cost
    }).catch((err) => console.warn('[eventlog] redeem 写入失败:', err.message));

    const newAchievements = evaluateAchievements(user, { redemptionCount: redeemed + 1 });
    if (newAchievements.length > 0) await user.save();

    res.json({
      message: '兑换成功',
      points: user.points,
      activityPointsBalance,
      paidWith: limitedActivity ? 'activity' : 'points',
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
    const items = await ShopItem.find({ schoolId: req.schoolId })
      .sort({ featured: -1, sortOrder: 1, createdAt: -1 })
      .lean();
    res.json(items);
  } catch (error) {
    res.status(500).json({ error: '获取商品失败' });
  }
});

router.post('/items', auth, requireAdmin, requireSchool, async (req, res) => {
  try {
    const result = normalizeShopItem(req.body);
    if (!result.ok) return res.status(400).json({ error: result.message, code: result.code });
    if (result.value.merchantId) {
      const merchant = await Merchant.findOne({
        _id: result.value.merchantId,
        schoolId: req.schoolId
      })
        .select('_id')
        .lean();
      if (!merchant) {
        return res.status(400).json({ error: '商户不存在', code: 'INVALID_MERCHANT' });
      }
    }
    const item = await ShopItem.create({
      ...result.value,
      image: await resolveItemImage(result.value.image),
      schoolId: req.schoolId
    });
    res.json(item);
  } catch (error) {
    res.status(500).json({ error: '创建商品失败' });
  }
});

router.put('/items/:id', auth, requireAdmin, async (req, res) => {
  try {
    const result = normalizeShopItem(req.body);
    if (!result.ok) return res.status(400).json({ error: result.message, code: result.code });
    if (result.value.merchantId) {
      const merchant = await Merchant.findOne({
        _id: result.value.merchantId,
        schoolId: req.schoolId
      })
        .select('_id')
        .lean();
      if (!merchant) {
        return res.status(400).json({ error: '商户不存在', code: 'INVALID_MERCHANT' });
      }
    }
    const item = await ShopItem.findOneAndUpdate(
      { _id: req.params.id, ...schoolScope(req) },
      { ...result.value, image: await resolveItemImage(result.value.image) },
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

// 管理员：本校兑换记录（待核销优先），支持按状态与关键词筛选
router.get('/redemptions/admin', auth, requireAdmin, requireSchool, async (req, res) => {
  try {
    const filter = { schoolId: req.schoolId };
    if (['pending', 'fulfilled', 'rejected'].includes(req.query.status)) {
      filter.status = req.query.status;
    }
    const keyword = String(req.query.keyword || '').trim();
    if (keyword) {
      const pattern = new RegExp(keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      const users = await User.find({ nickname: pattern }).select('_id').limit(50).lean();
      filter.$or = [
        { code: new RegExp(normalizeRedemptionCode(keyword) || '^$', 'i') },
        { itemName: pattern },
        { merchantName: pattern },
        { userId: { $in: users.map((user) => user._id) } }
      ];
    }
    const rows = await Redemption.find(filter)
      .sort({ status: 1, createdAt: -1 })
      .limit(200)
      .populate('userId', 'nickname username')
      .lean();
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: '获取兑换记录失败' });
  }
});

// 管理员：按兑换码核销（扫码或手输）
router.post('/redemptions/verify', auth, requireAdmin, requireSchool, async (req, res) => {
  try {
    const code = normalizeRedemptionCode(req.body && req.body.code);
    if (code.length !== 8) {
      return res.status(400).json({ error: '请输入 8 位兑换码', code: 'INVALID_CODE' });
    }
    const redemption = await Redemption.findOne({ schoolId: req.schoolId, code })
      .populate('userId', 'nickname username')
      .lean();
    if (!redemption) {
      return res.status(404).json({ error: '兑换码不存在', code: 'CODE_NOT_FOUND' });
    }
    if (redemption.status !== 'pending') {
      return res.status(409).json({
        error: redemption.status === 'fulfilled' ? '该兑换码已核销' : '该兑换码已作废',
        code: 'NOT_PENDING'
      });
    }
    if (isCodeExpired(redemption)) {
      return res.status(410).json({ error: '兑换码已过期', code: 'CODE_EXPIRED' });
    }
    const now = new Date();
    const updated = await Redemption.findOneAndUpdate(
      { _id: redemption._id, status: 'pending' },
      {
        $set: {
          status: 'fulfilled',
          usedAt: now,
          verifiedBy: req.user._id,
          reviewedBy: req.user._id,
          reviewedAt: now
        }
      },
      { new: true }
    )
      .populate('userId', 'nickname username')
      .lean();
    if (!updated) {
      return res.status(409).json({ error: '该兑换码已核销', code: 'NOT_PENDING' });
    }
    notifyRedemptionStatus(req, updated, 'fulfilled');
    res.json({ message: '核销成功', redemption: updated });
  } catch (error) {
    res.status(500).json({ error: '核销失败' });
  }
});

// 管理员：商城运营数据（兑换/核销/积分消耗 + 商户曝光转化）
router.get('/admin/stats', auth, requireAdmin, requireSchool, async (req, res) => {
  try {
    const days = Math.min(90, Math.max(1, Number(req.query.days) || 7));
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const schoolObjectId = new mongoose.Types.ObjectId(req.schoolId);
    const [byStatus, byItem, byMerchant, merchants] = await Promise.all([
      Redemption.aggregate([
        { $match: { schoolId: schoolObjectId, createdAt: { $gte: since } } },
        { $group: { _id: '$status', count: { $sum: 1 }, points: { $sum: '$cost' } } }
      ]),
      Redemption.aggregate([
        { $match: { schoolId: schoolObjectId, createdAt: { $gte: since } } },
        { $group: { _id: '$itemName', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 5 }
      ]),
      Redemption.aggregate([
        {
          $match: {
            schoolId: schoolObjectId,
            createdAt: { $gte: since },
            merchantId: { $ne: null }
          }
        },
        {
          $group: {
            _id: { merchantId: '$merchantId', status: '$status' },
            count: { $sum: 1 },
            points: { $sum: '$cost' }
          }
        }
      ]),
      Merchant.find({ schoolId: req.schoolId })
        .select('name viewCount clickCount isActive')
        .lean()
    ]);

    const totals = { redemptions: 0, pending: 0, fulfilled: 0, rejected: 0, pointsSpent: 0 };
    byStatus.forEach((row) => {
      totals.redemptions += row.count;
      if (row._id === 'pending') totals.pending = row.count;
      if (row._id === 'fulfilled') totals.fulfilled = row.count;
      if (row._id === 'rejected') totals.rejected = row.count;
      if (row._id !== 'rejected') totals.pointsSpent += row.points;
    });

    const merchantStats = new Map();
    byMerchant.forEach((row) => {
      const id = String(row._id.merchantId);
      if (!merchantStats.has(id)) {
        merchantStats.set(id, { redemptions: 0, fulfilled: 0, points: 0 });
      }
      const stat = merchantStats.get(id);
      stat.redemptions += row.count;
      stat.points += row.points;
      if (row._id.status === 'fulfilled') stat.fulfilled += row.count;
    });

    res.json({
      days,
      totals,
      topItems: byItem.map((row) => ({ name: row._id, count: row.count })),
      merchants: merchants.map((merchant) => {
        const stat = merchantStats.get(String(merchant._id)) || {
          redemptions: 0,
          fulfilled: 0,
          points: 0
        };
        return {
          _id: merchant._id,
          name: merchant.name,
          isActive: merchant.isActive,
          views: merchant.viewCount || 0,
          clicks: merchant.clickCount || 0,
          redemptions: stat.redemptions,
          fulfilled: stat.fulfilled,
          pointsSpent: stat.points
        };
      })
    });
  } catch (error) {
    res.status(500).json({ error: '获取统计数据失败' });
  }
});

// 管理员：导出核销明细 CSV（用于和商户对账）
router.get('/redemptions/admin/export', auth, requireAdmin, requireSchool, async (req, res) => {
  try {
    const days = Math.min(180, Math.max(1, Number(req.query.days) || 30));
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const rows = await Redemption.find({ schoolId: req.schoolId, createdAt: { $gte: since } })
      .sort({ createdAt: -1 })
      .limit(5000)
      .populate('userId', 'nickname username')
      .lean();

    const statusText = { pending: '待核销', fulfilled: '已核销', rejected: '已驳回' };
    const cell = (value) => `"${String(value === null || value === undefined ? '' : value).replace(/"/g, '""')}"`;
    const fmt = (value) => (value ? new Date(value).toISOString().slice(0, 19).replace('T', ' ') : '');
    const lines = [
      ['兑换时间', '兑换码', '商品', '商户', '学生', '积分', '状态', '有效期至', '核销时间'],
      ...rows.map((row) => [
        fmt(row.createdAt),
        row.code || '',
        row.itemName || '',
        row.merchantName || '学校自营',
        row.userId ? row.userId.nickname || row.userId.username : '',
        row.cost,
        statusText[row.status] || row.status,
        fmt(row.expiresAt),
        fmt(row.usedAt)
      ])
    ];
    const csv = '\uFEFF' + lines.map((cols) => cols.map(cell).join(',')).join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="redemptions-${days}d.csv"`
    );
    res.send(csv);
  } catch (error) {
    res.status(500).json({ error: '导出失败' });
  }
});

router.post('/redemptions/:id/fulfill', auth, requireAdmin, async (req, res) => {
  try {
    const redemption = await Redemption.findOneAndUpdate(
      { _id: req.params.id, ...schoolScope(req), status: 'pending' },
      {
        $set: {
          status: 'fulfilled',
          usedAt: new Date(),
          verifiedBy: req.user._id,
          reviewedBy: req.user._id,
          reviewedAt: new Date()
        }
      },
      { new: true }
    );
    if (!redemption) {
      return res.status(404).json({ error: '记录不存在或已处理', code: 'NOT_PENDING' });
    }
    notifyRedemptionStatus(req, redemption, 'fulfilled');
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
    notifyRedemptionStatus(req, redemption, 'rejected');
    res.json(redemption);
  } catch (error) {
    res.status(500).json({ error: '驳回失败' });
  }
});

module.exports = router;
