// 站内通知：按校区隔离，支持未读数与标记已读
const express = require('express');
const Notification = require('../models/Notification');
const { auth, requireAdmin } = require('../middleware/auth');
const { requireSchool } = require('../middleware/school');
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

// 本人可见通知（含未读数）
router.get('/', auth, requireSchool, async (req, res) => {
  try {
    const userId = String(req.user._id);
    const [items, unreadCount] = await Promise.all([
      Notification.find({ schoolId: req.schoolId })
        .sort({ createdAt: -1 })
        .limit(50)
        .lean(),
      Notification.countDocuments({ schoolId: req.schoolId, readBy: { $ne: req.user._id } })
    ]);
    res.json({ items: items.map((item) => serialize(item, userId)), unreadCount });
  } catch (error) {
    res.status(500).json({ error: '获取通知失败' });
  }
});

// 标记单条已读
router.post('/:id/read', auth, requireSchool, async (req, res) => {
  try {
    const item = await Notification.findOneAndUpdate(
      { _id: req.params.id, schoolId: req.schoolId },
      { $addToSet: { readBy: req.user._id } },
      { new: true }
    );
    if (!item) return res.status(404).json({ error: '通知不存在', code: 'NOT_FOUND' });
    res.json({ read: true });
  } catch (error) {
    res.status(400).json({ error: '操作失败', code: 'INVALID_ID' });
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
    res.json(serialize(item, String(req.user._id)));
  } catch (error) {
    res.status(500).json({ error: '发布通知失败' });
  }
});

module.exports = router;
