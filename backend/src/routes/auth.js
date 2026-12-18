const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const School = require('../models/School');
const University = require('../models/University');
const { getDefaultSchool, invalidateSchoolCache } = require('../middleware/school');
const { normalizeInviteCode } = require('../services/invite');
const { createUserSchool } = require('../services/userSchool');
const { ensureSchoolForUniversity, linkUniversityForUserSchool } = require('../services/university');
const { auth } = require('../middleware/auth');
const { createRateLimiter } = require('../utils/rateLimit');
const { sendMail, isMailConfigured } = require('../services/mailer');
const {
  CODE_TTL_MS,
  normalizeEmail,
  isCodeFormatValid,
  findRecentCode,
  issueCode,
  verifyAndConsume,
  buildResetMail,
  buildBindMail
} = require('../services/passwordReset');
const router = express.Router();

// 验证码有效期文案（分钟），避免硬编码数字与配置不一致
const CODE_TTL_MINUTES = Math.round(CODE_TTL_MS / 60000);
// 找回密码统一返回，避免暴露账号是否存在
const FORGOT_HINT = `如果该账号已绑定邮箱，验证码已发送，请查收（${CODE_TTL_MINUTES} 分钟内有效）`;

// 签发带会话版本的 token，登出后版本自增即可让旧 token 失效
function signToken(user) {
  return jwt.sign({ userId: user._id, v: Number(user.tokenVersion) || 0 }, process.env.JWT_SECRET, {
    expiresIn: '7d'
  });
}

// 登录/注册限流：账号维度收紧防撞库，IP 维度放宽以适配现场多人共用同一出口
const loginAccountLimiter = createRateLimiter({ windowMs: 60000, max: 5, name: 'login-account' });
const loginIpLimiter = createRateLimiter({ windowMs: 60000, max: 60, name: 'login-ip' });
const registerAccountLimiter = createRateLimiter({ windowMs: 60000, max: 5, name: 'register-account' });
const registerIpLimiter = createRateLimiter({ windowMs: 60000, max: 60, name: 'register-ip' });
// 自建校区限流：同一 IP 每小时最多创建 5 次，防止被刷校区
const userSchoolLimiter = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 5, name: 'user-school' });
// 验证码类接口限流：发信成本高，按 IP + 账号双重约束
const forgotLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 6, name: 'password-forgot' });
const resetLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 10, name: 'password-reset' });
const emailCodeLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 5, name: 'email-code' });

// 客户端 IP：部署在 CDN / 网关后面时 req.ip 可能每跳都不同，
// 优先取 x-real-ip，其次 x-forwarded-for 最靠近服务端的一段，保证限流 key 稳定
function clientKey(req) {
  const realIp = req.headers['x-real-ip'];
  if (realIp) return String(realIp).trim();
  const forwarded = req.headers['x-forwarded-for'];
  if (forwarded) {
    const hops = String(forwarded)
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    if (hops.length > 0) return hops[hops.length - 1];
  }
  return req.ip || (req.connection && req.connection.remoteAddress) || 'unknown';
}

// 双维度限流：IP 维度放宽（现场多人共用同一出口），账号维度按用户名收紧，防撞库
async function passAuthLimit(ipLimiter, accountLimiter, req, account) {
  if (!(await ipLimiter(clientKey(req)))) return false;
  const name = String(account || '').trim().toLowerCase();
  if (!name) return true;
  return accountLimiter(name);
}

function busyResponse(res, error) {
  if (error && error.code === 'BUSY_RETRY_LATER') {
    res.status(503).json({ error: '当前体验人数较多，请稍候重试', code: 'BUSY_RETRY_LATER' });
    return true;
  }
  return false;
}

function rateLimited(res) {
  return res.status(429).json({ error: '操作过于频繁，请稍后再试', code: 'RATE_LIMITED' });
}

