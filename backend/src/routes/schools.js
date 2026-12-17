const express = require('express');
const mongoose = require('mongoose');
const School = require('../models/School');
const SchoolApplication = require('../models/SchoolApplication');
const User = require('../models/User');
const Treasure = require('../models/Treasure');
const Task = require('../models/Task');
const Activity = require('../models/Activity');
const Team = require('../models/Team');
const EventLog = require('../models/EventLog');
const SystemConfig = require('../models/SystemConfig');
const University = require('../models/University');
const { auth, optionalAuth, isAdminUser, isSuperAdmin, requireSuperAdmin } = require('../middleware/auth');
const { sanitizeCampusConfig, DEFAULT_CENTER, DEFAULT_NAME } = require('../services/campusConfig');
const { normalizeRow, generatePassword, buildAdminUsername } = require('../services/schoolImport');
const { normalizeApplication } = require('../services/schoolApplication');
const { generateInviteCode } = require('../services/invite');
const { copySchoolContent } = require('../services/schoolContent');
const { geocodeAddress } = require('../services/geocode');
const { ensureSchoolForUniversity } = require('../services/university');
const { guessProvinceFromAddress } = require('../utils/province');
const { invalidateSchoolCache } = require('../middleware/school');
const { createRateLimiter } = require('../utils/rateLimit');
const { cached, DEFAULT_TTL } = require('../services/responseCache');
const router = express.Router();

const LIST_CACHE_TTL = DEFAULT_TTL;

const PUBLIC_FIELDS =
  '_id name code address province center zoom amapKey amapSecurityCode inviteCode isTemplate isActive source createdAt';
const CODE_RE = /^[a-z0-9_-]{2,32}$/;
const PROVINCE_MAX = 20;

// 省份只做去空格与长度截断，保证与高德返回的「江西省」这类写法可直接比对
function normalizeProvince(value) {
  return String(value === undefined || value === null ? '' : value).trim().slice(0, PROVINCE_MAX);
}

// 公开申请限流：每 IP 每小时最多 5 次
const applyLimiter = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 5, name: 'school-apply' });

// 生成未被占用的邀请码
async function uniqueInviteCode() {
  for (let i = 0; i < 20; i += 1) {
    const code = generateInviteCode();
    if (!(await School.exists({ inviteCode: code }))) return code;
  }
  return `${generateInviteCode(6)}${String(Date.now()).slice(-2)}`;
}

// 按模板校区解析（id 或 code）
async function findTemplate({ templateId, templateCode }) {
  let template = null;
  if (templateId && mongoose.isValidObjectId(templateId)) {
    template = await School.findOne({ _id: templateId, isTemplate: true, isActive: true });
  }
  if (!template && templateCode) {
    template = await School.findOne({
      code: String(templateCode).trim().toLowerCase(),
      isTemplate: true,
      isActive: true
    });
  }
  return template;
}

async function readMapFallback() {
  const config = await SystemConfig.findOne({ key: 'default' }).lean();
  return {
    amapKey: (config && config.amapKey) || '',
    amapSecurityCode: (config && config.amapSecurityCode) || ''
  };
}

function serialize(school, fallback = {}, options = {}) {
  return {
    _id: school._id,
    name: school.name || DEFAULT_NAME,
    code: school.code,
    address: school.address || '',
    province: school.province || '',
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
    createdAt: school.createdAt,
    source: school.source === 'user' || school.source === 'catalog' ? school.source : 'admin',
    // 邀请码与模板标记只对管理员可见，避免公开接口泄露
    ...(options.includeInvite ? { inviteCode: school.inviteCode || '' } : {}),
    ...(options.includeTemplate ? { isTemplate: Boolean(school.isTemplate) } : {})
  };
}

function serializeApplication(item) {
  return {
    _id: item._id,
    applicationNo: String(item._id).slice(-8).toUpperCase(),
    name: item.name,
    code: item.code,
    address: item.address || '',
    contactName: item.contactName,
    contactPhone: item.contactPhone,
    contactEmail: item.contactEmail || '',
    expectedUsers: item.expectedUsers || 0,
    status: item.status,
    reviewNote: item.reviewNote || '',
    reviewedAt: item.reviewedAt,
    createdSchoolId: item.createdSchoolId,
    createdAt: item.createdAt
  };
}

