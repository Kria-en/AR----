const express = require('express');
const mongoose = require('mongoose');
const User = require('../models/User');
const { auth, requireSuperAdmin } = require('../middleware/auth');
const router = express.Router();

function serialize(user) {
  return {
    _id: user._id,
    username: user.username,
    nickname: user.nickname,
    createdAt: user.createdAt
  };
}

function validate(body, { requirePassword }) {
  const username = String(body.username || '').trim();
  const nickname = String(body.nickname || '').trim();
  const password = String(body.password || '');
  if (username.length < 3 || username.length > 32) {
    return { ok: false, code: 'INVALID_USERNAME', message: '用户名长度需为 3-32 位' };
  }
  if (!nickname || nickname.length > 32) {
    return { ok: false, code: 'INVALID_NICKNAME', message: '请填写昵称（最多 32 字）' };
  }
  if (requirePassword && password.length < 6) {
    return { ok: false, code: 'INVALID_PASSWORD', message: '密码至少 6 位' };
  }
  if (password && password.length < 6) {
    return { ok: false, code: 'INVALID_PASSWORD', message: '密码至少 6 位' };
  }
  return { ok: true, username, nickname, password };
}

// 超级管理员列表
router.get('/', auth, requireSuperAdmin, async (req, res) => {
  try {
    const users = await User.find({ role: 'superadmin' }).sort({ createdAt: 1 });
    res.json(users.map(serialize));
  } catch (error) {
    res.status(500).json({ error: '获取超级管理员失败' });
  }
});

// 新增超级管理员
router.post('/', auth, requireSuperAdmin, async (req, res) => {
  try {
    const result = validate(req.body || {}, { requirePassword: true });
    if (!result.ok) return res.status(400).json({ error: result.message, code: result.code });

    const exists = await User.findOne({ username: result.username });
    if (exists) {
      return res.status(409).json({ error: '用户名已存在', code: 'USERNAME_EXISTS' });
    }

    const user = await User.create({
      username: result.username,
      passwordHash: result.password,
      nickname: result.nickname,
      role: 'superadmin',
      isAdmin: true
    });
    res.json(serialize(user));
  } catch (error) {
    res.status(500).json({ error: '创建超级管理员失败' });
  }
});

// 修改昵称、用户名或重置密码
router.put('/:id', auth, requireSuperAdmin, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: '账号不存在', code: 'NOT_FOUND' });
    }
    const user = await User.findOne({ _id: req.params.id, role: 'superadmin' });
    if (!user) return res.status(404).json({ error: '账号不存在', code: 'NOT_FOUND' });

    const result = validate(
      {
        username: req.body.username ?? user.username,
        nickname: req.body.nickname ?? user.nickname,
        password: req.body.password || ''
      },
      { requirePassword: false }
    );
    if (!result.ok) return res.status(400).json({ error: result.message, code: result.code });

    if (result.username !== user.username) {
      const exists = await User.findOne({ username: result.username, _id: { $ne: user._id } });
      if (exists) {
        return res.status(409).json({ error: '用户名已存在', code: 'USERNAME_EXISTS' });
      }
      user.username = result.username;
    }
    user.nickname = result.nickname;
    if (result.password) user.passwordHash = result.password;
    await user.save();
    res.json(serialize(user));
  } catch (error) {
    res.status(500).json({ error: '更新超级管理员失败' });
  }
});

// 删除超级管理员：不能删除自己，且至少保留一个
router.delete('/:id', auth, requireSuperAdmin, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: '账号不存在', code: 'NOT_FOUND' });
    }
    if (String(req.user._id) === String(req.params.id)) {
      return res.status(400).json({ error: '不能删除当前登录的账号', code: 'CANNOT_DELETE_SELF' });
    }
    const count = await User.countDocuments({ role: 'superadmin' });
    if (count <= 1) {
      return res.status(400).json({ error: '至少需要保留一个超级管理员', code: 'LAST_SUPERADMIN' });
    }
    const removed = await User.findOneAndDelete({
      _id: req.params.id,
      role: 'superadmin'
    });
    if (!removed) return res.status(404).json({ error: '账号不存在', code: 'NOT_FOUND' });
    res.json({ message: '删除成功' });
  } catch (error) {
    res.status(500).json({ error: '删除超级管理员失败' });
  }
});

module.exports = router;
