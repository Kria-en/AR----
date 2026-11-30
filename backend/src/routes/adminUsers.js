const express = require('express');
const mongoose = require('mongoose');
const User = require('../models/User');
const { auth, requireAdmin } = require('../middleware/auth');
const { deleteUserAccount } = require('../services/accountCleanup');
const {
  buildUserScope,
  parsePage,
  parsePageSize,
  canManageUser,
  profilePatch,
  passwordError
} = require('../services/adminUsers');

const router = express.Router();
router.use(auth, requireAdmin);

const ERROR_META = {
  NOT_FOUND: { status: 404, message: '账号不存在' },
  SELF_FORBIDDEN: { status: 400, message: '不能操作当前登录的账号' },
  SUPERADMIN_FORBIDDEN: { status: 403, message: '超级管理员账号不在此处管理' },
  ROLE_FORBIDDEN: { status: 403, message: '校区管理员只能管理普通用户' },
  SCHOOL_FORBIDDEN: { status: 403, message: '不能管理其他校区的账号' },
  INVALID_SCHOOL: { status: 400, message: '校区参数无效' },
  INVALID_NICKNAME: { status: 400, message: '昵称需为 1–32 个字符' },
  INVALID_STUDENT_ID: { status: 400, message: '学号不能超过 32 个字符' },
  INVALID_USERNAME: { status: 400, message: '用户名需为 3–32 个字符' },
  WEAK_PASSWORD: { status: 400, message: '密码至少 6 位' },
  EMPTY_UPDATE: { status: 400, message: '没有需要更新的内容' },
  INVALID_IDS: { status: 400, message: '请选择要删除的账号' },
  TOO_MANY_IDS: { status: 400, message: '单次最多删除 50 个账号' }
};

function fail(res, code) {
  const meta = ERROR_META[code] || { status: 400, message: '操作失败' };
  return res.status(meta.status).json({ error: meta.message, code });
}

function serializeUser(user) {
  const school =
    user.schoolId && user.schoolId.name
      ? { _id: user.schoolId._id, name: user.schoolId.name, code: user.schoolId.code }
      : null;
  return {
    _id: user._id,
    username: user.username,
    nickname: user.nickname,
    studentId: user.studentId || '',
    role: user.role,
    points: user.points || 0,
    createdAt: user.createdAt,
    school
  };
}

async function loadManageable(req, res, userId) {
  if (!mongoose.isValidObjectId(userId)) {
    fail(res, 'NOT_FOUND');
    return null;
  }
  const target = await User.findById(userId);
  const permission = canManageUser(req.user, target);
  if (!permission.ok) {
    fail(res, permission.code);
    return null;
  }
  return target;
}

// 账号列表：超级管理员可按校区/角色筛选，校区管理员固定本校区普通用户
router.get('/', async (req, res) => {
  try {
    const { filter, error } = buildUserScope(req.user, req.query);
    if (error) return fail(res, error);

    const page = parsePage(req.query.page);
    const pageSize = parsePageSize(req.query.pageSize);
    const [total, users] = await Promise.all([
      User.countDocuments(filter),
      User.find(filter)
        .select('username nickname studentId role points schoolId createdAt')
        .populate('schoolId', 'name code')
        .sort({ createdAt: -1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
    ]);

    res.json({
      items: users.map(serializeUser),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize))
    });
  } catch (error) {
    console.error('admin users list error:', error);
    res.status(500).json({ error: '加载账号列表失败' });
  }
});

// 编辑基础资料（昵称/学号/用户名），不在此处变更角色与校区
router.put('/:id', async (req, res) => {
  try {
    const target = await loadManageable(req, res, req.params.id);
    if (!target) return;

    const { patch, error } = profilePatch(req.body || {});
    if (error) return fail(res, error);

    if (patch.username) {
      const exists = await User.findOne({ username: patch.username, _id: { $ne: target._id } }).select('_id');
      if (exists) {
        return res.status(409).json({ error: '用户名已被占用', code: 'USERNAME_TAKEN' });
      }
    }

    if (patch.password) {
      target.passwordHash = patch.password;
      target.tokenVersion = (target.tokenVersion || 0) + 1;
      delete patch.password;
    }
    Object.assign(target, patch);
    await target.save();

    const updated = await User.findById(target._id)
      .select('username nickname studentId role points schoolId createdAt')
      .populate('schoolId', 'name code');
    res.json(serializeUser(updated));
  } catch (error) {
    if (error && error.code === 11000) {
      return res.status(409).json({ error: '用户名已被占用', code: 'USERNAME_TAKEN' });
    }
    console.error('admin users update error:', error);
    res.status(500).json({ error: '更新账号失败' });
  }
});

// 重置密码：重置后该账号已签发的登录态立即失效
router.post('/:id/reset-password', async (req, res) => {
  try {
    const target = await loadManageable(req, res, req.params.id);
    if (!target) return;

    const code = passwordError(req.body && req.body.password);
    if (code) return fail(res, code);

    target.passwordHash = String(req.body.password);
    target.tokenVersion = (target.tokenVersion || 0) + 1;
    await target.save();

    res.json({ ok: true, message: '密码已重置，该账号需要重新登录' });
  } catch (error) {
    console.error('admin users reset password error:', error);
    res.status(500).json({ error: '重置密码失败' });
  }
});

// 批量删除：仅删除当前管理员有权限操作的账号，跳过超管、自己与越权账号
router.post('/bulk-delete', async (req, res) => {
  try {
    const rawIds = Array.isArray(req.body && req.body.ids) ? req.body.ids : [];
    const ids = [...new Set(rawIds.map((id) => String(id)))];
    if (ids.length === 0) return fail(res, 'INVALID_IDS');
    if (ids.length > 50) return fail(res, 'TOO_MANY_IDS');
    if (ids.some((id) => !mongoose.isValidObjectId(id))) return fail(res, 'INVALID_IDS');

    const users = await User.find({ _id: { $in: ids } });
    const manageable = users.filter((user) => canManageUser(req.user, user).ok);
    await Promise.all(manageable.map((user) => deleteUserAccount(user._id)));

    res.json({
      ok: true,
      deleted: manageable.length,
      skipped: ids.length - manageable.length,
      deletedIds: manageable.map((user) => String(user._id))
    });
  } catch (error) {
    console.error('admin users bulk delete error:', error);
    res.status(500).json({ error: '批量删除失败' });
  }
});

// 删除单个账号，并级联清理好友、私聊、队伍等关联数据
router.delete('/:id', async (req, res) => {
  try {
    const target = await loadManageable(req, res, req.params.id);
    if (!target) return;

    await deleteUserAccount(target._id);
    res.json({ ok: true, deletedId: String(target._id) });
  } catch (error) {
    console.error('admin users delete error:', error);
    res.status(500).json({ error: '删除账号失败' });
  }
});

module.exports = router;
