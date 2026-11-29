// 站内通知：按校区隔离，支持未读数与标记已读
const express = require('express');
const Notification = require('../models/Notification');
const User = require('../models/User');
const { auth, requireAdmin } = require('../middleware/auth');
const { requireSchool } = require('../middleware/school');
const { schoolRoom } = require('../utils/realtime');
const router = express.Router();

function serialize(item, userId) {
  const readBy = Array.isArray(item.readBy) ? item.readBy.map(String) : [];
  return {
    _id: item._id,
    title: item.title,
    content: item.content || '',
    type: item.type,
    link: item.link || '',
    createdAt: item.createdAt,
    read: readBy.includes(userId)
  };
}

// 可见范围：全校广播 + 发给本人的个人提醒
function visibleFilter(req) {
  return {
    schoolId: req.schoolId,
    $or: [{ toId: null }, { toId: req.user._id }]
  };
}

// 本人可见通知（含未读数）
router.get('/', auth, requireSchool, async (req, res) => {
  try {
    const userId = String(req.user._id);
    const filter = visibleFilter(req);
    const [items, unreadCount] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1 }).limit(50).lean(),
      Notification.countDocuments({ ...filter, readBy: { $ne: req.user._id } })
    ]);
    res.json({ items: items.map((item) => serialize(item, userId)), unreadCount });
  } catch (error) {
    res.status(500).json({ error: '获取通知失败' });
  }
});

// 全部标记已读
router.post('/read-all', auth, requireSchool, async (req, res) => {
  try {
    await Notification.updateMany(
      { ...visibleFilter(req), readBy: { $ne: req.user._id } },
      { $addToSet: { readBy: req.user._id } }
    );
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ error: '操作失败' });
  }
});

// 标记单条已读
router.post('/:id/read', auth, requireSchool, async (req, res) => {
  try {
    const item = await Notification.findOneAndUpdate(
      { _id: req.params.id, ...visibleFilter(req) },
      { $addToSet: { readBy: req.user._id } },
      { new: true }
    );
    if (!item) return res.status(404).json({ error: '通知不存在', code: 'NOT_FOUND' });
    res.json({ read: true });
  } catch (error) {
    res.status(400).json({ error: '操作失败', code: 'INVALID_ID' });
  }
});

// 管理员：已发布通知列表（含已读人数；不含个人提醒）
router.get('/admin', auth, requireAdmin, requireSchool, async (req, res) => {
  try {
    const [items, totalUsers] = await Promise.all([
      Notification.find({ schoolId: req.schoolId, toId: null })
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
      User.countDocuments({ schoolId: req.schoolId })
    ]);
    res.json({
      totalUsers,
      items: items.map((item) => ({
        _id: item._id,
        title: item.title,
        content: item.content || '',
        type: item.type,
        link: item.link || '',
        createdAt: item.createdAt,
        readCount: Array.isArray(item.readBy) ? item.readBy.length : 0
      }))
    });
  } catch (error) {
    res.status(500).json({ error: '获取通知列表失败' });
  }
});

// 管理员发布本校通知
router.post('/', auth, requireAdmin, requireSchool, async (req, res) => {
  try {
    const body = req.body || {};
    const title = String(body.title || '').trim().slice(0, 60);
    if (!title) return res.status(400).json({ error: '请填写通知标题', code: 'INVALID_TITLE' });

    const item = await Notification.create({
      schoolId: req.schoolId,
      title,
      content: String(body.content || '').slice(0, 500),
      type: body.type === 'activity' ? 'activity' : 'system',
      link: String(body.link || '').slice(0, 200),
      createdBy: req.user._id
    });

    // 在线用户即时收到通知，无需等待轮询
    const io = req.app.get('io');
    if (io) io.to(schoolRoom(req.schoolId)).emit('notification:new', serialize(item, ''));

    res.json(serialize(item, String(req.user._id)));
  } catch (error) {
    res.status(500).json({ error: '发布通知失败' });
  }
});

// 管理员删除通知
router.delete('/:id', auth, requireAdmin, requireSchool, async (req, res) => {
  try {
    const item = await Notification.findOneAndDelete({
      _id: req.params.id,
      schoolId: req.schoolId,
      toId: null
    });
    if (!item) return res.status(404).json({ error: '通知不存在', code: 'NOT_FOUND' });
    res.json({ message: '删除成功' });
  } catch (error) {
    res.status(400).json({ error: '删除失败', code: 'INVALID_ID' });
  }
});

module.exports = router;
