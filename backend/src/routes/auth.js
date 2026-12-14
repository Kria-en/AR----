const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const School = require('../models/School');
const { getDefaultSchool, invalidateSchoolCache } = require('../middleware/school');
const { normalizeInviteCode } = require('../services/invite');
const { createUserSchool } = require('../services/userSchool');
const { auth } = require('../middleware/auth');
const { createRateLimiter } = require('../utils/rateLimit');
const router = express.Router();

// 签发带会话版本的 token，登出后版本自增即可让旧 token 失效
function signToken(user) {
  return jwt.sign({ userId: user._id, v: Number(user.tokenVersion) || 0 }, process.env.JWT_SECRET, {
    expiresIn: '7d'
  });
}

// 登录/注册限流：单进程内存实现，单实例部署足够；多实例需换 Redis
const loginLimiter = createRateLimiter({ windowMs: 60000, max: 10, name: 'login' });
const registerLimiter = createRateLimiter({ windowMs: 60000, max: 5, name: 'register' });
// 自建校区限流：同一 IP 每小时最多创建 5 次，防止被刷校区
const userSchoolLimiter = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 5, name: 'user-school' });

function clientKey(req) {
  return req.ip || (req.connection && req.connection.remoteAddress) || 'unknown';
}

function rateLimited(res) {
  return res.status(429).json({ error: '操作过于频繁，请稍后再试', code: 'RATE_LIMITED' });
}

router.post('/register', async (req, res) => {
  try {
    if (!(await registerLimiter(clientKey(req)))) return rateLimited(res);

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

    // 校区：邀请码优先，其次显式选择，最后落到默认校区
    let schoolId = null;
    const inviteCode = normalizeInviteCode(body.inviteCode);
    if (inviteCode) {
      const school = await School.findOne({ inviteCode, isActive: true });
      if (!school) {
        return res.status(400).json({ error: '邀请码无效，请向学校管理员确认', code: 'INVALID_INVITE_CODE' });
      }
      schoolId = school._id;
    } else if (body.schoolId) {
      const school = await School.findOne({ _id: body.schoolId, isActive: true });
      if (!school) {
        return res.status(400).json({ error: '校区不存在或已停用', code: 'INVALID_SCHOOL' });
      }
      schoolId = school._id;
    } else if (body.customSchool && String(body.customSchool.name || '').trim()) {
      // 库里没有我的学校：用当前位置自建一所轻量校区，只用于定位与归属
      if (!(await userSchoolLimiter(clientKey(req)))) return rateLimited(res);
      try {
        const { school } = await createUserSchool(body.customSchool);
        schoolId = school._id;
        invalidateSchoolCache();
      } catch (error) {
        return res.status(400).json({
          error: error.message || '创建我的校区失败',
          code: error.code || 'USER_SCHOOL_FAILED'
        });
      }
    } else {
      const fallback = await getDefaultSchool();
      schoolId = fallback ? fallback._id : null;
    }

    const user = new User({ username, passwordHash: password, nickname, studentId, schoolId });
    await user.save();
    const token = signToken(user);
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
    if (!(await loginLimiter(clientKey(req)))) return rateLimited(res);

    const { username, password } = req.body || {};
    const user = await User.findOne({ username });
    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({ error: '用户名或密码错误', code: 'INVALID_CREDENTIALS' });
    }
    const token = signToken(user);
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

// 登出：自增会话版本，使已签发的 token 立即失效（多端同时生效）
router.post('/logout', auth, async (req, res) => {
  try {
    await User.updateOne({ _id: req.user._id }, { $inc: { tokenVersion: 1 } });
    res.json({ message: '已退出登录' });
  } catch (error) {
    console.error('退出登录失败:', error);
    res.status(500).json({ error: '退出登录失败', code: 'INTERNAL_ERROR' });
  }
});

// 续签：剩余有效期不足 1 天时重新签发 7 天 token
router.post('/refresh', auth, (req, res) => {
  try {
    const token = req.headers.authorization?.replace('Bearer ', '') || '';
    const decoded = jwt.decode(token) || {};
    const expiresAt = decoded.exp ? decoded.exp * 1000 : 0;
    const oneDay = 24 * 60 * 60 * 1000;
    if (expiresAt && expiresAt - Date.now() > oneDay) {
      return res.json({ token, refreshed: false });
    }
    res.json({ token: signToken(req.user), refreshed: true });
  } catch (error) {
    res.status(500).json({ error: '续签失败', code: 'INTERNAL_ERROR' });
  }
});

module.exports = router;
