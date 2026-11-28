const express = require('express');
const mongoose = require('mongoose');
const School = require('../models/School');
const Treasure = require('../models/Treasure');
const { describeAchievements } = require('../utils/achievements');
const { auth } = require('../middleware/auth');
const { schoolScope } = require('../middleware/school');
const router = express.Router();

router.get('/me', auth, async (req, res) => {
  res.json(req.user);
});

// 全部成就及进度（含未解锁），用于个人中心展示
router.get('/me/achievements', auth, async (req, res) => {
  try {
    const totalTreasures = await Treasure.countDocuments({
      isActive: true,
      ...schoolScope(req)
    });
    res.json(describeAchievements(req.user, { totalTreasures }));
  } catch (error) {
    res.status(500).json({ error: '获取成就失败' });
  }
});

// 切换所属校区（积分与成就全局保留，排行榜按校区统计）
router.put('/me/school', auth, async (req, res) => {
  try {
    const { schoolId } = req.body || {};
    if (!schoolId || !mongoose.isValidObjectId(schoolId)) {
      return res.status(400).json({ error: '校区参数不合法', code: 'INVALID_SCHOOL' });
    }
    const school = await School.findOne({ _id: schoolId, isActive: true });
    if (!school) {
      return res.status(400).json({ error: '校区不存在或已停用', code: 'INVALID_SCHOOL' });
    }
    req.user.schoolId = school._id;
    await req.user.save();
    res.json(req.user);
  } catch (error) {
    res.status(500).json({ error: '切换校区失败' });
  }
});

router.put('/profile', auth, async (req, res) => {
  try {
    const { nickname, studentId } = req.body;
    Object.assign(req.user, { nickname, studentId });
    await req.user.save();
    res.json(req.user);
  } catch (error) {
    res.status(500).json({ error: '更新失败' });
  }
});

router.get('/friends', auth, async (req, res) => {
  try {
    const user = await req.user.populate('friends', 'nickname points achievements');
    res.json(user.friends);
  } catch (error) {
    res.status(500).json({ error: '获取好友失败' });
  }
});

router.post('/friends/:friendId', auth, async (req, res) => {
  try {
    const { friendId } = req.params;
    if (!req.user.friends.includes(friendId)) {
      req.user.friends.push(friendId);
      await req.user.save();
    }
    res.json({ message: '添加成功' });
  } catch (error) {
    res.status(500).json({ error: '添加好友失败' });
  }
});

module.exports = router;
