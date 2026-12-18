const express = require('express');
const Task = require('../models/Task');
const User = require('../models/User');
const Treasure = require('../models/Treasure');
const Activity = require('../models/Activity');
const EventLog = require('../models/EventLog');
const { evaluateAchievements } = require('../utils/achievements');
const { auth, optionalAuth, isAdminUser, requireAdmin } = require('../middleware/auth');
const { requireSchool, schoolScope } = require('../middleware/school');
const { isExactAnswer, isAnswerCorrect } = require('../services/answerMatch');
const { judgeAnswer } = require('../services/aiContent');
const { getActiveActivity } = require('../services/activity');
const { rewardFor } = require('../services/activityReward');
const { emitLeaderboardUpdate } = require('../utils/realtime');
const { cached, invalidate, DEFAULT_TTL } = require('../services/responseCache');
const { isActivityLive, addPoints: addActivityPoints } = require('../services/activityPoints');
const router = express.Router();

const isAdmin = (req) => isAdminUser(req.user);
const LIST_CACHE_TTL = DEFAULT_TTL;
const TASK_CACHE_PREFIX = 'tasks:';

// 判题分流：选择题走确定性匹配；填空/发现题走 LLM 语义判题（失败自动回退规则）
async function evaluateAnswer(task, answer) {
  const hasOptions = Array.isArray(task.options) && task.options.length > 0;
  if (hasOptions) {
    return { correct: isExactAnswer(task.answer, answer), feedback: '', judgedBy: 'rule' };
  }
  if (task.aiGraded === false) {
    return { correct: isAnswerCorrect(task.answer, answer), feedback: '', judgedBy: 'rule' };
  }
  return judgeAnswer({ task, answer });
}

// 埋点失败不影响答题主流程
function logAnswer({ task, user, correct, points, activityId }) {
  EventLog.create({
    type: 'answer',
    userId: user._id,
    schoolId: task.schoolId || null,
    activityId: activityId || null,
    taskId: task._id,
    correct,
    points
  }).catch((err) => console.warn('[eventlog] answer 写入失败:', err.message));
}

router.get('/', optionalAuth, async (req, res) => {
  try {
    const load = () => {
      const query = Task.find({ isActive: true, ...schoolScope(req) }).populate('treasure');
      // 普通用户不返回答案，避免直接查看正确答案
      if (!isAdmin(req)) query.select('-answer');
      return query;
    };
    // 普通用户的任务内容与个人进度无关，走短缓存；管理员保持实时
    const rows = isAdmin(req)
      ? await load()
      : await cached(`tasks:${req.schoolId || 'default'}`, LIST_CACHE_TTL, load);
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: '获取任务失败' });
  }
});

router.get('/treasure/:treasureId', optionalAuth, async (req, res) => {
  try {
    const load = () => {
      const query = Task.find({
        treasure: req.params.treasureId,
        isActive: true,
        ...schoolScope(req)
      });
      if (!isAdmin(req)) query.select('-answer');
      return query;
    };
    const rows = isAdmin(req)
      ? await load()
      : await cached(
          `tasks:${req.schoolId || 'default'}:${req.params.treasureId}`,
          LIST_CACHE_TTL,
          load
        );
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: '获取任务失败' });
  }
});

