// AI 相关接口：状态、内容生成、内容入库、角色对话、拍照认地标。
// 设计原则：生成类接口永不因模型故障返回 500，统一降级并由 warning 告知前端。
const express = require('express');
const Treasure = require('../models/Treasure');
const Task = require('../models/Task');
const { auth, requireAdmin } = require('../middleware/auth');
const { schoolScope } = require('../middleware/school');
const { createRateLimiter } = require('../utils/rateLimit');
const aiContent = require('../services/aiContent');
const { AIError } = require('../services/llm');

const router = express.Router();

const generateLimiter = createRateLimiter({ windowMs: 60000, max: 20 });
const guideLimiter = createRateLimiter({ windowMs: 60000, max: 15 });
const identifyLimiter = createRateLimiter({ windowMs: 60000, max: 10 });
const MAX_IMAGE_LENGTH = 1.5 * 1024 * 1024;

function guard(limiter) {
  return (req, res, next) => {
    const key = String(req.user._id);
    if (!limiter(key)) {
      return res.status(429).json({ error: '操作太频繁，请稍后再试', code: 'RATE_LIMITED' });
    }
    next();
  };
}

router.get('/status', auth, (req, res) => {
  res.json(aiContent.status());
});

// 生成草稿（不入库，管理员确认后再 apply）
router.post('/generate', auth, requireAdmin, guard(generateLimiter), async (req, res) => {
  try {
    const { treasureId } = req.body || {};
    if (!treasureId) return res.status(400).json({ error: '缺少 treasureId', code: 'BAD_REQUEST' });

    const treasure = await Treasure.findOne({ _id: treasureId, ...schoolScope(req) });
    if (!treasure) return res.status(404).json({ error: '宝藏不存在', code: 'NOT_FOUND' });

    const result = await aiContent.generateDraft(treasure);
    res.json({
      draft: result.draft,
      provider: result.provider,
      warning: result.warning || null,
      latencyMs: result.latencyMs || 0
    });
  } catch (error) {
    console.error('AI generate failed:', error.code || error.message);
    res.status(500).json({ error: '生成失败', code: error.code || 'AI_ERROR' });
  }
});

// 采纳草稿：写回故事/人格，并用 AI 任务替换旧 AI 任务（人工任务保留）
router.post('/apply', auth, requireAdmin, guard(generateLimiter), async (req, res) => {
  try {
    const { treasureId, draft } = req.body || {};
    if (!treasureId) return res.status(400).json({ error: '缺少 treasureId', code: 'BAD_REQUEST' });

    const treasure = await Treasure.findOne({ _id: treasureId, ...schoolScope(req) });
    if (!treasure) return res.status(404).json({ error: '宝藏不存在', code: 'NOT_FOUND' });

    const checked = aiContent.validateDraft(draft);
    if (!checked.ok) {
      return res.status(400).json({
        error: '草稿不合法',
        code: 'DRAFT_INVALID',
        details: checked.errors
      });
    }

    const { persona, storyFragment, tasks } = checked.draft;
    treasure.storyFragment = storyFragment;
    treasure.aiPersona = persona;
    await treasure.save();

    const removed = await Task.deleteMany({ treasure: treasure._id, source: 'ai' });

    const created = await Task.insertMany(
      tasks.map((task) => ({
        treasure: treasure._id,
        type: task.type,
        question: task.question,
        ...(task.options ? { options: task.options } : {}),
        answer: task.answer,
        hint: task.hint,
        explanation: task.explanation,
        rewardPoints: task.rewardPoints,
        difficulty: task.difficulty,
        source: 'ai',
        aiGraded: task.type !== 'quiz' || !task.options || task.options.length === 0,
        isActive: true
      }))
    );

    res.json({
      treasure,
      tasks: created,
      replaced: removed.deletedCount,
      created: created.length
    });
  } catch (error) {
    console.error('AI apply failed:', error.code || error.message);
    res.status(500).json({ error: '入库失败', code: error.code || 'AI_ERROR' });
  }
});

// 角色对话
router.post('/guide', auth, guard(guideLimiter), async (req, res) => {
  try {
    const { treasureId, question, history } = req.body || {};
    const text = String(question == null ? '' : question).trim().slice(0, 300);
    if (!text) return res.status(400).json({ error: '请输入问题', code: 'QUESTION_REQUIRED' });

    const treasure = await Treasure.findOne({ _id: treasureId, ...schoolScope(req) }).select(
      'name description storyFragment difficulty aiPersona'
    );
    if (!treasure) return res.status(404).json({ error: '宝藏不存在', code: 'NOT_FOUND' });

    const persona = treasure.aiPersona && treasure.aiPersona.name ? treasure.aiPersona : null;
    const safeHistory = Array.isArray(history) ? history.slice(-8) : [];

    const result = await aiContent.guideReply({
      treasure,
      persona,
      user: req.user,
      question: text,
      history: safeHistory
    });

    res.json({
      reply: result.reply,
      suggestions: result.suggestions || [],
      provider: result.provider || 'mock',
      warning: result.warning || null
    });
  } catch (error) {
    console.error('AI guide failed:', error.code || error.message);
    res.status(500).json({ error: '对话失败', code: error.code || 'AI_ERROR' });
  }
});

// 拍照认地标（可选能力）
router.post('/identify', auth, guard(identifyLimiter), async (req, res) => {
  try {
    const { image, candidates } = req.body || {};
    if (typeof image !== 'string' || !image.startsWith('data:image/')) {
      return res.status(400).json({ error: '缺少图片数据', code: 'IMAGE_REQUIRED' });
    }
    if (image.length > MAX_IMAGE_LENGTH) {
      return res.status(413).json({ error: '图片过大，请压缩后重试', code: 'IMAGE_TOO_LARGE' });
    }

    const safeCandidates = (Array.isArray(candidates) ? candidates : [])
      .slice(0, 20)
      .map((item) => ({ id: String(item.id), name: String(item.name || '') }));

    const result = await aiContent.identifyLandmark({ image, candidates: safeCandidates });
    res.json(result);
  } catch (error) {
    if (error instanceof AIError && error.code === 'VISION_DISABLED') {
      return res.status(501).json({ error: '未配置视觉模型', code: 'VISION_DISABLED' });
    }
    console.error('AI identify failed:', error.code || error.message);
    res.status(502).json({ error: 'AI 识别失败', code: error.code || 'AI_ERROR' });
  }
});

module.exports = router;
