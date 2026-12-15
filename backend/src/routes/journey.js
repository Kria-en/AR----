const express = require('express');
const User = require('../models/User');
const { auth } = require('../middleware/auth');
const {
  JOURNEY,
  buildJourneyState,
  answerJourneyStep,
  findStation,
  findStep,
  unlockedStations,
  toStepSet,
  landmarkKey,
  completionKey,
  landmarkMockEnabled
} = require('../services/journey');
const { hintForJourneyStep } = require('../services/journeyHint');
const { createRateLimiter } = require('../utils/rateLimit');
const router = express.Router();

const BASE = '/jxau-first-stop';
const hintLimiter = createRateLimiter({ windowMs: 60000, max: 30 });

function stateFor(journeySteps) {
  return buildJourneyState(JOURNEY, journeySteps);
}

// 路线首页 + 站点数据：答案字段已剔除，未完成步骤不下发解析
router.get(BASE, auth, (req, res) => {
  res.json(stateFor(req.user.journeySteps));
});

// 提交站点任务答案：答错可重试；答对以 $addToSet 落库，重复提交不会重复盖章
router.post(`${BASE}/answer`, auth, async (req, res) => {
  try {
    const { stationId, stepId, answer } = req.body || {};
    const result = answerJourneyStep({
      journey: JOURNEY,
      stationId,
      stepId,
      answer,
      journeySteps: req.user.journeySteps
    });

    if (!result.ok) {
      const statusMap = {
        STATION_NOT_FOUND: 404,
        STEP_NOT_FOUND: 404,
        STATION_LOCKED: 403,
        ANSWER_REQUIRED: 400
      };
      const messageMap = {
        STATION_NOT_FOUND: '站点不存在',
        STEP_NOT_FOUND: '任务步骤不存在',
        STATION_LOCKED: '请先完成上一站任务',
        ANSWER_REQUIRED: '请选择一个答案'
      };
      return res.status(statusMap[result.code] || 400).json({
        error: messageMap[result.code] || '提交失败',
        code: result.code
      });
    }

    if (!result.correct) {
      return res.json({
        correct: false,
        stationId: result.station.id,
        stepId: result.step.id,
        feedback: result.feedback,
        hint: result.hint,
        journey: stateFor(req.user.journeySteps)
      });
    }

    const updated = await User.findByIdAndUpdate(
      req.user._id,
      { $addToSet: { journeySteps: result.key } },
      { new: true, projection: { journeySteps: 1 } }
    );

    // 首次通关时记录一次真实通关时间，重申提交不会覆盖
    let steps = updated ? updated.journeySteps : req.user.journeySteps;
    const nextState = stateFor(steps);
    if (nextState.progress.completed && !nextState.progress.completedAt) {
      const stamped = await User.findByIdAndUpdate(
        req.user._id,
        { $addToSet: { journeySteps: completionKey(JOURNEY.id, new Date().toISOString()) } },
        { new: true, projection: { journeySteps: 1 } }
      );
      if (stamped) steps = stamped.journeySteps;
    }

    res.json({
      correct: true,
      stationId: result.station.id,
      stepId: result.step.id,
      alreadyStamped: result.alreadyStamped,
      justStamped: result.justStamped,
      stationCompleted: result.stationCompleted,
      explanation: result.explanation,
      sources: result.sources,
      journey: stateFor(steps)
    });
  } catch (error) {
    console.error('journey answer error:', error);
    res.status(500).json({ error: '提交答案失败' });
  }
});

// 分级提示：现场模式优先 AI，远程试玩与异常场景回退预置提示
router.post(`${BASE}/hint`, auth, async (req, res) => {
  try {
    const key = String(req.user._id);
    if (!hintLimiter(key)) {
      return res.status(429).json({ error: '问得太频繁了，稍后再试', code: 'RATE_LIMITED' });
    }

    const { stationId, stepId, level, mode } = req.body || {};
    const station = findStation(JOURNEY, stationId);
    if (!station) return res.status(404).json({ error: '站点不存在', code: 'STATION_NOT_FOUND' });

    const step = findStep(station, stepId);
    if (!step) return res.status(404).json({ error: '任务步骤不存在', code: 'STEP_NOT_FOUND' });

    const keys = toStepSet(req.user.journeySteps);
    const index = JOURNEY.stations.indexOf(station);
    const unlocked = unlockedStations(JOURNEY, keys)[index];
    if (!unlocked) {
      return res.status(403).json({ error: '请先完成上一站任务', code: 'STATION_LOCKED' });
    }

    const result = await hintForJourneyStep({
      journey: JOURNEY,
      station,
      step,
      level,
      mode
    });

    if (!result.ok) {
      if (result.code === 'INVALID_LEVEL') {
        return res.status(400).json({ error: '提示等级只能是 1 或 2', code: 'INVALID_LEVEL' });
      }
      return res.status(404).json({ error: '本站暂未配置提示', code: 'HINT_NOT_FOUND' });
    }

    res.json(result);
  } catch (error) {
    console.error('journey hint error:', error);
    res.status(500).json({ error: '获取提示失败' });
  }
});

// 完成地标识别事件：source=ar 时由现场 AR 识别成功后调用；
// 开发环境仍保留 source=mock 的模拟入口，方便无摄像头调试。
router.post(`${BASE}/landmark`, auth, async (req, res) => {
  try {
    const source = String((req.body && req.body.source) || 'mock');
    if (source !== 'ar' && !landmarkMockEnabled()) {
      return res.status(403).json({
        error: '地标识别模拟仅在开发环境可用',
        code: 'DEV_MOCK_DISABLED'
      });
    }

    const { stationId, markerId } = req.body || {};
    const station = findStation(JOURNEY, stationId);
    if (!station) {
      return res.status(404).json({ error: '站点不存在', code: 'STATION_NOT_FOUND' });
    }
    if (!markerId || String(markerId) !== station.markerId) {
      return res.status(400).json({
        error: '地标标识与站点不匹配',
        code: 'MARKER_MISMATCH'
      });
    }

    // 三站必须按顺序推进，避免直接调用接口跳过前置站点
    const unlocked = unlockedStations(JOURNEY, toStepSet(req.user.journeySteps));
    const index = JOURNEY.stations.indexOf(station);
    if (!unlocked[index]) {
      return res.status(403).json({ error: '请先完成上一站任务', code: 'STATION_LOCKED' });
    }

    const key = landmarkKey(JOURNEY.id, station.id);
    const alreadyVerified = (req.user.journeySteps || []).includes(key);
    const updated = await User.findByIdAndUpdate(
      req.user._id,
      { $addToSet: { journeySteps: key } },
      { new: true, projection: { journeySteps: 1 } }
    );

    res.json({
      ok: true,
      stationId: station.id,
      markerId: station.markerId,
      landmarkVerified: true,
      alreadyVerified,
      source,
      journey: stateFor(updated ? updated.journeySteps : req.user.journeySteps)
    });
  } catch (error) {
    console.error('journey landmark error:', error);
    res.status(500).json({ error: '记录地标识别事件失败' });
  }
});

module.exports = router;
