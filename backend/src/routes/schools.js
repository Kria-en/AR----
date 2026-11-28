const express = require('express');
const mongoose = require('mongoose');
const School = require('../models/School');
const User = require('../models/User');
const Treasure = require('../models/Treasure');
const Task = require('../models/Task');
const Activity = require('../models/Activity');
const Team = require('../models/Team');
const EventLog = require('../models/EventLog');
const SystemConfig = require('../models/SystemConfig');
const { auth, optionalAuth, isAdminUser, isSuperAdmin, requireSuperAdmin } = require('../middleware/auth');
const { sanitizeCampusConfig, DEFAULT_CENTER, DEFAULT_NAME } = require('../services/campusConfig');
const { normalizeRow, generatePassword, buildAdminUsername } = require('../services/schoolImport');
const { geocodeAddress } = require('../services/geocode');
const { invalidateSchoolCache } = require('../middleware/school');
const router = express.Router();

const PUBLIC_FIELDS =
  '_id name code address center zoom amapKey amapSecurityCode isActive createdAt';
const CODE_RE = /^[a-z0-9_-]{2,32}$/;

async function readMapFallback() {
  const config = await SystemConfig.findOne({ key: 'default' }).lean();
  return {
    amapKey: (config && config.amapKey) || '',
    amapSecurityCode: (config && config.amapSecurityCode) || ''
  };
}

function serialize(school, fallback = {}) {
  return {
    _id: school._id,
    name: school.name || DEFAULT_NAME,
    code: school.code,
    address: school.address || '',
    center: {
      lat: typeof school.center?.lat === 'number' ? school.center.lat : DEFAULT_CENTER.lat,
      lng: typeof school.center?.lng === 'number' ? school.center.lng : DEFAULT_CENTER.lng
    },
    zoom: typeof school.zoom === 'number' ? school.zoom : 16,
    // 平台统一 Key 优先，未配置时才回退到学校历史 Key
    amapKey: fallback.amapKey || school.amapKey || '',
    amapSecurityCode: fallback.amapSecurityCode || school.amapSecurityCode || '',
    hasPlatformKey: Boolean(fallback.amapKey),
    hasOwnAmapKey: Boolean(school.amapKey),
    isActive: school.isActive !== false,
    createdAt: school.createdAt
  };
}

// 校区列表：超级管理员可看全部；校区管理员只看自己；普通用户看启用校区
router.get('/', optionalAuth, async (req, res) => {
  try {
    const superAdmin = isSuperAdmin(req.user);
    const schoolAdmin = isAdminUser(req.user) && !superAdmin;

    let query = { isActive: true };
    if (schoolAdmin) {
      if (!req.user.schoolId) return res.json([]);
      query = { _id: req.user.schoolId };
    } else if (superAdmin && req.query.all === '1') {
      query = {};
    }

    const schools = await School.find(query).select(PUBLIC_FIELDS).sort({ createdAt: 1 }).lean();
    const fallback = await readMapFallback();
    const result = schools.map((school) => serialize(school, fallback));

    // 超级管理员在后台校区列表里直接带出各校区管理员账号
    if (superAdmin && req.query.withAdmins === '1' && result.length > 0) {
      const admins = await User.find({
        schoolId: { $in: result.map((item) => item._id) },
        role: 'admin'
      })
        .select('username nickname schoolId')
        .lean();
      const adminMap = new Map(admins.map((item) => [String(item.schoolId), item]));
      result.forEach((item) => {
        const admin = adminMap.get(String(item._id));
        if (admin) {
          item.admin = { username: admin.username, nickname: admin.nickname };
        }
      });
    }

    res.json(result);
  } catch (error) {
    res.status(500).json({ error: '获取校区列表失败' });
  }
});

router.get('/:id', optionalAuth, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: '校区不存在', code: 'NOT_FOUND' });
    }
    if (isAdminUser(req.user) && !isSuperAdmin(req.user)) {
      if (String(req.user.schoolId) !== String(req.params.id)) {
        return res.status(403).json({ error: '只能查看自己管理的校区', code: 'FORBIDDEN' });
      }
    } else if (!isAdminUser(req.user)) {
      const active = await School.findOne({ _id: req.params.id, isActive: true }).lean();
      if (!active) return res.status(404).json({ error: '校区不存在', code: 'NOT_FOUND' });
      return res.json(serialize(active, await readMapFallback()));
    }

    const school = await School.findById(req.params.id).lean();
    if (!school) return res.status(404).json({ error: '校区不存在', code: 'NOT_FOUND' });
    res.json(serialize(school, await readMapFallback()));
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
      name,
      ...(body.address !== undefined
        ? { address: String(body.address || '').trim().slice(0, 120) }
        : {})
    }
  };
}

