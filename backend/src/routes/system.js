const express = require('express');
const SystemConfig = require('../models/SystemConfig');
const { auth, requireSuperAdmin } = require('../middleware/auth');
const { createRateLimiter } = require('../utils/rateLimit');
const { geocodeAddress } = require('../services/geocode');
const router = express.Router();

// 地址解析限流：每 IP 每分钟 20 次，避免被刷高德配额
const geocodeLimiter = createRateLimiter({ windowMs: 60000, max: 20, name: 'geocode' });

async function readConfig() {
  const config = await SystemConfig.findOne({ key: 'default' }).lean();
  return {
    amapKey: (config && config.amapKey) || '',
    amapSecurityCode: (config && config.amapSecurityCode) || '',
    webServiceKey: (config && config.webServiceKey) || ''
  };
}

// 平台默认高德 Key（仅超级管理员可查看与修改）
router.get('/map-key', auth, requireSuperAdmin, async (req, res) => {
  try {
    res.json(await readConfig());
  } catch (error) {
    res.status(500).json({ error: '获取地图配置失败' });
  }
});

router.put('/map-key', auth, requireSuperAdmin, async (req, res) => {
  try {
    const body = req.body || {};
    const amapKey = String(body.amapKey || '').trim().slice(0, 64);
    const amapSecurityCode = String(body.amapSecurityCode || '').trim().slice(0, 128);
    const webServiceKey = String(body.webServiceKey || '').trim().slice(0, 64);
    await SystemConfig.findOneAndUpdate(
      { key: 'default' },
      { $set: { amapKey, amapSecurityCode, webServiceKey } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    res.json({ amapKey, amapSecurityCode, webServiceKey });
  } catch (error) {
    res.status(500).json({ error: '保存地图配置失败' });
  }
});

// 地址转坐标：由后端使用 Web 服务 Key 完成
router.post('/geocode', auth, requireSuperAdmin, async (req, res) => {
  if (!(await geocodeLimiter(req.ip || 'unknown'))) {
    return res.status(429).json({ error: '操作过于频繁，请稍后再试', code: 'RATE_LIMITED' });
  }
  try {
    const address = String((req.body || {}).address || '').trim().slice(0, 120);
    const result = await geocodeAddress(address);
    res.json(result);
  } catch (error) {
    const code = error.code || 'GEOCODE_FAILED';
    res.status(400).json({ error: error.message || '地址解析失败', code });
  }
});

module.exports = router;