router.post('/register', async (req, res) => {
  try {
    const body = req.body || {};
    const username = String(body.username || '').trim();
    if (!(await passAuthLimit(registerIpLimiter, registerAccountLimiter, req, username))) {
      return rateLimited(res);
    }

    const password = String(body.password || '');
    const nickname = String(body.nickname || '').trim();
    const studentId = body.studentId ? String(body.studentId).trim() : undefined;
    const rawEmail = String(body.email || '').trim();
    const email = rawEmail ? normalizeEmail(rawEmail) : '';

    if (username.length < 3 || username.length > 32) {
      return res.status(400).json({ error: '用户名长度需为 3-32 位', code: 'INVALID_USERNAME' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: '密码至少 6 位', code: 'INVALID_PASSWORD' });
    }
    if (!nickname || nickname.length > 32) {
      return res.status(400).json({ error: '请填写昵称（最多 32 字）', code: 'INVALID_NICKNAME' });
    }
    // 邮箱为必填项：它是用户自助找回密码的唯一途径
    if (!rawEmail) {
      return res.status(400).json({ error: '请填写邮箱，用于找回密码', code: 'INVALID_EMAIL' });
    }
    if (!email) {
      return res.status(400).json({ error: '邮箱格式不正确，可用于找回密码', code: 'INVALID_EMAIL' });
    }

    const existingUser = await User.findOne({ username });
    if (existingUser) {
      return res.status(400).json({ error: '用户名已存在', code: 'USERNAME_EXISTS' });
    }
    const emailOwner = await User.findOne({ email }).select('_id');
    if (emailOwner) {
      return res.status(400).json({ error: '该邮箱已被其他账号使用', code: 'EMAIL_EXISTS' });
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
    } else if (body.universityId) {
      // 名录选校：首个选中该学校的用户注册时才创建正式校区，后续注册直接复用
      if (!mongoose.isValidObjectId(body.universityId)) {
        return res.status(400).json({ error: '学校信息不合法，请重新选择', code: 'INVALID_UNIVERSITY' });
      }
      const university = await University.findOne({
        _id: body.universityId,
        isActive: true
      }).lean();
      if (!university) {
        return res.status(400).json({ error: '该学校不在名录中，请重新选择', code: 'INVALID_UNIVERSITY' });
      }
      const { school } = await ensureSchoolForUniversity(university);
      schoolId = school._id;
      invalidateSchoolCache();
    } else if (body.customSchool && String(body.customSchool.name || '').trim()) {
      // 库里没有我的学校：用当前位置自建一所轻量校区，只用于定位与归属
      if (!(await userSchoolLimiter(clientKey(req)))) return rateLimited(res);
      try {
        const { school } = await createUserSchool(body.customSchool);
        schoolId = school._id;
        invalidateSchoolCache();
        // 回写高校名录，方便同校同学以后直接搜到（失败不影响注册）
        try {
          await linkUniversityForUserSchool({
            name: school.name,
            center: school.center,
            province: school.province || '',
            schoolId: school._id
          });
        } catch (linkError) {
          console.error('自建校区回写名录失败:', linkError.message);
        }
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

    const user = new User({ username, passwordHash: password, nickname, studentId, schoolId, email });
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
    if (busyResponse(res, error)) return undefined;
    if (error && error.code === 11000) {
      return res.status(400).json({ error: '该邮箱已被其他账号使用', code: 'EMAIL_EXISTS' });
    }
    console.error('注册失败:', error);
    res.status(500).json({ error: '注册失败', code: 'INTERNAL_ERROR' });
  }
});

router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body || {};
    if (!(await passAuthLimit(loginIpLimiter, loginAccountLimiter, req, username))) {
      return rateLimited(res);
    }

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
        email: user.email || '',
        points: user.points,
        achievements: user.achievements,
        schoolId: user.schoolId,
        role,
        isAdmin: role !== 'user'
      }
    });
  } catch (error) {
    if (busyResponse(res, error)) return undefined;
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

// 按用户名或邮箱定位账号：含 @ 视为邮箱
async function findUserByAccount(account) {
  const value = String(account || '').trim();
  if (!value) return null;
  if (value.includes('@')) {
    const email = normalizeEmail(value);
    return email ? User.findOne({ email }) : null;
  }
  return User.findOne({ username: value });
}

function mailNotConfigured(res) {
  return res.status(503).json({
    error: '邮件服务未配置，暂时无法发送验证码，请联系学校管理员重置密码',
    code: 'MAIL_NOT_CONFIGURED'
  });
}

// 忘记密码：给绑定邮箱发送验证码。账号是否存在都用同一句提示，避免账号枚举
router.post('/password/forgot', async (req, res) => {
  try {
    if (!(await forgotLimiter(clientKey(req)))) return rateLimited(res);
    const account = String((req.body && req.body.account) || '').trim();
    if (!account) {
      return res.status(400).json({ error: '请填写用户名或邮箱', code: 'INVALID_ACCOUNT' });
    }
    // 邮件服务未配置时对所有账号统一返回，避免借状态码探测账号是否存在
    if (!isMailConfigured()) return mailNotConfigured(res);

    const user = await findUserByAccount(account);
    if (!user || !user.email) return res.json({ ok: true, message: FORGOT_HINT });

    // 冷却时间内重复请求直接返回成功文案，不重复发信
    const recent = await findRecentCode(user._id, 'reset');
    if (recent) return res.json({ ok: true, message: FORGOT_HINT, throttled: true });

    const code = await issueCode({ userId: user._id, email: user.email, purpose: 'reset' });
    const mail = buildResetMail({ code, account: user.username, minutes: CODE_TTL_MINUTES });
    try {
      await sendMail({ to: user.email, ...mail });
    } catch (error) {
      console.error('找回密码邮件发送失败:', error.message);
      return res.status(502).json({
        error: '验证码邮件发送失败，请稍后重试或联系学校管理员',
        code: 'MAIL_SEND_FAILED'
      });
    }
    res.json({ ok: true, message: FORGOT_HINT });
  } catch (error) {
    console.error('找回密码失败:', error);
    res.status(500).json({ error: '找回密码失败', code: 'INTERNAL_ERROR' });
  }
});

// 重置密码：校验邮箱验证码后写入新密码，并使该账号已登录设备全部下线
router.post('/password/reset', async (req, res) => {
  try {
    if (!(await resetLimiter(clientKey(req)))) return rateLimited(res);
    const body = req.body || {};
    const account = String(body.account || '').trim();
    const code = String(body.code || '').trim();
    const password = String(body.password || '');

    if (!account) {
      return res.status(400).json({ error: '请填写用户名或邮箱', code: 'INVALID_ACCOUNT' });
    }
    if (!isCodeFormatValid(code)) {
      return res.status(400).json({ error: '请输入 6 位数字验证码', code: 'INVALID_CODE' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: '密码至少 6 位', code: 'INVALID_PASSWORD' });
    }

    const user = await findUserByAccount(account);
    if (!user || !user.email) {
      return res.status(400).json({
        error: '账号不存在或未绑定邮箱，请联系学校管理员重置密码',
        code: 'RESET_UNAVAILABLE'
      });
    }

    const result = await verifyAndConsume({
      userId: user._id,
      email: user.email,
      purpose: 'reset',
      code
    });
    if (!result.ok) {
      const messages = {
        EXPIRED: '验证码已过期，请重新获取',
        TOO_MANY_ATTEMPTS: '验证码错误次数过多，请重新获取',
        INVALID_CODE: '验证码不正确，请检查后重试',
        NO_CODE: '请先获取验证码'
      };
      return res.status(400).json({
        error: messages[result.reason] || '验证码校验失败',
        code: result.reason
      });
    }

    user.passwordHash = password;
    // 已有登录态全部失效，避免旧设备继续使用
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();
    res.json({ ok: true, message: '密码已重置，请用新密码登录' });
  } catch (error) {
    console.error('重置密码失败:', error);
    res.status(500).json({ error: '重置密码失败', code: 'INTERNAL_ERROR' });
  }
});

// 绑定/换绑邮箱（第一步）：向待绑定邮箱发送验证码
router.post('/email/code', auth, async (req, res) => {
  try {
    if (!(await emailCodeLimiter(clientKey(req)))) return rateLimited(res);
    if (!isMailConfigured()) return mailNotConfigured(res);

    const email = normalizeEmail(req.body && req.body.email);
    if (!email) {
      return res.status(400).json({ error: '邮箱格式不正确', code: 'INVALID_EMAIL' });
    }
    const owner = await User.findOne({ email, _id: { $ne: req.user._id } }).select('_id');
    if (owner) {
      return res.status(409).json({ error: '该邮箱已被其他账号使用', code: 'EMAIL_EXISTS' });
    }
    if (await findRecentCode(req.user._id, 'bind')) {
      return res.status(429).json({
        error: '验证码已发送，请 1 分钟后再试',
        code: 'CODE_TOO_FREQUENT'
      });
    }

    const code = await issueCode({ userId: req.user._id, email, purpose: 'bind' });
    try {
      await sendMail({ to: email, ...buildBindMail({ code, email, minutes: CODE_TTL_MINUTES }) });
    } catch (error) {
      console.error('邮箱绑定验证码发送失败:', error.message);
      return res.status(502).json({
        error: '验证码邮件发送失败，请稍后重试',
        code: 'MAIL_SEND_FAILED'
      });
    }
    res.json({ ok: true, message: `验证码已发送至 ${email}` });
  } catch (error) {
    console.error('发送绑定邮箱验证码失败:', error);
    res.status(500).json({ error: '发送验证码失败', code: 'INTERNAL_ERROR' });
  }
});

// 绑定/换绑邮箱（第二步）：校验验证码后写入账号
router.post('/email/bind', auth, async (req, res) => {
  try {
    const body = req.body || {};
    const email = normalizeEmail(body.email);
    const code = String(body.code || '').trim();
    if (!email) {
      return res.status(400).json({ error: '邮箱格式不正确', code: 'INVALID_EMAIL' });
    }
    if (!isCodeFormatValid(code)) {
      return res.status(400).json({ error: '请输入 6 位数字验证码', code: 'INVALID_CODE' });
    }

    const result = await verifyAndConsume({
      userId: req.user._id,
      email,
      purpose: 'bind',
      code
    });
    if (!result.ok) {
      const messages = {
        EXPIRED: '验证码已过期，请重新获取',
        TOO_MANY_ATTEMPTS: '验证码错误次数过多，请重新获取',
        INVALID_CODE: '验证码不正确，请检查后重试',
        NO_CODE: '请先获取验证码'
      };
      return res.status(400).json({
        error: messages[result.reason] || '验证码校验失败',
        code: result.reason
      });
    }

    const owner = await User.findOne({ email, _id: { $ne: req.user._id } }).select('_id');
    if (owner) {
      return res.status(409).json({ error: '该邮箱已被其他账号使用', code: 'EMAIL_EXISTS' });
    }
    try {
      await User.updateOne({ _id: req.user._id }, { $set: { email } });
    } catch (error) {
      if (error && error.code === 11000) {
        return res.status(409).json({ error: '该邮箱已被其他账号使用', code: 'EMAIL_EXISTS' });
      }
      throw error;
    }
    res.json({ ok: true, email, message: '邮箱已绑定，可用于找回密码' });
  } catch (error) {
    console.error('绑定邮箱失败:', error);
    res.status(500).json({ error: '绑定邮箱失败', code: 'INTERNAL_ERROR' });
  }
});

module.exports = router;
