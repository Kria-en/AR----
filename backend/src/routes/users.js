const express = require('express');
const mongoose = require('mongoose');
const School = require('../models/School');
const Treasure = require('../models/Treasure');
const Chapter = require('../models/Chapter');
const EventLog = require('../models/EventLog');
const Redemption = require('../models/Redemption');
const User = require('../models/User');
const { describeAchievements } = require('../utils/achievements');
const { countCompleted } = require('../services/chapter');
const { sendRequest } = require('../services/friends');
const { saveDataUrl } = require('../services/assetStore');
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
    const { nickname, studentId, avatar } = req.body;
    const update = { nickname, studentId };
    if (avatar !== undefined) {
      const value = String(avatar || '');
      if (!value) {
        update.avatar = '';
      } else if (value.startsWith('data:image/')) {
        if (value.length > 4 * 1024 * 1024) {
          return res.status(400).json({ error: '头像图片过大，请换一张', code: 'IMAGE_TOO_LARGE' });
        }
        const url = await saveDataUrl(value, { dir: 'avatars', prefix: '/uploads/avatars' });
        if (!url) {
          return res.status(400).json({ error: '头像格式不支持', code: 'INVALID_IMAGE' });
        }
        update.avatar = url;
      } else {
        update.avatar = value.slice(0, 500);
      }
    }
    Object.assign(req.user, update);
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
    // 统一走好友申请流程，通过后双方互为好友
    const result = await sendRequest({
      schoolId: req.schoolId || req.user.schoolId,
      fromUser: req.user,
      toId: friendId
    });
    if (result.status === 'self') {
      return res.status(400).json({ error: '不能添加自己为好友', code: 'INVALID_FRIEND' });
    }
    if (result.status === 'notfound') {
      return res.status(404).json({ error: '用户不存在', code: 'NOT_FOUND' });
    }
    if (result.status === 'friends') {
      return res.status(409).json({ error: '你们已经是好友了', code: 'ALREADY_FRIENDS' });
    }
    if (result.status === 'pending') {
      return res.status(409).json({ error: '申请已发送，等待对方处理', code: 'ALREADY_PENDING' });
    }
    res.json({
      message: result.status === 'accepted' ? '已互相添加为好友' : '好友申请已发送',
      status: result.status
    });
  } catch (error) {
    res.status(500).json({ error: '添加好友失败' });
  }
});

module.exports = router;
