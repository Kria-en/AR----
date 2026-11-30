// 后台账号管理：范围过滤、权限判定与字段校验（纯函数，便于单测）
const mongoose = require('mongoose');
const { isSuperAdmin } = require('../middleware/auth');

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parsePage(value, fallback = 1) {
  const page = Number.parseInt(value, 10);
  return Number.isFinite(page) && page > 0 ? page : fallback;
}

function parsePageSize(value, fallback = 20, max = 100) {
  const size = Number.parseInt(value, 10);
  if (!Number.isFinite(size) || size <= 0) return fallback;
  return Math.min(size, max);
}

// 校区管理员固定本校区普通用户；超级管理员可按校区/角色筛选，但始终排除超级管理员
function buildUserScope(actor, query = {}) {
  const filter = { role: { $ne: 'superadmin' } };

  if (!isSuperAdmin(actor)) {
    filter.schoolId = actor.schoolId || null;
    filter.role = 'user';
  } else {
    const schoolId = String(query.schoolId || '').trim();
    if (schoolId && schoolId !== 'all') {
      if (!mongoose.isValidObjectId(schoolId)) return { error: 'INVALID_SCHOOL' };
      filter.schoolId = schoolId;
    }
    const role = String(query.role || '').trim();
    if (role === 'user' || role === 'admin') filter.role = role;
  }

  const keyword = String(query.keyword || '').trim();
  if (keyword) {
    const regex = new RegExp(escapeRegex(keyword), 'i');
    filter.$or = [{ username: regex }, { nickname: regex }, { studentId: regex }];
  }

  return { filter };
}

function canManageUser(actor, target) {
  if (!target) return { ok: false, code: 'NOT_FOUND' };
  if (String(target._id) === String(actor._id)) return { ok: false, code: 'SELF_FORBIDDEN' };
  if (target.role === 'superadmin') return { ok: false, code: 'SUPERADMIN_FORBIDDEN' };

  if (!isSuperAdmin(actor)) {
    if (target.role !== 'user') return { ok: false, code: 'ROLE_FORBIDDEN' };
    if (!actor.schoolId || String(target.schoolId) !== String(actor.schoolId)) {
      return { ok: false, code: 'SCHOOL_FORBIDDEN' };
    }
  }

  return { ok: true };
}

// 只允许改基础资料与密码；角色、校区不在此接口变更，避免越权提权
function profilePatch(body = {}) {
  const patch = {};

  if (body.nickname !== undefined) {
    const nickname = String(body.nickname).trim();
    if (!nickname || nickname.length > 32) return { error: 'INVALID_NICKNAME' };
    patch.nickname = nickname;
  }

  if (body.studentId !== undefined) {
    const studentId = String(body.studentId).trim();
    if (studentId.length > 32) return { error: 'INVALID_STUDENT_ID' };
    patch.studentId = studentId;
  }

  if (body.username !== undefined) {
    const username = String(body.username).trim();
    if (username.length < 3 || username.length > 32) return { error: 'INVALID_USERNAME' };
    patch.username = username;
  }

  if (body.password !== undefined && body.password !== '') {
    const password = String(body.password);
    if (password.length < 6) return { error: 'WEAK_PASSWORD' };
    patch.password = password;
  }

  if (Object.keys(patch).length === 0) return { error: 'EMPTY_UPDATE' };
  return { patch };
}

function passwordError(password) {
  if (String(password || '').length < 6) return 'WEAK_PASSWORD';
  return '';
}

module.exports = {
  escapeRegex,
  parsePage,
  parsePageSize,
  buildUserScope,
  canManageUser,
  profilePatch,
  passwordError
};
