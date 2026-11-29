// 宝藏点回忆照片：按校区与宝藏点隔离，仅本人可删除
const express = require('express');
const mongoose = require('mongoose');
const Memory = require('../models/Memory');
const Treasure = require('../models/Treasure');
const { auth } = require('../middleware/auth');
const { requireSchool } = require('../middleware/school');
const { saveDataUrl } = require('../services/assetStore');
const router = express.Router();

const MAX_IMAGE_CHARS = 7 * 1024 * 1024; // DataURL 字符上限，约 5MB 原图

function serialize(row, userId) {
  return {
    _id: row._id,
    image: row.image,
    caption: row.caption || '',
    createdAt: row.createdAt,
    user: row.userId && row.userId.nickname ? { _id: row.userId._id, nickname: row.userId.nickname } : null,
    mine: String(row.userId && (row.userId._id || row.userId)) === String(userId)
  };
}

router.get('/', auth, requireSchool, async (req, res) => {
  try {
    const { treasureId } = req.query;
    if (!mongoose.isValidObjectId(treasureId)) {
      return res.status(400).json({ error: '宝藏参数不合法', code: 'INVALID_TREASURE' });
    }
    // 回忆属于个人隐私：只返回当前用户自己上传的照片
    const rows = await Memory.find({ schoolId: req.schoolId, treasureId, userId: req.user._id })
      .sort({ createdAt: -1 })
      .limit(60)
      .lean();
    res.json(rows.map((row) => serialize(row, req.user._id)));
  } catch (error) {
    res.status(500).json({ error: '获取回忆照片失败' });
  }
});

router.post('/', auth, requireSchool, async (req, res) => {
  try {
    const body = req.body || {};
    if (!mongoose.isValidObjectId(body.treasureId)) {
      return res.status(400).json({ error: '宝藏参数不合法', code: 'INVALID_TREASURE' });
    }
    const image = String(body.image || '');
    if (!image.startsWith('data:image/')) {
      return res.status(400).json({ error: '请选择图片文件', code: 'INVALID_IMAGE' });
    }
    if (image.length > MAX_IMAGE_CHARS) {
      return res.status(400).json({ error: '图片过大，请压缩后重试', code: 'IMAGE_TOO_LARGE' });
    }
    const treasure = await Treasure.findOne({
      _id: body.treasureId,
      schoolId: req.schoolId,
      isActive: true
    }).select('_id name');
    if (!treasure) {
      return res.status(404).json({ error: '宝藏点不存在', code: 'NOT_FOUND' });
    }

    const url = await saveDataUrl(image, { dir: 'memories', prefix: '/uploads/memories' });
    if (!url) {
      return res.status(400).json({ error: '图片格式不支持', code: 'INVALID_IMAGE' });
    }

    const row = await Memory.create({
      schoolId: req.schoolId,
      userId: req.user._id,
      treasureId: treasure._id,
      image: url,
      caption: String(body.caption || '').trim().slice(0, 100)
    });
    res.json(serialize({ ...row.toObject(), userId: { _id: req.user._id, nickname: req.user.nickname } }, req.user._id));
  } catch (error) {
    res.status(500).json({ error: '保存回忆失败' });
  }
});

router.delete('/:id', auth, requireSchool, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: '照片参数不合法', code: 'INVALID_ID' });
    }
    const row = await Memory.findOneAndDelete({
      _id: req.params.id,
      schoolId: req.schoolId,
      userId: req.user._id
    });
    if (!row) return res.status(404).json({ error: '照片不存在或无权删除', code: 'NOT_FOUND' });
    res.json({ message: '已删除' });
  } catch (error) {
    res.status(500).json({ error: '删除失败' });
  }
});

module.exports = router;
