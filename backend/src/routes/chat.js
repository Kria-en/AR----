// 聊天接口：会话列表、私聊/群聊、历史消息与发送；实时消息同时走 Socket。
const express = require('express');
const mongoose = require('mongoose');
const User = require('../models/User');
const { auth } = require('../middleware/auth');
const { requireSchool } = require('../middleware/school');
const chat = require('../services/chat');
const { areFriends } = require('../services/friends');
const { userRoom } = require('../utils/realtime');
const router = express.Router();

router.use(auth, requireSchool);

router.get('/conversations', async (req, res) => {
  try {
    res.json(await chat.listConversations(req.schoolId, req.user));
  } catch (error) {
    res.status(500).json({ error: '获取会话失败' });
  }
});

// 校区广场：进入聊天页时自动创建
router.get('/group', async (req, res) => {
  try {
    const conversation = await chat.ensureGroup(req.schoolId, req.user._id);
    res.json(await chat.decorate(conversation.toObject(), req.user._id));
  } catch (error) {
    res.status(500).json({ error: '获取群聊失败' });
  }
});

router.post('/direct', async (req, res) => {
  try {
    const otherId = req.body && req.body.userId;
    if (!mongoose.isValidObjectId(otherId)) {
      return res.status(400).json({ error: '用户参数不合法', code: 'INVALID_USER' });
    }
    if (String(otherId) === String(req.user._id)) {
      return res.status(400).json({ error: '不能和自己聊天', code: 'INVALID_USER' });
    }
    const other = await User.findOne({ _id: otherId, schoolId: req.schoolId }).select(
      'nickname'
    );
    if (!other) return res.status(404).json({ error: '用户不存在', code: 'NOT_FOUND' });
    if (!(await areFriends(req.user._id, other._id))) {
      return res.status(403).json({ error: '仅好友之间可以发起私聊', code: 'NOT_FRIENDS' });
    }

    const conversation = await chat.getOrCreateDirect(req.schoolId, req.user._id, other._id);
    res.json(await chat.decorate(conversation.toObject(), req.user._id));
  } catch (error) {
    res.status(500).json({ error: '创建会话失败' });
  }
});

// 建群：拉好友创建多人群聊，只有群成员可见
router.post('/groups', async (req, res) => {
  try {
    const name = String((req.body && req.body.name) || '').trim().slice(0, 20);
    if (!name) {
      return res.status(400).json({ error: '请填写群名称', code: 'INVALID_NAME' });
    }
    const rawIds = Array.isArray(req.body && req.body.memberIds) ? req.body.memberIds : [];
    const candidateIds = [
      ...new Set(
        rawIds
          .filter((id) => mongoose.isValidObjectId(id))
          .map(String)
          .filter((id) => id !== String(req.user._id))
      )
    ];
    if (candidateIds.length === 0) {
      return res.status(400).json({ error: '请至少选择一位好友', code: 'NO_MEMBERS' });
    }

    const me = await User.findById(req.user._id).select('friends');
    const friendSet = new Set(((me && me.friends) || []).map(String));
    const memberIds = candidateIds.filter((id) => friendSet.has(id));
    if (memberIds.length === 0) {
      return res.status(403).json({ error: '只能邀请好友加入群聊', code: 'NOT_FRIENDS' });
    }

    const conversation = await chat.createGroup(req.schoolId, req.user._id, name, memberIds);
    // 通知被邀请成员刷新会话列表
    const io = req.app.get('io');
    if (io) {
      [req.user._id, ...memberIds].forEach((id) => {
        io.to(userRoom(id)).emit('chat:conversation', {
          conversationId: String(conversation._id)
        });
      });
    }
    res.json(await chat.decorate(conversation.toObject(), req.user._id));
  } catch (error) {
    res.status(500).json({ error: '创建群聊失败' });
  }
});

// 可发起私聊的校内好友
router.get('/contacts', async (req, res) => {
  try {
    const user = await req.user.populate('friends', 'nickname points');
    const friends = (user.friends || [])
      .map((friend) => ({
        _id: friend._id,
        nickname: friend.nickname,
        points: friend.points || 0
      }))
      .sort((a, b) => b.points - a.points);
    res.json(friends);
  } catch (error) {
    res.status(500).json({ error: '获取联系人失败' });
  }
});

router.get('/conversations/:id/messages', async (req, res) => {
  try {
    const conversation = await chat.getAccessibleConversation(
      req.params.id,
      req.user._id,
      req.schoolId
    );
    if (!conversation) {
      return res.status(404).json({ error: '会话不存在', code: 'NOT_FOUND' });
    }
    const messages = await chat.listMessages({
      conversation,
      userId: req.user._id,
      before: req.query.before,
      limit: req.query.limit
    });
    await chat.markRead(conversation._id, req.user._id);
    res.json({ conversation: await chat.decorate(conversation, req.user._id), messages });
  } catch (error) {
    res.status(500).json({ error: '获取消息失败' });
  }
});

router.post('/conversations/:id/read', async (req, res) => {
  try {
    const conversation = await chat.getAccessibleConversation(
      req.params.id,
      req.user._id,
      req.schoolId
    );
    if (!conversation) {
      return res.status(404).json({ error: '会话不存在', code: 'NOT_FOUND' });
    }
    await chat.markRead(conversation._id, req.user._id);
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ error: '标记已读失败' });
  }
});

router.post('/conversations/:id/messages', async (req, res) => {
  try {
    const conversation = await chat.getAccessibleConversation(
      req.params.id,
      req.user._id,
      req.schoolId
    );
    if (!conversation) {
      return res.status(404).json({ error: '会话不存在', code: 'NOT_FOUND' });
    }
    const payload = await chat.sendMessage({
      conversation,
      user: req.user,
      content: req.body && req.body.content,
      io: req.app.get('io')
    });
    res.json(payload);
  } catch (error) {
    if (error.code === 'EMPTY_MESSAGE') {
      return res.status(400).json({ error: '消息不能为空', code: error.code });
    }
    if (error.code === 'NOT_FRIENDS') {
      return res.status(403).json({ error: '仅好友之间可以发送私聊', code: error.code });
    }
    res.status(500).json({ error: '发送失败' });
  }
});

module.exports = router;
