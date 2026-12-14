const express = require('express');
const User = require('../models/User');
const School = require('../models/School');
const { auth, isAdminUser } = require('../middleware/auth');
const { schoolScope } = require('../middleware/school');
const router = express.Router();

// 管理员不参与排行榜：排除管理员标记与管理员角色
const EXCLUDE_ADMINS = {
  isAdmin: { $ne: true },
  role: { $nin: ['admin', 'superadmin'] }
};

const SCOPES = ['school', 'province', 'national'];
const PUBLIC_USER_FIELDS = 'nickname points achievements unlockedTreasures schoolId';

function readScope(req) {
  const scope = String((req.query && req.query.scope) || '').trim().toLowerCase();
  return SCOPES.includes(scope) ? scope : 'school';
}

/**
 * 统一范围解析：列表与个人排名共用同一口径，避免名次与列表不一致。
 * school  → 沿用当前浏览校区（旧行为）
 * province→ 指定省份，未传则用当前浏览校区省份；无省份返回 400
 * national→ 不过滤学校
 */
async function resolveScope(req, scope) {
  if (scope === 'national') {
    return { filter: {}, province: '' };
  }

  if (scope === 'province') {
    let province = String((req.query && req.query.province) || '').trim().slice(0, 20);
    if (!province && req.school && req.school.province) {
      province = String(req.school.province).trim().slice(0, 20);
    }
    if (!province) {
      return { error: '请选择省份，或先为校区设置省份', code: 'PROVINCE_REQUIRED' };
    }
    const schools = await School.find({ province }).select('_id').lean();
    return {
      filter: { schoolId: { $in: schools.map((item) => item._id) } },
      province
    };
  }

  return {
    filter: schoolScope(req),
    province: (req.school && req.school.province) || ''
  };
}

// 附加归属学校名称：省榜/全国榜需要展示用户所在学校，且不泄露学号等隐私字段
async function attachSchools(rows) {
  const ids = [...new Set(rows.map((row) => (row.schoolId ? String(row.schoolId) : '')).filter(Boolean))];
  if (ids.length === 0) return rows;
  const schools = await School.find({ _id: { $in: ids } })
    .select('name province')
    .lean();
  const map = new Map(schools.map((item) => [String(item._id), item]));
  return rows.map((row) => {
    const school = row.schoolId ? map.get(String(row.schoolId)) : null;
    const { __v, ...rest } = row;
    return {
      ...rest,
      school: school ? { _id: school._id, name: school.name, province: school.province || '' } : null
    };
  });
}

router.get('/', async (req, res) => {
  try {
    const scope = readScope(req);
    const resolved = await resolveScope(req, scope);
    if (resolved.error) {
      return res.status(400).json({ error: resolved.error, code: resolved.code });
    }

    const rows = await User.find({ ...resolved.filter, ...EXCLUDE_ADMINS })
      .sort({ points: -1 })
      .limit(50)
      .select(PUBLIC_USER_FIELDS)
      .lean();

    res.json(await attachSchools(rows));
  } catch (error) {
    res.status(500).json({ error: '获取排行榜失败' });
  }
});

router.get('/rank', auth, async (req, res) => {
  try {
    const scope = readScope(req);
    if (isAdminUser(req.user)) {
      return res.json({ rank: null, points: req.user.points, isAdmin: true, scope });
    }

    const resolved = await resolveScope(req, scope);
    if (resolved.error) {
      return res.status(400).json({ error: resolved.error, code: resolved.code });
    }

    // 省榜：用户归属学校不在该省时不给虚假名次
    if (scope === 'province') {
      const own = req.user.schoolId
        ? await School.findById(req.user.schoolId).select('province').lean()
        : null;
      const ownProvince = String((own && own.province) || '').trim();
      if (ownProvince !== resolved.province) {
        return res.json({
          rank: null,
          outOfScope: true,
          scope,
          province: resolved.province,
          points: req.user.points
        });
      }
    }

    const rank =
      (await User.countDocuments({
        ...resolved.filter,
        ...EXCLUDE_ADMINS,
        points: { $gt: req.user.points }
      })) + 1;
    res.json({ rank, points: req.user.points, scope, province: resolved.province });
  } catch (error) {
    res.status(500).json({ error: '获取排名失败' });
  }
});

module.exports = router;
// 供周报等模块复用同一套排名口径，避免名次算法分叉
module.exports.EXCLUDE_ADMINS = EXCLUDE_ADMINS;
