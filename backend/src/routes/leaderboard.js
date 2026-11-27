const express = require('express');
const User = require('../models/User');
const { auth } = require('../middleware/auth');
const router = express.Router();

router.get('/', async (req, res) => {
  try {
    const leaderboard = await User.find({})
      .sort({ points: -1 })
      .limit(50)
      .select('nickname points achievements unlockedTreasures');
    res.json(leaderboard);
  } catch (error) {
    res.status(500).json({ error: '获取排行榜失败' });
  }
});

router.get('/rank', auth, async (req, res) => {
  try {
    const rank = await User.countDocuments({ points: { $gt: req.user.points } }) + 1;
    res.json({ rank, points: req.user.points });
  } catch (error) {
    res.status(500).json({ error: '获取排名失败' });
  }
});

module.exports = router;
