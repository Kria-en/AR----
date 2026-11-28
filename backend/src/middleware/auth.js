// 统一鉴权中间件。原先 auth 在多个路由里各写一份，这里收敛为唯一实现。
const jwt = require('jsonwebtoken');
const User = require('../models/User');

// token 版本一致才允许继续；旧 token 没有 v 字段时按 0 兼容
function isTokenVersionValid(decoded, user) {
  if (!user) return false;
  return (Number(decoded && decoded.v) || 0) === (Number(user.tokenVersion) || 0);
}

async function auth(req, res, next) {
  try {
    // 全局 optionalAuth 已解析过登录态，直接复用，避免重复查库
    if (req.user) return next();

    const token = req.headers.authorization?.replace('Bearer ', '');
    if (!token) return res.status(401).json({ error: '未登录', code: 'UNAUTHORIZED' });

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.userId);
    if (!user) return res.status(401).json({ error: '用户不存在', code: 'UNAUTHORIZED' });
    if (!isTokenVersionValid(decoded, user)) {
      return res.status(401).json({ error: '登录已失效，请重新登录', code: 'TOKEN_REVOKED' });
    }

    req.user = user;
    next();
  } catch (error) {
    res.status(401).json({ error: '认证失败', code: 'UNAUTHORIZED' });
  }
}

// 可选登录：用于公开接口按身份返回不同字段（例如隐藏答案）
async function optionalAuth(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) return next();
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.userId);
    req.user = isTokenVersionValid(decoded, user) ? user : null;
  } catch (error) {
    req.user = null;
  }
  next();
}

// 超级管理员：可跨校区管理；兼容历史上 isAdmin / admin 用户名的旧数据
function isSuperAdmin(user) {
  if (!user) return false;
  if (user.role === 'superadmin') return true;
  if (user.role === 'admin') return false;
  return user.isAdmin === true || user.username === 'admin';
}

// 兼容两种管理员判定：显式字段，或历史上用用户名约定的 admin
function isAdminUser(user) {
  if (!user) return false;
  if (user.role === 'admin' || user.role === 'superadmin') return true;
  return user.isAdmin === true || user.username === 'admin';
}

// 校区管理员：有管理权限但只能操作自己绑定的校区
function isSchoolAdmin(user) {
  return isAdminUser(user) && !isSuperAdmin(user);
}

function requireAdmin(req, res, next) {
  if (!isAdminUser(req.user)) {
    return res.status(403).json({ error: '需要管理员权限', code: 'FORBIDDEN' });
  }
  next();
}

function requireSuperAdmin(req, res, next) {
  if (!isSuperAdmin(req.user)) {
    return res.status(403).json({ error: '需要超级管理员权限', code: 'FORBIDDEN' });
  }
  next();
}

module.exports = {
  auth,
  optionalAuth,
  isAdminUser,
  isSuperAdmin,
  isSchoolAdmin,
  requireAdmin,
  requireSuperAdmin
};
