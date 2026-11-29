// 校区上下文：把请求解析到具体校区，供业务路由按 schoolId 隔离数据。
const mongoose = require('mongoose');
const School = require('../models/School');
const { isAdminUser, isSuperAdmin } = require('./auth');

const DEFAULT_TTL = 60 * 1000;
let defaultCache = { value: null, at: 0 };

function invalidateSchoolCache() {
  defaultCache = { value: null, at: 0 };
}

// 默认校区：最早创建的启用校区；60 秒缓存，写操作时主动失效
async function getDefaultSchool() {
  if (defaultCache.value && Date.now() - defaultCache.at < DEFAULT_TTL) {
    return defaultCache.value;
  }
  const school = await School.findOne({ isActive: true }).sort({ createdAt: 1 }).lean();
  defaultCache = { value: school || null, at: Date.now() };
  return defaultCache.value;
}

async function findActiveSchool(id) {
  if (!id || !mongoose.isValidObjectId(String(id))) return null;
  return School.findOne({ _id: id, isActive: true }).lean();
}

async function resolveSchool(req, res, next) {
  try {
    const superAdmin = isSuperAdmin(req.user);

    // 校区管理员只能操作自己绑定的校区，忽略请求头里的其他校区
    if (isAdminUser(req.user) && !superAdmin) {
      const own = await findActiveSchool(req.user.schoolId);
      if (!own) {
        return res.status(403).json({
          error: '所属校区不存在或已停用，请联系超级管理员',
          code: 'SCHOOL_INACTIVE'
        });
      }
      req.schoolId = own._id;
      req.school = own;
      req.isSuperAdmin = false;
      req.isVisitor = false;
      return next();
    }

    const headerId = req.headers['x-school-id'];
    let school = await findActiveSchool(Array.isArray(headerId) ? headerId[0] : headerId);

    if (!school && req.user && req.user.schoolId) {
      school = await findActiveSchool(req.user.schoolId);
    }
    if (!school) school = await getDefaultSchool();

    req.schoolId = school ? school._id : null;
    req.school = school || null;
    req.isSuperAdmin = superAdmin;
    // 访客模式：浏览其他校区时只发徽章，不发积分
    req.isVisitor = Boolean(
      req.user &&
        req.user.schoolId &&
        school &&
        String(school._id) !== String(req.user.schoolId)
    );
    next();
  } catch (err) {
    next(err);
  }
}

function requireSchool(req, res, next) {
  if (!req.schoolId) {
    return res.status(400).json({ error: '尚未配置校区，请先创建校区', code: 'SCHOOL_REQUIRED' });
  }
  next();
}

// 路由内构造校区过滤条件；未解析到校区时不过滤，兼容迁移前的存量数据
function schoolScope(req, extra = {}) {
  return req.schoolId ? { schoolId: req.schoolId, ...extra } : { ...extra };
}

module.exports = {
  resolveSchool,
  requireSchool,
  getDefaultSchool,
  invalidateSchoolCache,
  schoolScope
};
