const express = require('express');
const CampusConfig = require('../models/CampusConfig');
const { sanitizeCampusConfig, DEFAULT_CENTER, DEFAULT_NAME } = require('../services/campusConfig');
const { auth, requireAdmin } = require('../middleware/auth');
const router = express.Router();

// 无配置时的默认值（仅用于展示，不写库）
const DEFAULT_CONFIG = {
  name: DEFAULT_NAME,
  center: DEFAULT_CENTER,
  zoom: 16,
  amapKey: '',
  amapSecurityCode: ''
};

function serialize(config) {
  return {
    name: config.name || DEFAULT_CONFIG.name,
    center: {
      lat: typeof config.center?.lat === 'number' ? config.center.lat : DEFAULT_CONFIG.center.lat,
      lng: typeof config.center?.lng === 'number' ? config.center.lng : DEFAULT_CONFIG.center.lng
    },
    zoom: typeof config.zoom === 'number' ? config.zoom : DEFAULT_CONFIG.zoom,
    amapKey: config.amapKey || '',
    amapSecurityCode: config.amapSecurityCode || ''
  };
}

// 公开读取：地图页需要 Key 才能注入高德脚本（Web 端 Key 本身是公开的）
router.get('/config', async (req, res) => {
  try {
    const config = await CampusConfig.findOne({ key: 'default' });
    res.json(config ? serialize(config) : DEFAULT_CONFIG);
  } catch (error) {
    res.status(500).json({ error: '获取校园配置失败' });
  }
});

// 仅管理员可保存
router.put('/config', auth, requireAdmin, async (req, res) => {
  try {
    const body = req.body || {};
    const result = sanitizeCampusConfig(body);
    if (!result.ok) {
      return res.status(400).json({ error: result.message, code: result.code });
    }

    const payload = {
      key: 'default',
      ...result.value,
      updatedAt: new Date()
    };

    await CampusConfig.findOneAndUpdate(
      { key: 'default' },
      { $set: payload },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );

    res.json({ success: true, config: serialize(payload) });
  } catch (error) {
    res.status(500).json({ error: '保存校园配置失败' });
  }
});

module.exports = router;
