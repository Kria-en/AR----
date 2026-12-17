// 校园商户：学生端浏览与点击统计；管理员维护商户资料与广告位归属
const express = require('express');
const mongoose = require('mongoose');
const Merchant = require('../models/Merchant');
const ShopItem = require('../models/ShopItem');
const { auth, optionalAuth, requireAdmin } = require('../middleware/auth');
const { requireSchool, schoolScope } = require('../middleware/school');
const { materializeImages } = require('../services/assetStore');

const router = express.Router();

const CATEGORIES = ['food', 'drink', 'print', 'retail', 'service', 'other'];

// Logo 支持本地上传（dataURL 随表单提交），保存前转存对象存储，避免 base64 直接进数据库
async function resolveLogo(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const [url] = await materializeImages([raw]);
  return url || '';
}

async function normalizeMerchant(body = {}) {
  const name = String(body.name || '').trim().slice(0, 40);
  if (!name) return { ok: false, code: 'INVALID_NAME', message: '请填写商户名称' };

  const tags = Array.isArray(body.tags)
    ? body.tags
        .map((tag) => String(tag || '').trim().slice(0, 20))
        .filter(Boolean)
        .slice(0, 10)
    : [];

  const lat = Number(body.location && body.location.lat);
  const lng = Number(body.location && body.location.lng);
  const sortOrder = Number(body.sortOrder || 0);

  return {
    ok: true,
    value: {
      name,
      category: CATEGORIES.includes(body.category) ? body.category : 'other',
      logo: await resolveLogo(body.logo),
      description: String(body.description || '').slice(0, 200),
      address: String(body.address || '').slice(0, 120),
      location: {
        lat: Number.isFinite(lat) ? lat : null,
        lng: Number.isFinite(lng) ? lng : null
      },
      phone: String(body.phone || '').slice(0, 30),
      tags,
      sortOrder: Number.isInteger(sortOrder) ? Math.min(9999, Math.max(0, sortOrder)) : 0,
      isActive: body.isActive === undefined ? true : Boolean(body.isActive)
    }
  };
}

// 学生端：本校启用商户 + 在售商品数（游客可浏览）
router.get('/', optionalAuth, requireSchool, async (req, res) => {
  try {
    const [merchants, counts] = await Promise.all([
      Merchant.find({ schoolId: req.schoolId, isActive: true })
        .sort({ sortOrder: 1, createdAt: 1 })
        .lean(),
      ShopItem.aggregate([
        {
          $match: {
            schoolId: new mongoose.Types.ObjectId(req.schoolId),
            isActive: true,
            merchantId: { $ne: null }
          }
        },
        { $group: { _id: '$merchantId', count: { $sum: 1 } } }
      ])
    ]);
    const countMap = new Map(counts.map((row) => [String(row._id), row.count]));
    res.json(
      merchants.map((merchant) => ({
        ...merchant,
        offerCount: countMap.get(String(merchant._id)) || 0
      }))
    );
  } catch (error) {
    res.status(500).json({ error: '获取商户失败' });
  }
});

// 管理员：本校全部商户（含停用）
router.get('/admin', auth, requireAdmin, requireSchool, async (req, res) => {
  try {
    const merchants = await Merchant.find({ schoolId: req.schoolId })
      .sort({ sortOrder: 1, createdAt: -1 })
      .lean();
    res.json(merchants);
  } catch (error) {
    res.status(500).json({ error: '获取商户失败' });
  }
});

router.post('/admin', auth, requireAdmin, requireSchool, async (req, res) => {
  try {
    const result = await normalizeMerchant(req.body);
    if (!result.ok) return res.status(400).json({ error: result.message, code: result.code });
    const merchant = await Merchant.create({ ...result.value, schoolId: req.schoolId });
    res.json(merchant);
  } catch (error) {
    res.status(500).json({ error: '创建商户失败' });
  }
});

router.put('/admin/:id', auth, requireAdmin, async (req, res) => {
  try {
    const result = await normalizeMerchant(req.body);
    if (!result.ok) return res.status(400).json({ error: result.message, code: result.code });
    const merchant = await Merchant.findOneAndUpdate(
      { _id: req.params.id, ...schoolScope(req) },
      result.value,
      { new: true }
    );
    if (!merchant) return res.status(404).json({ error: '商户不存在', code: 'NOT_FOUND' });
    res.json(merchant);
  } catch (error) {
    res.status(500).json({ error: '更新商户失败' });
  }
});

// 删除：有商品的商户只停用，避免商品失去归属
router.delete('/admin/:id', auth, requireAdmin, async (req, res) => {
  try {
    const merchant = await Merchant.findOne({
      _id: req.params.id,
      ...schoolScope(req)
    });
    if (!merchant) return res.status(404).json({ error: '商户不存在', code: 'NOT_FOUND' });
    const itemCount = await ShopItem.countDocuments({ merchantId: merchant._id });
    if (itemCount > 0) {
      merchant.isActive = false;
      await merchant.save();
      return res.json({
        message: `该商户下还有 ${itemCount} 个商品，已改为停用`,
        isActive: false
      });
    }
    await merchant.deleteOne();
    res.json({ message: '删除成功' });
  } catch (error) {
    res.status(500).json({ error: '删除商户失败' });
  }
});

// 学生端：商户详情 + 在售商品，同时统计曝光（游客可浏览）
router.get('/:id', optionalAuth, requireSchool, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: '商户不存在', code: 'NOT_FOUND' });
    }
    const merchant = await Merchant.findOne({
      _id: req.params.id,
      schoolId: req.schoolId,
      isActive: true
    }).lean();
    if (!merchant) return res.status(404).json({ error: '商户不存在', code: 'NOT_FOUND' });

    // 曝光在返回前累加，保证页面拿到的数字包含本次浏览
    await Merchant.updateOne({ _id: merchant._id }, { $inc: { viewCount: 1 } });
    merchant.viewCount = (merchant.viewCount || 0) + 1;
    const items = await ShopItem.find({
      schoolId: req.schoolId,
      merchantId: merchant._id,
      isActive: true
    })
      .sort({ featured: -1, sortOrder: 1, cost: 1 })
      .lean();

    res.json({ ...merchant, items });
  } catch (error) {
    res.status(500).json({ error: '获取商户详情失败' });
  }
});

// 学生端：点击商户（进入页面/点击广告位，游客点击同样计入曝光）
router.post('/:id/click', optionalAuth, requireSchool, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: '商户不存在', code: 'NOT_FOUND' });
    }
    await Merchant.updateOne(
      { _id: req.params.id, schoolId: req.schoolId },
      { $inc: { clickCount: 1 } }
    );
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ error: '统计失败' });
  }
});

module.exports = router;
