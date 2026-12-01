// 微信小程序登录：用 wx.login 的 code 换 openid，首次登录自动建号。
// 未配置 AppID/AppSecret 时返回明确错误码，前端据此回退账号密码登录。
const express = require('express');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const User = require('../models/User');
const { getDefaultSchool } = require('../middleware/school');
const { createRateLimiter } = require('../utils/rateLimit');

const router = express.Router();

const wxLoginLimiter = createRateLimiter({ windowMs: 60000, max: 20, name: 'wx-login' });

const WX_APPID = String(process.env.WX_APPID || process.env.WX_APP_ID || '').trim();
const WX_SECRET = String(process.env.WX_APPSECRET || process.env.WX_APP_SECRET || '').trim();
const CODE2SESSION_URL = 'https://api.weixin.qq.com/sns/jscode2session';

// 与账号密码登录保持一致：token 携带会话版本，登出即失效
function signToken(user) {
  return jwt.sign(
    { userId: user._id, v: Number(user.tokenVersion) || 0 },
    process.env.JWT_SECRET,
    { expiresIn: '7d' }
  );
}

function userPayload(user) {
  return {
    id: user._id,
    username: user.username,
    nickname: user.nickname,
    points: user.points,
    schoolId: user.schoolId,
    role: 'user',
    isAdmin: false
  };
}

router.post('/wx-login', async (req, res) => {
  try {
    if (!(await wxLoginLimiter(req.ip || 'unknown'))) {
      return res.status(429).json({ error: '操作过于频繁，请稍后再试', code: 'RATE_LIMITED' });
    }

    if (!WX_APPID || !WX_SECRET) {
      return res.status(400).json({
        error: '服务端未配置微信小程序 AppID/AppSecret',
        code: 'WX_NOT_CONFIGURED'
      });
    }

    const code = String((req.body && req.body.code) || '').trim();
    if (!code) {
      return res.status(400).json({ error: '缺少登录 code', code: 'INVALID_CODE' });
    }

    const url =
      `${CODE2SESSION_URL}?appid=${encodeURIComponent(WX_APPID)}` +
      `&secret=${encodeURIComponent(WX_SECRET)}` +
      `&js_code=${encodeURIComponent(code)}&grant_type=authorization_code`;
    const response = await fetch(url);
    const data = await response.json();
    if (!data || !data.openid) {
      console.error('[wx-auth] code2session 失败', data && data.errcode, data && data.errmsg);
      return res.status(400).json({ error: '微信登录失败，请稍后重试', code: 'WX_CODE_INVALID' });
    }

    const openid = String(data.openid);
    let user = await User.findOne({ wxOpenId: openid });
    let isNewUser = false;

    if (!user) {
      const fallback = await getDefaultSchool();
      const nickname =
        String((req.body && req.body.nickname) || '').trim().slice(0, 32) || '寻宝者';
      // 用户名带上随机后缀，避免不同 openid 截断后重名
      const suffix = crypto.randomBytes(3).toString('hex');
      user = await User.create({
        wxOpenId: openid,
        username: `wx_${openid.slice(-8)}_${suffix}`,
        passwordHash: crypto.randomBytes(24).toString('hex'),
        nickname,
        schoolId: fallback ? fallback._id : null
      });
      isNewUser = true;
    }

    res.json({ token: signToken(user), user: userPayload(user), isNewUser });
  } catch (error) {
    console.error('[wx-auth] 登录失败', error);
    res.status(500).json({ error: '微信登录失败', code: 'INTERNAL_ERROR' });
  }
});

module.exports = router;