router.post('/', auth, requireSuperAdmin, async (req, res) => {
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

// 批量导入学校：逐行校验，自动地理编码、建校区、建管理员
router.post('/import', auth, requireSuperAdmin, async (req, res) => {
  try {
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
    if (rows.length === 0) {
      return res.status(400).json({ error: '请提供要导入的学校数据', code: 'EMPTY_ROWS' });
    }
    if (rows.length > 200) {
      return res.status(400).json({ error: '单次最多导入 200 所学校', code: 'TOO_MANY_ROWS' });
    }

    const results = [];
    const seen = new Set();
    const valid = [];

    rows.forEach((raw, index) => {
      const normalized = normalizeRow(raw, index);
      if (!normalized.ok) {
        results.push({
          line: normalized.line,
          name: normalized.name || '',
          code: normalized.code || '',
          status: 'failed',
          error: normalized.error
        });
        return;
      }
      const row = normalized.value;
      if (seen.has(row.code)) {
        results.push({
          line: row.line,
          name: row.name,
          code: row.code,
          status: 'failed',
          error: '本次导入中编码重复'
        });
        return;
      }
      seen.add(row.code);
      valid.push(row);
    });

    const existing = await School.find({ code: { $in: valid.map((row) => row.code) } })
      .select('code')
      .lean();
    const existingCodes = new Set(existing.map((item) => item.code));

    for (const row of valid) {
      if (existingCodes.has(row.code)) {
        results.push({
          line: row.line,
          name: row.name,
          code: row.code,
          status: 'failed',
          error: '校区编码已存在'
        });
        continue;
      }

      let lat = row.lat;
      let lng = row.lng;
      let address = row.address;
      if (lat === null) {
        try {
          const geo = await geocodeAddress(address);
          lat = geo.lat;
          lng = geo.lng;
          address = geo.address || address;
        } catch (error) {
          results.push({
            line: row.line,
            name: row.name,
            code: row.code,
            status: 'failed',
            error: error.message || '地址解析失败'
          });
          continue;
        }
      }

      let school = null;
      try {
        school = await School.create({
          name: row.name,
          code: row.code,
          address,
          center: { lat, lng },
          zoom: row.zoom
        });

        let username = row.adminUsername;
        if (username) {
          if (await User.exists({ username })) {
            const conflict = new Error('管理员用户名已存在');
            conflict.code = 'USERNAME_EXISTS';
            throw conflict;
          }
        } else {
          username = await uniqueAdminUsername(buildAdminUsername(row.code));
        }
        const password = row.adminPassword || generatePassword();
        await User.create({
          username,
          passwordHash: password,
          nickname: (row.adminNickname || `${row.name}管理员`).slice(0, 32),
          role: 'admin',
          isAdmin: true,
          schoolId: school._id
        });

        results.push({
          line: row.line,
          name: row.name,
          code: row.code,
          status: 'created',
          schoolId: school._id,
          adminUsername: username,
          adminPassword: password,
          error: null
        });
      } catch (error) {
        if (school) await School.deleteOne({ _id: school._id }).catch(() => {});
        results.push({
          line: row.line,
          name: row.name,
          code: row.code,
          status: 'failed',
          error:
            error.code === 'USERNAME_EXISTS' || error.code === 11000
              ? '校区编码或管理员用户名已存在'
              : error.message || '创建失败'
        });
      }
    }

    invalidateSchoolCache();
    results.sort((a, b) => a.line - b.line);
    const created = results.filter((item) => item.status === 'created').length;
    res.json({
      total: rows.length,
      created,
      failed: rows.length - created,
      results
    });
  } catch (error) {
    res.status(500).json({ error: '批量导入失败' });
  }
});

async function uniqueAdminUsername(base) {
  let candidate = base;
  let index = 0;
  while (await User.exists({ username: candidate })) {
    index += 1;
    const suffix = `_${index}`;
    candidate = `${base.slice(0, 32 - suffix.length)}${suffix}`;
  }
  return candidate;
}

router.put('/:id', auth, requireSuperAdmin, async (req, res) => {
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

// 物理删除校区：需要确认，级联清理校区内容并把用户迁移到其他校区
router.delete('/:id', auth, requireSuperAdmin, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: '校区不存在', code: 'NOT_FOUND' });
    }
    const school = await School.findById(req.params.id);
    if (!school) return res.status(404).json({ error: '校区不存在', code: 'NOT_FOUND' });

    const total = await School.countDocuments({});
    if (total <= 1) {
      return res.status(400).json({ error: '至少需要保留一个校区', code: 'LAST_SCHOOL' });
    }

    const [treasureCount, taskCount, activityCount, userCount] = await Promise.all([
      Treasure.countDocuments({ schoolId: school._id }),
      Task.countDocuments({ schoolId: school._id }),
      Activity.countDocuments({ schoolId: school._id }),
      User.countDocuments({ schoolId: school._id })
    ]);

    if (req.query.force !== '1' && (treasureCount || taskCount || activityCount || userCount)) {
      return res.status(409).json({
        error: '该校区仍有数据，确认删除将同时清理内容并迁移用户',
        code: 'SCHOOL_NOT_EMPTY',
        counts: { treasures: treasureCount, tasks: taskCount, activities: activityCount, users: userCount }
      });
    }

    const fallback =
      (await School.findOne({ _id: { $ne: school._id }, isActive: true }).sort({ createdAt: 1 })) ||
      (await School.findOne({ _id: { $ne: school._id } }).sort({ createdAt: 1 }));

    const treasureIds = await Treasure.find({ schoolId: school._id }).distinct('_id');
    const taskIds = await Task.find({ schoolId: school._id }).distinct('_id');

    // 校区管理员先降级为普通用户，再统一迁移到保留校区
    await User.updateMany(
      { schoolId: school._id, role: 'admin' },
      { $set: { role: 'user', isAdmin: false } }
    );
    await User.updateMany(
      { schoolId: school._id },
      { $set: { schoolId: fallback ? fallback._id : null } }
    );
    if (treasureIds.length || taskIds.length) {
      await User.updateMany(
        {},
        {
          $pull: {
            unlockedTreasures: { $in: treasureIds },
            completedTasks: { $in: taskIds }
          }
        }
      );
    }

    await Promise.all([
      Treasure.deleteMany({ schoolId: school._id }),
      Task.deleteMany({ schoolId: school._id }),
      Activity.deleteMany({ schoolId: school._id }),
      Team.deleteMany({ schoolId: school._id }),
      EventLog.deleteMany({ schoolId: school._id })
    ]);

    await School.deleteOne({ _id: school._id });
    invalidateSchoolCache();

    res.json({
      message: '校区已删除',
      counts: { treasures: treasureCount, tasks: taskCount, activities: activityCount, users: userCount },
      fallbackSchoolId: fallback ? fallback._id : null
    });
  } catch (error) {
    res.status(500).json({ error: '删除校区失败' });
  }
});

