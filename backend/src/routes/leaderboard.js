const express = require('express');
const User = require('../models/User');
const { auth, isAdminUser } = require('../middleware/auth');
const { schoolScope } = require('../middleware/school');
const router = express.Router();

// 管理员不参与排行榜：排除管理员标记与管理员角色
const EXCLUDE_ADMINS = {
  isAdmin: { $ne: true },
  role: { $nin: ['admin', 'superadmin'] }
};

router.get('/', async (req, res) => {
  try {
    const leaderboard = await User.find(schoolScope(req, EXCLUDE_ADMINS))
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
    if (isAdminUser(req.user)) {
      return res.json({ rank: null, points: req.user.points, isAdmin: true });
    }
    const rank =
      (await User.countDocuments(
        schoolScope(req, {
          ...EXCLUDE_ADMINS,
          points: { $gt: req.user.points }
        })
      )) + 1;
    res.json({ rank, points: req.user.points });
  } catch (error) {
    res.status(500).json({ error: '获取排名失败' });
  }
});

module.exports = router;
