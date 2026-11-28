const express = require('express');
const mongoose = require('mongoose');
const School = require('../models/School');
const { auth, requireAdmin, optionalAuth, isAdminUser } = require('../middleware/auth');
const { sanitizeCampusConfig, DEFAULT_CENTER, DEFAULT_NAME } = require('../services/campusConfig');
const { invalidateSchoolCache } = require('../middleware/school');
const router = express.Router();

const PUBLIC_FIELDS = '_id name code center zoom amapKey amapSecurityCode isActive createdAt';
const CODE_RE = /^[a-z0-9_-]{2,32}$/;

function serialize(school) {
  return {
    _id: school._id,
    name: school.name || DEFAULT_NAME,
    code: school.code,
    center: {
      lat: typeof school.center?.lat === 'number' ? school.center.lat : DEFAULT_CENTER.lat,
      lng: typeof school.center?.lng === 'number' ? school.center.lng : DEFAULT_CENTER.lng
    },
    zoom: typeof school.zoom === 'number' ? school.zoom : 16,
    amapKey: school.amapKey || '',
    amapSecurityCode: school.amapSecurityCode || '',
    isActive: school.isActive !== false,
    createdAt: school.createdAt
  };
}

// 公开读取启用校区；管理员可传 ?all=1 查看含停用校区
router.get('/', optionalAuth, async (req, res) => {
  try {
    const includeAll = req.query.all === '1' && isAdminUser(req.user);
    const query = includeAll ? {} : { isActive: true };
    const schools = await School.find(query).select(PUBLIC_FIELDS).sort({ createdAt: 1 }).lean();
    res.json(schools.map(serialize));
  } catch (error) {
    res.status(500).json({ error: '获取校区列表失败' });
  }
});

router.get('/:id', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: '校区不存在', code: 'NOT_FOUND' });
    }
    const school = await School.findOne({ _id: req.params.id, isActive: true }).lean();
    if (!school) return res.status(404).json({ error: '校区不存在', code: 'NOT_FOUND' });
    res.json(serialize(school));
  } catch (error) {
    res.status(500).json({ error: '获取校区失败' });
  }
});

function buildPayload(body) {
  const sanitized = sanitizeCampusConfig(body);
  if (!sanitized.ok) return sanitized;

  const name = String(body.name || '').trim().slice(0, 40);
  if (!name) {
    return { ok: false, code: 'INVALID_NAME', message: '请填写校区名称' };
  }

  return {
    ok: true,
    value: {
      ...sanitized.value,
      name
    }
  };
}

router.post('/', auth, requireAdmin, async (req, res) => {
  try {
    const body = req.body || {};
    const code = String(body.code || '').trim().toLowerCase();
    if (!CODE_RE.test(code)) {
      return res.status(400).json({
        error: '校区编码需为 2-32 位小写字母、数字、下划线或连字符',
        code: 'INVALID_CODE'
      });
    }

    const result = buildPayload(body);
    if (!result.ok) return res.status(400).json({ error: result.message, code: result.code });

    const school = await School.create({ ...result.value, code });
    invalidateSchoolCache();
    res.json(serialize(school));
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ error: '校区编码已存在', code: 'SCHOOL_CODE_EXISTS' });
    }
    res.status(500).json({ error: '创建校区失败' });
  }
});

router.put('/:id', auth, requireAdmin, async (req, res) => {
  try {
    const body = req.body || {};
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: '校区不存在', code: 'NOT_FOUND' });
    }
    const school = await School.findById(req.params.id);
    if (!school) return res.status(404).json({ error: '校区不存在', code: 'NOT_FOUND' });

    const result = buildPayload({ ...body, name: body.name ?? school.name });
    if (!result.ok) return res.status(400).json({ error: result.message, code: result.code });

    if (body.code !== undefined) {
      const code = String(body.code || '').trim().toLowerCase();
      if (!CODE_RE.test(code)) {
        return res.status(400).json({
          error: '校区编码需为 2-32 位小写字母、数字、下划线或连字符',
          code: 'INVALID_CODE'
        });
      }
      school.code = code;
    }

    Object.assign(school, result.value);
    if (body.isActive !== undefined) school.isActive = Boolean(body.isActive);
    await school.save();
    invalidateSchoolCache();
    res.json(serialize(school));
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ error: '校区编码已存在', code: 'SCHOOL_CODE_EXISTS' });
    }
    res.status(500).json({ error: '更新校区失败' });
  }
});

// 软删除：停用而非物理删除，避免历史数据失去归属
router.delete('/:id', auth, requireAdmin, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: '校区不存在', code: 'NOT_FOUND' });
    }
    const school = await School.findById(req.params.id);
    if (!school) return res.status(404).json({ error: '校区不存在', code: 'NOT_FOUND' });

    if (school.isActive) {
      const activeCount = await School.countDocuments({ isActive: true });
      if (activeCount <= 1) {
        return res.status(400).json({
          error: '至少需要保留一个启用校区',
          code: 'LAST_SCHOOL'
        });
      }
    }

    school.isActive = false;
    await school.save();
    invalidateSchoolCache();
    res.json({ message: '校区已停用', school: serialize(school) });
  } catch (error) {
    res.status(500).json({ error: '停用校区失败' });
  }
});

module.exports = router;
