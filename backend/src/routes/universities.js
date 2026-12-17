// 全国高校名录：公开只读检索，供注册页选校与后台名录管理使用。
const express = require('express');
const {
  searchUniversities,
  nearestUniversities,
  universityStats
} = require('../services/university');
const router = express.Router();

// 关键词 + 省份 + 层次检索，分页返回（limit 上限 50）
router.get('/', async (req, res) => {
  try {
    const result = await searchUniversities({
      q: req.query.q,
      province: req.query.province,
      level: req.query.level,
      limit: req.query.limit,
      offset: req.query.offset
    });
    res.json(result);
  } catch (error) {
    console.error('[universities] 检索失败:', error);
    res.status(500).json({ error: '获取高校名录失败' });
  }
});

// 按定位匹配最近的名录学校（默认 8 公里内）
router.get('/nearest', async (req, res) => {
  try {
    const items = await nearestUniversities({
      lat: req.query.lat,
      lng: req.query.lng,
      maxKm: req.query.maxKm,
      limit: req.query.limit
    });
    res.json({ items });
  } catch (error) {
    if (error && error.code === 'INVALID_COORDINATE') {
      return res.status(400).json({ error: error.message, code: error.code });
    }
    console.error('[universities] 定位匹配失败:', error);
    res.status(500).json({ error: '获取附近学校失败' });
  }
});

// 后台名录面板的头部统计
router.get('/stats', async (req, res) => {
  try {
    res.json(await universityStats());
  } catch (error) {
    console.error('[universities] 统计失败:', error);
    res.status(500).json({ error: '获取名录统计失败' });
  }
});

module.exports = router;
