// 好友接口：好友列表、申请处理、搜索与解除关系
const express = require('express');
const mongoose = require('mongoose');
const FriendRequest = require('../models/FriendRequest');
const EventLog = require('../models/EventLog');
const Notification = require('../models/Notification');
const User = require('../models/User');
const { auth } = require('../middleware/auth');
const { requireSchool } = require('../middleware/school');
const { userRoom } = require('../utils/realtime');
const { sendRequest, acceptRequest, rejectRequest, removeFriend } = require('../services/friends');
const { evaluateAchievements } = require('../utils/achievements');
const { canAwardInvite } = require('../services/rewardPolicy');
const router = express.Router();

// 邀请奖励：成为好友时双方各得的积分，后续调整只改这里
const INVITE_BONUS = 10;

router.use(auth, requireSchool);

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function brief(user) {
  if (!user) return null;
  return { _id: user._id, nickname: user.nickname, points: user.points || 0 };
}

router.get('/', async (req, res) => {
  try {
    const user = await req.user.populate('friends', 'nickname points');
    const friends = (user.friends || [])
      .map(brief)
      .sort((a, b) => b.points - a.points);
    res.json(friends);
  } catch (error) {
    res.status(500).json({ error: '获取好友失败' });
  }
});

router.get('/requests', async (req, res) => {
  try {
    const [incoming, outgoing] = await Promise.all([
      FriendRequest.find({ toId: req.user._id, status: 'pending' })
        .sort({ createdAt: -1 })
        .populate('fromId', 'nickname points')
        .lean(),
      FriendRequest.find({ fromId: req.user._id, status: 'pending' })
        .sort({ createdAt: -1 })
        .populate('toId', 'nickname points')
        .lean()
    ]);
    res.json({
      count: incoming.length,
      incoming: incoming.map((row) => ({
        _id: row._id,
        user: brief(row.fromId),
        createdAt: row.createdAt
      })),
      outgoing: outgoing.map((row) => ({
        _id: row._id,
        user: brief(row.toId),
        createdAt: row.createdAt
      }))
    });
  } catch (error) {
    res.status(500).json({ error: '获取申请失败' });
  }
});

// 推荐同学：同校区、非好友、无待处理申请的同学
router.get('/suggestions', async (req, res) => {
  try {
    const friendIds = (req.user.friends || []).map(String);
    const pending = await FriendRequest.find({
      schoolId: req.schoolId,
      status: 'pending',
      $or: [{ fromId: req.user._id }, { toId: req.user._id }]
    })
      .select('fromId toId')
      .lean();
    const exclude = new Set(friendIds);
    exclude.add(String(req.user._id));
    pending.forEach((row) => {
      exclude.add(String(row.fromId));
      exclude.add(String(row.toId));
    });

    const users = await User.find({
      schoolId: req.schoolId,
      _id: { $nin: Array.from(exclude).map((id) => new mongoose.Types.ObjectId(id)) }
    })
      .select('nickname points')
      .sort({ points: -1, createdAt: 1 })
      .limit(10)
      .lean();
    res.json(users.map((user) => brief(user)));
  } catch (error) {
    res.status(500).json({ error: '获取推荐同学失败' });
  }
});

router.get('/search', async (req, res) => {
  try {
    const keyword = String(req.query.q || '').trim().slice(0, 20);
    if (!keyword) return res.json([]);
    const users = await User.find({
      schoolId: req.schoolId,
      _id: { $ne: req.user._id },
      nickname: { $regex: escapeRegExp(keyword), $options: 'i' }
    })
      .select('nickname points')
      .limit(20)
      .lean();
    if (users.length === 0) return res.json([]);

    const friendIds = new Set((req.user.friends || []).map((id) => String(id)));
    const pending = await FriendRequest.find({
      schoolId: req.schoolId,
      status: 'pending',
      $or: [{ fromId: req.user._id }, { toId: req.user._id }]
    })
      .select('fromId toId')
      .lean();
    const pendingIds = new Set();
    pending.forEach((row) => {
      pendingIds.add(String(row.fromId));
      pendingIds.add(String(row.toId));
    });

    res.json(
      users.map((user) => ({
        _id: user._id,
        nickname: user.nickname,
        points: user.points || 0,
        relation: friendIds.has(String(user._id))
          ? 'friend'
          : pendingIds.has(String(user._id))
            ? 'pending'
            : 'none'
      }))
    );
  } catch (error) {
    res.status(500).json({ error: '搜索失败' });
  }
});

// 用户公开资料与好友关系：聊天广场点头像查看信息、加好友
router.get('/users/:id', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: '用户参数不合法', code: 'INVALID_USER' });
    }
    // 不按当前浏览校区过滤，跨校浏览时也能查看对方资料
    const user = await User.findById(req.params.id)
      .select('nickname points avatar achievements unlockedTreasures')
      .populate('unlockedTreasures', 'name description difficulty rewardPoints')
      .lean();
    if (!user) return res.status(404).json({ error: '用户不存在', code: 'NOT_FOUND' });

    const isSelf = String(user._id) === String(req.user._id);
    const isFriend = (req.user.friends || []).some((id) => String(id) === String(user._id));
    let relation = isSelf ? 'self' : isFriend ? 'friend' : 'none';
    if (relation === 'none') {
      const pending = await FriendRequest.findOne({
        status: 'pending',
        $or: [
          { fromId: req.user._id, toId: user._id },
          { fromId: user._id, toId: req.user._id }
        ]
      })
        .select('fromId')
        .lean();
      if (pending) {
        // incoming：对方已向我申请，去好友页处理即可
        relation = String(pending.fromId) === String(req.user._id) ? 'pending' : 'incoming';
      }
    }

    res.json({
      ...brief(user),
      avatar: user.avatar || '',
      relation,
      achievements: (user.achievements || []).map((item) => ({
        name: item.name,
        unlockedAt: item.unlockedAt
      })),
      treasures: (user.unlockedTreasures || [])
        .filter(Boolean)
        .map((item) => ({
          _id: item._id,
          name: item.name,
          difficulty: item.difficulty || 1
        }))
    });
  } catch (error) {
    res.status(500).json({ error: '获取用户信息失败' });
  }
});