// 校区列表：超级管理员可看全部；校区管理员只看自己；普通用户看启用校区
router.get('/', optionalAuth, async (req, res) => {
  try {
    const superAdmin = isSuperAdmin(req.user);
    const schoolAdmin = isAdminUser(req.user) && !superAdmin;
    const adminView = isAdminUser(req.user);

    // 普通用户与游客看到的是同一份公开列表，直接走短缓存；管理员保持实时
    if (!adminView) {
      const publicList = await cached('schools:public', LIST_CACHE_TTL, async () => {
        const rows = await School.find({ isActive: true })
          .select(PUBLIC_FIELDS)
          .sort({ createdAt: 1 })
          .lean();
        const fallback = await readMapFallback();
        return rows.map((school) =>
          serialize(school, fallback, { includeInvite: false, includeTemplate: false })
        );
      });
      return res.json(publicList);
    }

    let query = { isActive: true };
    if (schoolAdmin) {
      if (!req.user.schoolId) return res.json([]);
      query = { _id: req.user.schoolId };
    } else if (superAdmin && req.query.all === '1') {
      query = {};
    }

    const schools = await School.find(query).select(PUBLIC_FIELDS).sort({ createdAt: 1 }).lean();
    const fallback = await readMapFallback();
    const result = schools.map((school) =>
      serialize(school, fallback, { includeInvite: adminView, includeTemplate: adminView })
    );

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

// 公开申请开通学校：限流 5 次/小时/IP，编码已占用直接 409
router.post('/apply', async (req, res) => {
  try {
    const key = req.ip || (req.connection && req.connection.remoteAddress) || 'unknown';
    if (!(await applyLimiter(key))) {
      return res.status(429).json({ error: '申请过于频繁，请稍后再试', code: 'RATE_LIMITED' });
    }

    const result = normalizeApplication(req.body);
    if (!result.ok) return res.status(400).json({ error: result.message, code: result.code });

    const [schoolExists, pending] = await Promise.all([
      School.exists({ code: result.value.code }),
      SchoolApplication.exists({ code: result.value.code, status: 'pending' })
    ]);
    if (schoolExists) {
      return res.status(409).json({ error: '该学校编码已被使用', code: 'SCHOOL_CODE_EXISTS' });
    }
    if (pending) {
      return res.status(409).json({ error: '该学校已有待审核的申请', code: 'APPLICATION_PENDING' });
    }

    const application = await SchoolApplication.create(result.value);
    res.json(serializeApplication(application));
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ error: '该学校编码已被使用', code: 'SCHOOL_CODE_EXISTS' });
    }
    res.status(500).json({ error: '提交申请失败' });
  }
});

// 申请列表：仅超级管理员，可按 status 过滤
router.get('/applications', auth, requireSuperAdmin, async (req, res) => {
  try {
    const query = {};
    const status = String(req.query.status || '').trim();
    if (['pending', 'approved', 'rejected'].includes(status)) query.status = status;

    const items = await SchoolApplication.find(query)
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();
    res.json(items.map(serializeApplication));
  } catch (error) {
    res.status(500).json({ error: '获取申请列表失败' });
  }
});

// 审核通过：建校区 + 管理员，初始密码只在本次返回
router.post('/applications/:id/approve', auth, requireSuperAdmin, async (req, res) => {
  let school = null;
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: '申请不存在', code: 'NOT_FOUND' });
    }
    const application = await SchoolApplication.findById(req.params.id);
    if (!application) return res.status(404).json({ error: '申请不存在', code: 'NOT_FOUND' });
    if (application.status !== 'pending') {
      return res.status(409).json({ error: '该申请已处理', code: 'ALREADY_REVIEWED' });
    }
    if (await School.exists({ code: application.code })) {
      return res.status(409).json({ error: '该学校编码已被使用', code: 'SCHOOL_CODE_EXISTS' });
    }

    // 通过地址自动定位，失败时退回默认中心
    let center = { ...DEFAULT_CENTER };
    let address = application.address;
    let province = '';
    if (address) {
      try {
        const geo = await geocodeAddress(address);
        center = { lat: geo.lat, lng: geo.lng };
        address = geo.address || address;
        province = geo.province || '';
      } catch (error) {
        // 地理编码失败不阻塞审核
      }
    }

    school = await School.create({
      name: application.name,
      code: application.code,
      address,
      province: province || guessProvinceFromAddress(address),
      center,
      zoom: 16,
      inviteCode: await uniqueInviteCode()
    });

    const username = await uniqueAdminUsername(buildAdminUsername(application.code));
    const password = generatePassword();
    await User.create({
      username,
      passwordHash: password,
      nickname: `${application.name}管理员`.slice(0, 32),
      role: 'admin',
      isAdmin: true,
      schoolId: school._id
    });

    application.status = 'approved';
    application.reviewerId = req.user._id;
    application.reviewedAt = new Date();
    application.createdSchoolId = school._id;
    await application.save();
    invalidateSchoolCache();

    res.json({
      application: serializeApplication(application),
      school: serialize(school, await readMapFallback(), {
        includeInvite: true,
        includeTemplate: true
      }),
      admin: { username, password }
    });
  } catch (error) {
    if (school) await School.deleteOne({ _id: school._id }).catch(() => {});
    console.error('[schools] 审核通过失败:', error);
    res.status(500).json({ error: '审核通过失败' });
  }
});

