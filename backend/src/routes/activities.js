const express = require('express');
const Activity = require('../models/Activity');
const { auth, requireAdmin, optionalAuth } = require('../middleware/auth');
const { requireSchool, schoolScope } = require('../middleware/school');
const { getActiveActivity } = require('../services/activity');
const router = express.Router();

function parseBody(body = {}) {
  const name = String(body.name || '').trim().slice(0, 60);
  if (!name) return { ok: false, code: 'INVALID_NAME', message: '请填写活动名称' };

  const startAt = new Date(body.startAt);
  const endAt = new Date(body.endAt);
  if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) {
    return { ok: false, code: 'INVALID_TIME', message: '活动时间不合法' };
  }
  if (endAt <= startAt) {
    return { ok: false, code: 'INVALID_TIME', message: '结束时间需晚于开始时间' };
  }

  const multiplier = Number(body.rewardMultiplier);
  if (!Number.isFinite(multiplier) || multiplier < 1 || multiplier > 5) {
    return { ok: false, code: 'INVALID_MULTIPLIER', message: '积分倍率需在 1-5 之间' };
  }

  return {
    ok: true,
    value: {
      name,
      description: String(body.description || '').slice(0, 200),
      startAt,
      endAt,
      rewardMultiplier: multiplier,
      isActive: body.isActive === undefined ? true : Boolean(body.isActive)
    }
  };
}

// 当前校区进行中的活动（首页 Banner 使用），无则返回 null
router.get('/active', optionalAuth, async (req, res) => {
  try {
    const activity = await getActiveActivity(req.schoolId);
    res.json(activity || null);
  } catch (error) {
    res.status(500).json({ error: '获取活动失败' });
  }
});

router.get('/', auth, requireAdmin, requireSchool, async (req, res) => {
  try {
    const activities = await Activity.find(schoolScope(req)).sort({ startAt: -1 });
    res.json(activities);
  } catch (error) {
    res.status(500).json({ error: '获取活动列表失败' });
  }
});

router.post('/', auth, requireAdmin, requireSchool, async (req, res) => {
  try {
    const result = parseBody(req.body);
    if (!result.ok) return res.status(400).json({ error: result.message, code: result.code });

    const activity = await Activity.create({ ...result.value, schoolId: req.schoolId });
    res.json(activity);
  } catch (error) {
    res.status(500).json({ error: '创建活动失败' });
  }
});

router.put('/:id', auth, requireAdmin, async (req, res) => {
  try {
    const activity = await Activity.findOne({ _id: req.params.id, ...schoolScope(req) });
    if (!activity) return res.status(404).json({ error: '活动不存在', code: 'NOT_FOUND' });

    const result = parseBody({ ...req.body, name: req.body.name ?? activity.name });
    if (!result.ok) return res.status(400).json({ error: result.message, code: result.code });

    Object.assign(activity, result.value);
    await activity.save();
    res.json(activity);
  } catch (error) {
    res.status(500).json({ error: '更新活动失败' });
  }
});

router.delete('/:id', auth, requireAdmin, async (req, res) => {
  try {
    const activity = await Activity.findOneAndDelete({
      _id: req.params.id,
      ...schoolScope(req)
    });
    if (!activity) return res.status(404).json({ error: '活动不存在', code: 'NOT_FOUND' });
    res.json({ message: '删除成功' });
  } catch (error) {
    res.status(500).json({ error: '删除活动失败' });
  }
});

module.exports = router;
