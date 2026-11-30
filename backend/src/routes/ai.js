// AI 相关接口：状态、内容生成、内容入库、角色对话、拍照认地标。
// 设计原则：生成类接口永不因模型故障返回 500，统一降级并由 warning 告知前端。
const express = require('express');
const Treasure = require('../models/Treasure');
const { auth, requireAdmin } = require('../middleware/auth');
const { requireSchool, schoolScope } = require('../middleware/school');
const { createRateLimiter } = require('../utils/rateLimit');
const aiContent = require('../services/aiContent');
const { applyDraftToTreasure } = require('../services/aiApply');
const {
  MAX_TREASURES,
  createJob,
  getJob,
  snapshot,
  runSchoolGeneration
} = require('../services/schoolGeneration');
const { AIError } = require('../services/llm');

const router = express.Router();

const generateLimiter = createRateLimiter({ windowMs: 60000, max: 20, name: 'ai-generate' });
const guideLimiter = createRateLimiter({ windowMs: 60000, max: 15, name: 'ai-guide' });
const identifyLimiter = createRateLimiter({ windowMs: 60000, max: 10, name: 'ai-identify' });
const schoolJobLimiter = createRateLimiter({
  windowMs: 10 * 60000,
  max: 2,
  name: 'ai-school-job'
});
const MAX_IMAGE_LENGTH = 1.5 * 1024 * 1024;

function guard(limiter) {
  return async (req, res, next) => {
    try {
      const key = String(req.user._id);
      if (!(await limiter(key))) {
        return res.status(429).json({ error: '操作太频繁，请稍后再试', code: 'RATE_LIMITED' });
      }
      next();
    } catch (err) {
      next(err);
    }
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

// 采纳草稿：写回故事碎片，并用 AI 任务替换旧 AI 任务（人工任务保留）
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

    const result = await applyDraftToTreasure(treasure, checked.draft);
    res.json({
      treasure: result.treasure,
      tasks: result.tasks,
      replaced: result.replaced,
      created: result.created
    });
  } catch (error) {
    console.error('AI apply failed:', error.code || error.message);
    res.status(500).json({ error: '入库失败', code: error.code || 'AI_ERROR' });
  }
});

// 整校批量生成：返回 jobId，进度通过 SSE 推送
router.post('/generate-school', auth, requireAdmin, requireSchool, async (req, res) => {
  const key = String(req.user._id);
  if (!(await schoolJobLimiter(key))) {
    return res.status(429).json({ error: '整校生成过于频繁，请 10 分钟后再试', code: 'RATE_LIMITED' });
  }
  const job = createJob({
    schoolId: req.schoolId,
    userId: req.user._id,
    overwrite: Boolean(req.body && req.body.overwrite)
  });
  runSchoolGeneration(job);
  res.json({ jobId: job.id, maxTreasures: MAX_TREASURES });
});

// 整校生成进度：SSE 流，任务结束后自动关闭
router.get('/generate-school/:jobId/stream', auth, requireAdmin, (req, res) => {
  const job = getJob(req.params.jobId);
  if (!job || job.userId !== String(req.user._id)) {
    return res.status(404).json({ error: '任务不存在', code: 'NOT_FOUND' });
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  if (res.flushHeaders) res.flushHeaders();

  let closed = false;
  let timer = null;
  const push = () => {
    if (closed) return;
    const data = snapshot(job);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
    if (data.status === 'done' || data.status === 'failed') {
      closed = true;
      if (timer) clearInterval(timer);
      res.end();
    }
  };

  push();
  if (!closed) timer = setInterval(push, 500);

  req.on('close', () => {
    closed = true;
    if (timer) clearInterval(timer);
  });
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
