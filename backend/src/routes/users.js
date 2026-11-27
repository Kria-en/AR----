const express = require('express');
const User = require('../models/User');
const Treasure = require('../models/Treasure');
const { describeAchievements } = require('../utils/achievements');
const { auth } = require('../middleware/auth');
const router = express.Router();

router.get('/me', auth, async (req, res) => {
  res.json(req.user);
});

// 全部成就及进度（含未解锁），用于个人中心展示
router.get('/me/achievements', auth, async (req, res) => {
  try {
    const totalTreasures = await Treasure.countDocuments({ isActive: true });
    res.json(describeAchievements(req.user, { totalTreasures }));
  } catch (error) {
    res.status(500).json({ error: '获取成就失败' });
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
