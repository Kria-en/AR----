// 整校内容生成：内存 job + 串行调用现有 AI 生成/入库，通过 SSE 输出进度。
const Treasure = require('../models/Treasure');
const Task = require('../models/Task');
const aiContent = require('./aiContent');
const { applyDraftToTreasure } = require('./aiApply');

const MAX_TREASURES = 50;
const JOB_TTL = 30 * 60 * 1000;
const jobs = new Map();

function cleanupLater(jobId) {
  const timer = setTimeout(() => jobs.delete(jobId), JOB_TTL);
  if (timer.unref) timer.unref();
}

function createJob({ schoolId, userId, overwrite }) {
  const job = {
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
    schoolId: String(schoolId),
    userId: String(userId),
    overwrite: Boolean(overwrite),
    status: 'queued',
    total: 0,
    done: 0,
    current: '',
    results: [],
    error: '',
    createdAt: Date.now(),
    finishedAt: null
  };
  jobs.set(job.id, job);
  cleanupLater(job.id);
  return job;
}

function getJob(jobId) {
  return jobs.get(String(jobId)) || null;
}

function snapshot(job) {
  return {
    id: job.id,
    status: job.status,
    total: job.total,
    done: job.done,
    current: job.current,
    results: job.results,
    error: job.error,
    createdAt: job.createdAt,
    finishedAt: job.finishedAt
  };
}

async function runSchoolGeneration(job) {
  try {
    job.status = 'running';
    const treasures = await Treasure.find({ schoolId: job.schoolId, isActive: true })
      .sort({ createdAt: 1 })
      .limit(MAX_TREASURES);
    job.total = treasures.length;

    if (treasures.length === 0) {
      job.status = 'done';
      job.finishedAt = Date.now();
      return;
    }

    const treasureIds = treasures.map((item) => item._id);
    const counts = await Task.aggregate([
      { $match: { treasure: { $in: treasureIds }, source: 'ai' } },
      { $group: { _id: '$treasure', count: { $sum: 1 } } }
    ]);
    const countMap = new Map(counts.map((row) => [String(row._id), row.count]));

    for (const treasure of treasures) {
      const item = {
        treasureId: String(treasure._id),
        name: treasure.name,
        status: 'pending',
        reason: '',
        provider: '',
        created: 0
      };
      job.current = treasure.name;

      if (!job.overwrite && (countMap.get(String(treasure._id)) || 0) >= 3) {
        item.status = 'skipped';
        item.reason = '已有 AI 内容';
        job.results.push(item);
        job.done += 1;
        continue;
      }

      try {
        const generated = await aiContent.generateDraft(treasure);
        const checked = aiContent.validateDraft(generated.draft);
        if (!checked.ok) throw new Error(checked.errors.join('；'));
        const applied = await applyDraftToTreasure(treasure, checked.draft);
        item.status = 'success';
        item.provider = generated.provider;
        item.created = applied.created;
        if (generated.warning) item.reason = generated.warning;
      } catch (error) {
        item.status = 'failed';
        item.reason = String(error && error.message ? error.message : '生成失败').slice(0, 120);
      }

      job.results.push(item);
      job.done += 1;
    }

    job.current = '';
    job.status = 'done';
    job.finishedAt = Date.now();
  } catch (error) {
    job.current = '';
    job.status = 'failed';
    job.error = String(error && error.message ? error.message : '整校生成失败').slice(0, 120);
    job.finishedAt = Date.now();
  }
}

module.exports = {
  MAX_TREASURES,
  createJob,
  getJob,
  snapshot,
  runSchoolGeneration
};