router.post('/requests', async (req, res) => {
  try {
    const { userId } = req.body || {};

    if (!mongoose.isValidObjectId(userId)) {
      return res.status(400).json({ error: '用户参数不合法', code: 'INVALID_USER' });
    }
    const result = await sendRequest({
      schoolId: req.schoolId,
      fromUser: req.user,
      toId: userId
    });
    if (result.status === 'self') {
      return res.status(400).json({ error: '不能添加自己为好友', code: 'INVALID_USER' });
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

    if (result.status === 'requested') {
      // 站内提醒对方处理申请；即时推送只用于刷新铃铛
      Notification.create({
        schoolId: result.target.schoolId || req.schoolId,
        title: `${req.user.nickname} 申请加你为好友`,
        content: '进入好友页处理申请',
        type: 'system',
        link: '/friends',
        toId: result.target._id,
        createdBy: req.user._id
      })
        .then((item) => {
          const io = req.app.get('io');
          // 只推送给被申请人，避免全校刷新
          if (io) io.to(userRoom(result.target._id)).emit('notification:new', { title: item.title });
        })
        .catch(() => {});
    }

    res.json({
      status: result.status,
      message: result.status === 'accepted' ? '已互相添加为好友' : '好友申请已发送'
    });
  } catch (error) {
    res.status(500).json({ error: '发送申请失败' });
  }
});

router.post('/requests/:id/accept', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: '申请参数不合法', code: 'INVALID_REQUEST' });
    }
    const request = await FriendRequest.findOne({
      _id: req.params.id,
      toId: req.user._id,
      status: 'pending'
    });
    if (!request) return res.status(404).json({ error: '申请不存在或已处理', code: 'NOT_FOUND' });

    const accepted = await acceptRequest({ request, userId: req.user._id });
    if (!accepted) {
      return res.status(404).json({ error: '申请不存在或已处理', code: 'NOT_FOUND' });
    }

    const [me, other] = await Promise.all([
      User.findById(req.user._id),
      User.findById(request.fromId)
    ]);

    // 成为好友的双方各得邀请积分；同一对用户只发一次，删好友后重加不再重复加分。
    // 仅同校区好友发放邀请积分，避免现场跨校互加好友刷分。
    let bonusPoints = 0;
    try {
      if (me && other && canAwardInvite(me, other)) {
        const rewarded = await EventLog.findOne({
          type: 'invite',
          $or: [
            { userId: me._id, relatedUserId: other._id },
            { userId: other._id, relatedUserId: me._id }
          ]
        })
          .select('_id')
          .lean();
        if (!rewarded) {
          me.points = (me.points || 0) + INVITE_BONUS;
          other.points = (other.points || 0) + INVITE_BONUS;
          await Promise.all([
            EventLog.create([
              {
                type: 'invite',
                userId: me._id,
                schoolId: me.schoolId || req.schoolId,
                relatedUserId: other._id,
                points: INVITE_BONUS
              },
              {
                type: 'invite',
                userId: other._id,
                schoolId: other.schoolId || req.schoolId,
                relatedUserId: me._id,
                points: INVITE_BONUS
              }
            ]),
            me.save(),
            other.save()
          ]);
          bonusPoints = INVITE_BONUS;
        }
      }
    } catch (error) {
      // 奖励发放失败不影响好友关系建立
      bonusPoints = 0;
    }

    const newAchievements = evaluateAchievements(me, {});
    if (newAchievements.length > 0) await me.save();
    const otherAchievements = evaluateAchievements(other, {});
    if (otherAchievements.length > 0) await other.save();

    res.json({ message: '已添加好友', newAchievements, bonusPoints });
  } catch (error) {
    res.status(500).json({ error: '处理申请失败' });
  }
});

router.post('/requests/:id/reject', async (req, res) => {
  try {
    const request = await FriendRequest.findOne({
      _id: req.params.id,
      toId: req.user._id,
      status: 'pending'
    });
    if (!request) return res.status(404).json({ error: '申请不存在或已处理', code: 'NOT_FOUND' });
    await rejectRequest({ request, userId: req.user._id });
    res.json({ message: '已拒绝申请' });
  } catch (error) {
    res.status(400).json({ error: '处理申请失败', code: 'INVALID_REQUEST' });
  }
});

router.delete('/:friendId', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.friendId)) {
      return res.status(400).json({ error: '好友参数不合法', code: 'INVALID_USER' });
    }
    await removeFriend({ userId: req.user._id, friendId: req.params.friendId });
    res.json({ message: '已解除好友关系' });
  } catch (error) {
    res.status(500).json({ error: '解除好友失败' });
  }
});

module.exports = router;
