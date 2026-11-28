// 聊天接口：会话列表、私聊/群聊、历史消息与发送；实时消息同时走 Socket。
const express = require('express');
const mongoose = require('mongoose');
const User = require('../models/User');
const { auth } = require('../middleware/auth');
const { requireSchool } = require('../middleware/school');
const chat = require('../services/chat');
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

    const conversation = await chat.getOrCreateDirect(req.schoolId, req.user._id, other._id);
    res.json(await chat.decorate(conversation.toObject(), req.user._id));
  } catch (error) {
    res.status(500).json({ error: '创建会话失败' });
  }
});

// 可发起私聊的校内用户
router.get('/contacts', async (req, res) => {
  try {
    const users = await User.find({
      schoolId: req.schoolId,
      _id: { $ne: req.user._id }
    })
      .select('nickname points role')
      .sort({ points: -1 })
      .limit(100)
      .lean();
    res.json(users);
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
    res.status(500).json({ error: '发送失败' });
  }
});

module.exports = router;
