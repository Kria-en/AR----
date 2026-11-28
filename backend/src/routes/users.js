const express = require('express');
const mongoose = require('mongoose');
const School = require('../models/School');
const Treasure = require('../models/Treasure');
const Chapter = require('../models/Chapter');
const EventLog = require('../models/EventLog');
const Redemption = require('../models/Redemption');
const User = require('../models/User');
const { describeAchievements, evaluateAchievements } = require('../utils/achievements');
const { countCompleted } = require('../services/chapter');
const { auth, isAdminUser, isSuperAdmin } = require('../middleware/auth');
const { schoolScope } = require('../middleware/school');
const router = express.Router();

router.get('/me', auth, async (req, res) => {
  // 明确返回角色，避免旧数据缺少 role 时前端无法区分超级管理员
  const superAdmin = isSuperAdmin(req.user);
  const role = superAdmin ? 'superadmin' : isAdminUser(req.user) ? 'admin' : 'user';
  res.json({ ...req.user.toJSON(), role, isAdmin: role !== 'user' });
});

// 全部成就及进度（含未解锁），用于个人中心展示
router.get('/me/achievements', auth, async (req, res) => {
  try {
    const [totalTreasures, chapters, checkinCount, redemptionCount] = await Promise.all([
      Treasure.countDocuments({ isActive: true, ...schoolScope(req) }),
      Chapter.find({ isActive: true, ...schoolScope(req) }).select('treasureIds').lean(),
      EventLog.countDocuments({ type: 'checkin', userId: req.user._id }),
      Redemption.countDocuments({ userId: req.user._id, status: { $ne: 'rejected' } })
    ]);
    res.json(
      describeAchievements(req.user, {
        totalTreasures,
        chaptersCompleted: countCompleted(chapters, req.user.unlockedTreasures),
        totalChapters: chapters.length,
        checkinCount,
        redemptionCount
      })
    );
  } catch (error) {
    res.status(500).json({ error: '获取成就失败' });
  }
});

// 切换所属校区（积分与成就全局保留，排行榜按校区统计）
router.put('/me/school', auth, async (req, res) => {
  try {
    // 管理员所属校区由超级管理员分配，避免通过切换校区越权
    if (isAdminUser(req.user)) {
      return res.status(403).json({ error: '管理员账号不能自行切换校区', code: 'FORBIDDEN' });
    }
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
    if (!mongoose.isValidObjectId(friendId)) {
      return res.status(400).json({ error: '好友参数不合法', code: 'INVALID_FRIEND' });
    }
    if (String(friendId) === String(req.user._id)) {
      return res.status(400).json({ error: '不能添加自己为好友', code: 'INVALID_FRIEND' });
    }
    const friend = await User.findById(friendId).select('_id');
    if (!friend) return res.status(404).json({ error: '用户不存在', code: 'NOT_FOUND' });

    const newAchievements = [];
    if (!req.user.friends.some((id) => String(id) === String(friendId))) {
      req.user.friends.push(friendId);
      newAchievements.push(...evaluateAchievements(req.user, {}));
      await req.user.save();
    }
    res.json({ message: '添加成功', newAchievements });
  } catch (error) {
    res.status(500).json({ error: '添加好友失败' });
  }
});

module.exports = router;
