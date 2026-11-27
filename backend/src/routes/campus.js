const express = require('express');
const CampusConfig = require('../models/CampusConfig');
const { auth, requireAdmin } = require('../middleware/auth');
const router = express.Router();

// 无配置时的默认值（仅用于展示，不写库）
const DEFAULT_CONFIG = {
  name: '我的校园',
  center: { lat: 39.908823, lng: 116.39747 },
  zoom: 16,
  amapKey: '',
  amapSecurityCode: ''
};

function toNumber(value) {
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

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
    const lat = toNumber(body.center && body.center.lat);
    const lng = toNumber(body.center && body.center.lng);
    const zoom = toNumber(body.zoom);

    if (lat === null || lat < -90 || lat > 90) {
      return res.status(400).json({ error: '纬度不合法', code: 'INVALID_LAT' });
    }
    if (lng === null || lng < -180 || lng > 180) {
      return res.status(400).json({ error: '经度不合法', code: 'INVALID_LNG' });
    }
    if (zoom === null || zoom < 3 || zoom > 20) {
      return res.status(400).json({ error: '缩放级别需在 3-20 之间', code: 'INVALID_ZOOM' });
    }

    const payload = {
      key: 'default',
      name: String(body.name || '').trim().slice(0, 40) || DEFAULT_CONFIG.name,
      center: { lat, lng },
      zoom: Math.round(zoom),
      amapKey: String(body.amapKey || '').trim(),
      amapSecurityCode: String(body.amapSecurityCode || '').trim(),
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