// 查询校区的管理员账号（仅超级管理员）
router.get('/:id/admin', auth, requireSuperAdmin, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: '校区不存在', code: 'NOT_FOUND' });
    }
    const school = await School.findById(req.params.id).select('_id name').lean();
    if (!school) return res.status(404).json({ error: '校区不存在', code: 'NOT_FOUND' });

    const admin = await User.findOne({ schoolId: school._id, role: 'admin' })
      .select('_id username nickname')
      .lean();
    res.json({
      admin: admin
        ? { id: admin._id, username: admin.username, nickname: admin.nickname }
        : null
    });
  } catch (error) {
    res.status(500).json({ error: '获取校区管理员失败' });
  }
});

// 创建或更新校区的管理员账号（仅超级管理员；每个校区仅一个管理员）
router.put('/:id/admin', auth, requireSuperAdmin, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: '校区不存在', code: 'NOT_FOUND' });
    }
    const school = await School.findById(req.params.id);
    if (!school) return res.status(404).json({ error: '校区不存在', code: 'NOT_FOUND' });

    const body = req.body || {};
    const username = String(body.username || '').trim();
    const nickname = String(body.nickname || '').trim();
    const password = String(body.password || '');

    if (username.length < 3 || username.length > 32) {
      return res.status(400).json({ error: '管理员用户名长度需为 3-32 位', code: 'INVALID_USERNAME' });
    }
    if (!nickname || nickname.length > 32) {
      return res.status(400).json({ error: '请填写管理员昵称（最多 32 字）', code: 'INVALID_NICKNAME' });
    }
    if (password && password.length < 6) {
      return res.status(400).json({ error: '密码至少 6 位', code: 'INVALID_PASSWORD' });
    }

    let admin = await User.findOne({ schoolId: school._id, role: 'admin' });
    const created = !admin;

    if (created) {
      if (!password) {
        return res.status(400).json({ error: '新建管理员必须设置密码', code: 'PASSWORD_REQUIRED' });
      }
      const exists = await User.findOne({ username });
      if (exists) {
        return res.status(409).json({ error: '用户名已存在', code: 'USERNAME_EXISTS' });
      }
      admin = new User({
        username,
        passwordHash: password,
        nickname,
        schoolId: school._id,
        role: 'admin',
        isAdmin: true
      });
    } else {
      if (username !== admin.username) {
        const exists = await User.findOne({ username, _id: { $ne: admin._id } });
        if (exists) {
          return res.status(409).json({ error: '用户名已存在', code: 'USERNAME_EXISTS' });
        }
        admin.username = username;
      }
      admin.nickname = nickname;
      if (password) admin.passwordHash = password;
      admin.schoolId = school._id;
      admin.role = 'admin';
      admin.isAdmin = true;
    }

    await admin.save();
    invalidateSchoolCache();
    res.json({
      created,
      admin: {
        id: admin._id,
        username: admin.username,
        nickname: admin.nickname,
        schoolId: admin.schoolId
      }
    });
  } catch (error) {
    res.status(500).json({ error: '保存校区管理员失败' });
  }
});

module.exports = router;