// 审核驳回：记录审核备注
router.post('/applications/:id/reject', auth, requireSuperAdmin, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: '申请不存在', code: 'NOT_FOUND' });
    }
    const application = await SchoolApplication.findById(req.params.id);
    if (!application) return res.status(404).json({ error: '申请不存在', code: 'NOT_FOUND' });
    if (application.status !== 'pending') {
      return res.status(409).json({ error: '该申请已处理', code: 'ALREADY_REVIEWED' });
    }

    application.status = 'rejected';
    application.reviewerId = req.user._id;
    application.reviewedAt = new Date();
    application.reviewNote = String(req.body?.reviewNote || '').slice(0, 200);
    await application.save();
    res.json(serializeApplication(application));
  } catch (error) {
    res.status(500).json({ error: '驳回申请失败' });
  }
});

// 从高校名录一键创建正式校区：幂等，已建过则直接返回原校区
router.post('/from-university/:id', auth, requireSuperAdmin, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: '学校不存在', code: 'NOT_FOUND' });
    }
    const university = await University.findOne({ _id: req.params.id, isActive: true }).lean();
    if (!university) return res.status(404).json({ error: '学校不存在', code: 'NOT_FOUND' });

    const { school, created } = await ensureSchoolForUniversity(university);
    invalidateSchoolCache();
    res.json({
      created,
      school: serialize(school, await readMapFallback(), {
        includeInvite: true,
        includeTemplate: true
      })
    });
  } catch (error) {
    console.error('[schools] 按名录建校失败:', error);
    res.status(500).json({ error: '创建校区失败' });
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
    res.json(
      serialize(school, await readMapFallback(), { includeInvite: true, includeTemplate: true })
    );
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

    const wantsTemplate = body.templateId || body.templateCode;
    const template = wantsTemplate
      ? await findTemplate({ templateId: body.templateId, templateCode: body.templateCode })
      : null;
    if (wantsTemplate && !template) {
      return res.status(400).json({ error: '模板校区不存在或未标记为模板', code: 'TEMPLATE_NOT_FOUND' });
    }

    const school = await School.create({
      ...result.value,
      code,
      // 省份未填时按地址本地推断，不依赖地理编码服务
      province: normalizeProvince(body.province) || guessProvinceFromAddress(result.value.address),
      inviteCode: await uniqueInviteCode(),
      ...(body.isTemplate !== undefined ? { isTemplate: Boolean(body.isTemplate) } : {})
    });

    let copied = null;
    if (template) {
      copied = await copySchoolContent(template._id, school._id);
    }

    invalidateSchoolCache();
    res.json({
      ...serialize(school, {}, { includeInvite: true, includeTemplate: true }),
      copied
    });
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
      // CSV 手填省份优先，未填时才用地理编码识别结果，避免覆盖人工校正
      let province = row.province || '';
      if (lat === null) {
        try {
          const geo = await geocodeAddress(address);
          lat = geo.lat;
          lng = geo.lng;
          address = geo.address || address;
          if (!province) province = geo.province || '';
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
          // CSV 未填省份时先按地址本地推断，避免批量导入后省榜为空
          province: province || guessProvinceFromAddress(address),
          center: { lat, lng },
          zoom: row.zoom,
          inviteCode: await uniqueInviteCode()
        });

        // 可选：按模板校区初始化内容
        let copied = null;
        if (row.templateCode) {
          const template = await findTemplate({ templateCode: row.templateCode });
          if (template) copied = await copySchoolContent(template._id, school._id);
        }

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
          templateCode: row.templateCode || '',
          copied,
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

// 批量补齐省份：按地址本地推断，不调地理编码、不动坐标与地址，可重复执行
router.post('/fill-provinces', auth, requireSuperAdmin, async (req, res) => {
  try {
    const schools = await School.find({
      $or: [{ province: '' }, { province: null }, { province: { $exists: false } }]
    })
      .select('_id name address')
      .lean();

    const targets = schools.filter((item) => String(item.address || '').trim());
    const results = [];
    const updates = [];

    targets.forEach((item) => {
      const province = guessProvinceFromAddress(item.address);
      if (province) {
        updates.push({
          updateOne: { filter: { _id: item._id }, update: { $set: { province } } }
        });
      }
      results.push({
        _id: item._id,
        name: item.name,
        address: item.address,
        province: province || '',
        status: province ? 'filled' : 'failed',
        error: province ? null : '地址中未识别到省份，请手动设置'
      });
    });

    if (updates.length > 0) {
      await School.bulkWrite(updates);
      invalidateSchoolCache();
    }

    res.json({
      total: targets.length,
      filled: updates.length,
      failed: targets.length - updates.length,
      results
    });
  } catch (error) {
    res.status(500).json({ error: '补齐省份失败' });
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

// 更新校区：超管可改全部字段；校区管理员仅可改自己校区的名称/地址/中心/缩放
router.put('/:id', auth, async (req, res) => {
  try {
    if (!isAdminUser(req.user)) {
      return res.status(403).json({ error: '需要管理员权限', code: 'FORBIDDEN' });
    }
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: '校区不存在', code: 'NOT_FOUND' });
    }
    const superAdmin = isSuperAdmin(req.user);
    if (!superAdmin && String(req.user.schoolId || '') !== String(req.params.id)) {
      return res.status(403).json({ error: '只能维护自己管理的校区', code: 'FORBIDDEN' });
    }

    const school = await School.findById(req.params.id);
    if (!school) return res.status(404).json({ error: '校区不存在', code: 'NOT_FOUND' });

    const body = req.body || {};
    // 校区管理员只取白名单字段，其余字段一律忽略
    const result = buildPayload({
      name: body.name ?? school.name,
      address: body.address !== undefined ? body.address : school.address,
      center: body.center ?? school.center,
      zoom: body.zoom ?? school.zoom
    });
    if (!result.ok) return res.status(400).json({ error: result.message, code: result.code });

    school.name = result.value.name;
    school.address = result.value.address !== undefined ? result.value.address : school.address;
    school.center = result.value.center;
    school.zoom = result.value.zoom;
    // 仍然是空省份时按地址兜底推断，便于省榜与分组直接可用
    if (!school.province) {
      school.province = guessProvinceFromAddress(school.address);
    }

    if (superAdmin) {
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
      if (body.isActive !== undefined) school.isActive = Boolean(body.isActive);
      if (body.isTemplate !== undefined) school.isTemplate = Boolean(body.isTemplate);
      // 省份影响省级榜单口径，只允许超管修改，校区管理员传入也会被忽略
      if (body.province !== undefined) school.province = normalizeProvince(body.province);
      if (body.amapKey !== undefined) school.amapKey = String(body.amapKey || '').trim();
      if (body.amapSecurityCode !== undefined) {
        school.amapSecurityCode = String(body.amapSecurityCode || '').trim();
      }
    }

    await school.save();
    invalidateSchoolCache();
    res.json(
      serialize(school, await readMapFallback(), {
        includeInvite: true,
        includeTemplate: true
      })
    );
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ error: '校区编码已存在', code: 'SCHOOL_CODE_EXISTS' });
    }
    res.status(500).json({ error: '更新校区失败' });
  }
});

// 重置邀请码：超管任意校区，校区管理员仅自己校区
router.post('/:id/invite-code/reset', auth, async (req, res) => {
  try {
    if (!isAdminUser(req.user)) {
      return res.status(403).json({ error: '需要管理员权限', code: 'FORBIDDEN' });
    }
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: '校区不存在', code: 'NOT_FOUND' });
    }
    const superAdmin = isSuperAdmin(req.user);
    if (!superAdmin && String(req.user.schoolId || '') !== String(req.params.id)) {
      return res.status(403).json({ error: '只能维护自己管理的校区', code: 'FORBIDDEN' });
    }

    const school = await School.findById(req.params.id);
    if (!school) return res.status(404).json({ error: '校区不存在', code: 'NOT_FOUND' });

    school.inviteCode = await uniqueInviteCode();
    await school.save();
    invalidateSchoolCache();
    res.json({ inviteCode: school.inviteCode });
  } catch (error) {
    res.status(500).json({ error: '重置邀请码失败' });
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
