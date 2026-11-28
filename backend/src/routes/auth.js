const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const School = require('../models/School');
const { getDefaultSchool } = require('../middleware/school');
const { createRateLimiter } = require('../utils/rateLimit');
const router = express.Router();

// 登录/注册限流：单进程内存实现，单实例部署足够；多实例需换 Redis
const loginLimiter = createRateLimiter({ windowMs: 60000, max: 10 });
const registerLimiter = createRateLimiter({ windowMs: 60000, max: 5 });

function clientKey(req) {
  return req.ip || (req.connection && req.connection.remoteAddress) || 'unknown';
}

function rateLimited(res) {
  return res.status(429).json({ error: '操作过于频繁，请稍后再试', code: 'RATE_LIMITED' });
}

router.post('/register', async (req, res) => {
  try {
    if (!registerLimiter(clientKey(req))) return rateLimited(res);

    const body = req.body || {};
    const username = String(body.username || '').trim();
    const password = String(body.password || '');
    const nickname = String(body.nickname || '').trim();
    const studentId = body.studentId ? String(body.studentId).trim() : undefined;

    if (username.length < 3 || username.length > 32) {
      return res.status(400).json({ error: '用户名长度需为 3-32 位', code: 'INVALID_USERNAME' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: '密码至少 6 位', code: 'INVALID_PASSWORD' });
    }
    if (!nickname || nickname.length > 32) {
      return res.status(400).json({ error: '请填写昵称（最多 32 字）', code: 'INVALID_NICKNAME' });
    }

    const existingUser = await User.findOne({ username });
    if (existingUser) {
      return res.status(400).json({ error: '用户名已存在', code: 'USERNAME_EXISTS' });
    }

    // 校区：显式选择优先，未选择时落到默认校区
    let schoolId = null;
    if (body.schoolId) {
      const school = await School.findOne({ _id: body.schoolId, isActive: true });
      if (!school) {
        return res.status(400).json({ error: '校区不存在或已停用', code: 'INVALID_SCHOOL' });
      }
      schoolId = school._id;
    } else {
      const fallback = await getDefaultSchool();
      schoolId = fallback ? fallback._id : null;
    }

    const user = new User({ username, passwordHash: password, nickname, studentId, schoolId });
    await user.save();
    const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET, { expiresIn: '7d' });
    res.json({
      token,
      user: {
        id: user._id,
        username,
        nickname,
        points: user.points,
        schoolId: user.schoolId,
        role: 'user',
        isAdmin: false
      }
    });
  } catch (error) {
    console.error('注册失败:', error);
    res.status(500).json({ error: '注册失败', code: 'INTERNAL_ERROR' });
  }
});

router.post('/login', async (req, res) => {
  try {
    if (!loginLimiter(clientKey(req))) return rateLimited(res);

    const { username, password } = req.body || {};
    const user = await User.findOne({ username });
    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({ error: '用户名或密码错误', code: 'INVALID_CREDENTIALS' });
    }
    const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET, { expiresIn: '7d' });
    // 兼容未写入 role 的历史管理员：isAdmin/admin 用户名视为超级管理员
    const role = user.role || (user.isAdmin === true || user.username === 'admin' ? 'superadmin' : 'user');
    res.json({
      token,
      user: {
        id: user._id,
        username: user.username,
        nickname: user.nickname,
        studentId: user.studentId,
        points: user.points,
        achievements: user.achievements,
        schoolId: user.schoolId,
        role,
        isAdmin: role !== 'user'
      }
    });
  } catch (error) {
    console.error('登录失败:', error);
    res.status(500).json({ error: '登录失败', code: 'INTERNAL_ERROR' });
  }
});

module.exports = router;
