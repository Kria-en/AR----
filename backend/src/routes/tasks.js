const express = require('express');
const Task = require('../models/Task');
const User = require('../models/User');
const Treasure = require('../models/Treasure');
const { evaluateAchievements } = require('../utils/achievements');
const { auth, optionalAuth, isAdminUser, requireAdmin } = require('../middleware/auth');
const { isExactAnswer, isAnswerCorrect } = require('../services/answerMatch');
const { judgeAnswer } = require('../services/aiContent');
const router = express.Router();

const isAdmin = (req) => isAdminUser(req.user);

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

router.get('/', optionalAuth, async (req, res) => {
  try {
    const query = Task.find({ isActive: true }).populate('treasure');
    // 普通用户不返回答案，避免直接查看正确答案
    if (!isAdmin(req)) query.select('-answer');
    res.json(await query);
  } catch (error) {
    res.status(500).json({ error: '获取任务失败' });
  }
});

router.get('/treasure/:treasureId', optionalAuth, async (req, res) => {
  try {
    const query = Task.find({ treasure: req.params.treasureId, isActive: true });
    if (!isAdmin(req)) query.select('-answer');
    res.json(await query);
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

    const task = await Task.findById(req.params.id);
    if (!task || !task.isActive) {
      return res.status(404).json({ error: '任务不存在', code: 'NOT_FOUND' });
    }

    const verdict = await evaluateAnswer(task, answer);
    if (!verdict.correct) {
      return res.json({
        correct: false,
        rewardPoints: 0,
        newAchievements: [],
        feedback: verdict.feedback || '',
        judgedBy: verdict.judgedBy || 'rule'
      });
    }

    // 原子领取：避免重复提交/并发请求导致重复加分
    const updatedUser = await User.findOneAndUpdate(
      { _id: req.user._id, completedTasks: { $ne: task._id } },
      { $addToSet: { completedTasks: task._id }, $inc: { points: task.rewardPoints } },
      { new: true }
    );
    if (!updatedUser) {
      return res.status(400).json({ error: '已经完成过此任务', code: 'ALREADY_COMPLETED' });
    }

    const totalTreasures = await Treasure.countDocuments({ isActive: true });
    const newAchievements = evaluateAchievements(updatedUser, { totalTreasures });
    if (newAchievements.length > 0) await updatedUser.save();

    const io = req.app.get('io');
    if (io) io.emit('leaderboard:update');

    res.json({
      correct: true,
      rewardPoints: task.rewardPoints,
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

router.post('/', auth, requireAdmin, async (req, res) => {
  try {
    const task = new Task(req.body);
    await task.save();
    res.json(task);
  } catch (error) {
    res.status(500).json({ error: '创建任务失败' });
  }
});

router.put('/:id', auth, requireAdmin, async (req, res) => {
  try {
    const task = await Task.findByIdAndUpdate(
      req.params.id,
      req.body,
      { new: true }
    );
    if (!task) return res.status(404).json({ error: '任务不存在' });
    res.json(task);
  } catch (error) {
    res.status(500).json({ error: '更新任务失败' });
  }
});

router.delete('/:id', auth, requireAdmin, async (req, res) => {
  try {
    const task = await Task.findByIdAndDelete(req.params.id);
    if (!task) return res.status(404).json({ error: '任务不存在' });
    res.json({ message: '删除成功' });
  } catch (error) {
    res.status(500).json({ error: '删除任务失败' });
  }
});

module.exports = router;