router.post('/:id/answer', auth, async (req, res) => {
  try {
    const { answer } = req.body || {};
    if (answer === undefined || answer === null || String(answer).trim() === '') {
      return res.status(400).json({ error: '请输入答案', code: 'ANSWER_REQUIRED' });
    }

    const task = await Task.findOne({ _id: req.params.id, ...schoolScope(req) });
    if (!task || !task.isActive) {
      return res.status(404).json({ error: '任务不存在', code: 'NOT_FOUND' });
    }

    const activity = await getActiveActivity(task.schoolId || req.schoolId);
    const reward = await rewardFor({
      user: req.user,
      activity,
      treasureId: task.treasure,
      basePoints: task.rewardPoints
    });

    const verdict = await evaluateAnswer(task, answer);
    if (!verdict.correct) {
      logAnswer({ task, user: req.user, correct: false, points: 0 });
      return res.json({
        correct: false,
        rewardPoints: 0,
        multiplier: reward.multiplier,
        bonus: reward.bonus,
        newAchievements: [],
        feedback: verdict.feedback || '',
        judgedBy: verdict.judgedBy || 'rule'
      });
    }

    // 限时活动宝藏：答题奖励计入活动限时积分，活动结束后不可提交
    const taskTreasure = task.treasure
      ? await Treasure.findById(task.treasure).select('activityId').lean()
      : null;
    const taskActivity =
      taskTreasure && taskTreasure.activityId ? await Activity.findById(taskTreasure.activityId) : null;
    if (taskTreasure && taskTreasure.activityId && !isActivityLive(taskActivity)) {
      return res.status(400).json({ error: '该活动已结束，限时任务不可提交', code: 'ACTIVITY_ENDED' });
    }
    // 只有限时积分活动的宝藏才产出活动积分，普通积分活动仍计入全局积分
    const limitedActivity = taskActivity && taskActivity.pointMode === 'limited' ? taskActivity : null;

    const awardedPointsBase = req.isVisitor ? 0 : reward.points;
    // 限时任务不增加全局积分，改发活动积分
    const awardedPoints = limitedActivity ? 0 : awardedPointsBase;

    // 原子领取：避免重复提交/并发请求导致重复加分
    const updatedUser = await User.findOneAndUpdate(
      { _id: req.user._id, completedTasks: { $ne: task._id } },
      { $addToSet: { completedTasks: task._id }, $inc: { points: awardedPoints } },
      { new: true }
    );
    if (!updatedUser) {
      return res.status(400).json({ error: '已经完成过此任务', code: 'ALREADY_COMPLETED' });
    }

    const totalTreasures = await Treasure.countDocuments({
      isActive: true,
      ...schoolScope(req)
    });
    // 限时任务发放活动积分（不写全局积分）
    let activityAwardedPoints = 0;
    let activityPointsBalance = null;
    if (limitedActivity) {
      activityAwardedPoints = awardedPointsBase;
      activityPointsBalance =
        activityAwardedPoints > 0
          ? await addActivityPoints({
              activityId: limitedActivity._id,
              userId: req.user._id,
              schoolId: task.schoolId || req.schoolId,
              points: activityAwardedPoints
            })
          : 0;
    }
    const newAchievements = evaluateAchievements(updatedUser, {
      totalTreasures,
      activity: reward.activityId ? activity : null
    });
    if (newAchievements.length > 0) await updatedUser.save();

    logAnswer({
      task,
      user: req.user,
      correct: true,
      points: limitedActivity ? activityAwardedPoints : awardedPoints,
      activityId: limitedActivity ? limitedActivity._id : reward.activityId
    });

    const io = req.app.get('io');
    emitLeaderboardUpdate(io, req.schoolId);

    res.json({
      correct: true,
      rewardPoints: awardedPoints,
      activityId: limitedActivity ? limitedActivity._id : null,
      activityPoints: activityAwardedPoints,
      activityPointsBalance,
      multiplier: reward.multiplier,
      bonus: reward.bonus,
      points: updatedUser.points,
      newAchievements,
      feedback: verdict.feedback || '',
      judgedBy: verdict.judgedBy || 'rule',
      explanation: task.explanation || ''
    });
  } catch (error) {
    console.error('Error:', error);
    res.status(500).json({ error: '提交答案失败' });
  }
});

router.post('/', auth, requireAdmin, requireSchool, async (req, res) => {
  try {
    const body = req.body || {};
    const treasure = await Treasure.findOne({
      _id: body.treasure,
      ...schoolScope(req)
    }).select('schoolId');
    if (!treasure) {
      return res.status(404).json({ error: '关联宝藏不存在', code: 'TREASURE_NOT_FOUND' });
    }

    const task = new Task({ ...body, schoolId: treasure.schoolId || req.schoolId });
    await task.save();
    invalidate(TASK_CACHE_PREFIX);
    res.json(task);
  } catch (error) {
    res.status(500).json({ error: '创建任务失败' });
  }
});

router.put('/:id', auth, requireAdmin, async (req, res) => {
  try {
    const task = await Task.findOne({ _id: req.params.id, ...schoolScope(req) });
    if (!task) return res.status(404).json({ error: '任务不存在', code: 'NOT_FOUND' });

    const body = { ...(req.body || {}) };
    delete body.schoolId;

    // 更换关联宝藏时，校区跟随新宝藏
    if (body.treasure && String(body.treasure) !== String(task.treasure)) {
      const treasure = await Treasure.findOne({
        _id: body.treasure,
        ...schoolScope(req)
      }).select('schoolId');
      if (!treasure) {
        return res.status(404).json({ error: '关联宝藏不存在', code: 'TREASURE_NOT_FOUND' });
      }
      task.schoolId = treasure.schoolId || req.schoolId;
    }

    Object.assign(task, body);
    await task.save();
    invalidate(TASK_CACHE_PREFIX);
    res.json(task);
  } catch (error) {
    res.status(500).json({ error: '更新任务失败' });
  }
});

router.delete('/:id', auth, requireAdmin, async (req, res) => {
  try {
    const task = await Task.findOneAndDelete({
      _id: req.params.id,
      ...schoolScope(req)
    });
    if (!task) return res.status(404).json({ error: '任务不存在', code: 'NOT_FOUND' });
    invalidate(TASK_CACHE_PREFIX);
    res.json({ message: '删除成功' });
  } catch (error) {
    res.status(500).json({ error: '删除任务失败' });
  }
});

module.exports = router;
