const express = require('express');
const mongoose = require('mongoose');
const Chapter = require('../models/Chapter');
const Treasure = require('../models/Treasure');
const { auth, optionalAuth, requireAdmin } = require('../middleware/auth');
const { requireSchool, schoolScope } = require('../middleware/school');
const { buildTimeline, normalizeChapterPayload } = require('../services/chapter');
const router = express.Router();

async function assertTreasuresInSchool(ids, schoolId) {
  if (!ids.length) return true;
  const count = await Treasure.countDocuments({ _id: { $in: ids }, schoolId });
  return count === ids.length;
}

// 玩家视角：当前校区的启用章节 + 个人进度与解锁状态
router.get('/', optionalAuth, requireSchool, async (req, res) => {
  try {
    const chapters = await Chapter.find({ schoolId: req.schoolId, isActive: true })
      .sort({ order: 1, createdAt: 1 })
      .lean();
    const unlocked = req.user ? req.user.unlockedTreasures : [];
    res.json(buildTimeline(chapters, unlocked));
  } catch (error) {
    res.status(500).json({ error: '获取章节失败' });
  }
});

// 管理员视角：包含停用章节，用于后台编辑
router.get('/manage', auth, requireAdmin, requireSchool, async (req, res) => {
  try {
    const chapters = await Chapter.find({ schoolId: req.schoolId })
      .sort({ order: 1, createdAt: 1 })
      .lean();
    res.json(chapters);
  } catch (error) {
    res.status(500).json({ error: '获取章节失败' });
  }
});

router.post('/', auth, requireAdmin, requireSchool, async (req, res) => {
  try {
    const result = normalizeChapterPayload(req.body);
    if (!result.ok) return res.status(400).json({ error: result.message, code: result.code });

    if (!(await assertTreasuresInSchool(result.value.treasureIds, req.schoolId))) {
      return res.status(400).json({ error: '存在不属于本校区的宝藏', code: 'INVALID_TREASURE' });
    }
    if (result.value.requiredChapterId) {
      const required = await Chapter.findOne({
        _id: result.value.requiredChapterId,
        ...schoolScope(req)
      });
      if (!required) {
        return res.status(400).json({ error: '前置章节不存在', code: 'INVALID_REQUIRED' });
      }
    }

    const chapter = await Chapter.create({ ...result.value, schoolId: req.schoolId });
    res.json(chapter);
  } catch (error) {
    res.status(500).json({ error: '创建章节失败' });
  }
});

router.put('/:id', auth, requireAdmin, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: '章节参数不合法', code: 'INVALID_CHAPTER' });
    }
    const chapter = await Chapter.findOne({ _id: req.params.id, ...schoolScope(req) });
    if (!chapter) return res.status(404).json({ error: '章节不存在', code: 'NOT_FOUND' });

    const result = normalizeChapterPayload(req.body);
    if (!result.ok) return res.status(400).json({ error: result.message, code: result.code });

    const schoolId = chapter.schoolId || req.schoolId;
    if (!(await assertTreasuresInSchool(result.value.treasureIds, schoolId))) {
      return res.status(400).json({ error: '存在不属于本校区的宝藏', code: 'INVALID_TREASURE' });
    }
    if (result.value.requiredChapterId) {
      if (String(result.value.requiredChapterId) === String(chapter._id)) {
        return res.status(400).json({ error: '前置章节不能是自己', code: 'INVALID_REQUIRED' });
      }
      const required = await Chapter.findOne({
        _id: result.value.requiredChapterId,
        schoolId
      });
      if (!required) {
        return res.status(400).json({ error: '前置章节不存在', code: 'INVALID_REQUIRED' });
      }
    }

    Object.assign(chapter, result.value);
    await chapter.save();
    res.json(chapter);
  } catch (error) {
    res.status(500).json({ error: '更新章节失败' });
  }
});

router.delete('/:id', auth, requireAdmin, async (req, res) => {
  try {
    const chapter = await Chapter.findOneAndDelete({
      _id: req.params.id,
      ...schoolScope(req)
    });
    if (!chapter) return res.status(404).json({ error: '章节不存在', code: 'NOT_FOUND' });

    // 解除后续章节对它的依赖，避免整条主线被锁死
    await Chapter.updateMany(
      { requiredChapterId: chapter._id },
      { $set: { requiredChapterId: null } }
    );
    res.json({ message: '删除成功' });
  } catch (error) {
    res.status(500).json({ error: '删除章节失败' });
  }
});

module.exports = router;
