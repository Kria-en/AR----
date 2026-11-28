// 章节进度：由「章节包含的宝藏」与「用户已解锁宝藏」求交集计算，避免新增用户字段。
const mongoose = require('mongoose');

const MAX_STORY_LENGTH = 1000;
const MAX_SUMMARY_LENGTH = 200;

function toIdSet(list) {
  return new Set((list || []).map((id) => String(id)));
}

// 单章进度：total 为章节包含的宝藏数，unlocked 为已解锁数
function chapterProgress(chapter, unlockedSet) {
  const ids = (chapter && chapter.treasureIds ? chapter.treasureIds : []).map((id) => String(id));
  const total = ids.length;
  let unlocked = 0;
  for (const id of ids) {
    if (unlockedSet.has(id)) unlocked += 1;
  }
  return {
    total,
    unlocked,
    percent: total > 0 ? Math.round((unlocked / total) * 100) : 0,
    // 空章节不算完成，避免误判为已通关
    completed: total > 0 && unlocked >= total
  };
}

// 章节时间线：附带进度与解锁状态（前置章节未完成则锁定）
function buildTimeline(chapters, unlockedIds) {
  const unlockedSet = toIdSet(unlockedIds);
  const list = Array.isArray(chapters) ? chapters : [];
  const progressMap = new Map();
  list.forEach((chapter) => {
    progressMap.set(String(chapter._id), chapterProgress(chapter, unlockedSet));
  });

  return list.map((chapter) => {
    const progress = progressMap.get(String(chapter._id));
    const requiredId = chapter.requiredChapterId ? String(chapter.requiredChapterId) : '';
    const required = requiredId ? progressMap.get(requiredId) : null;
    const locked = Boolean(requiredId) && !(required && required.completed);
    return {
      ...chapter,
      progress,
      locked
    };
  });
}

// 统计完成章节数，供成就判定使用
function countCompleted(chapters, unlockedIds) {
  const unlockedSet = toIdSet(unlockedIds);
  let completed = 0;
  for (const chapter of chapters || []) {
    if (chapterProgress(chapter, unlockedSet).completed) completed += 1;
  }
  return completed;
}

// 参数校验与清洗：返回 { ok, value | code, message }
function normalizeChapterPayload(body = {}) {
  const title = String(body.title || '').trim().slice(0, 60);
  if (!title) return { ok: false, code: 'INVALID_TITLE', message: '请填写章节标题' };

  const order = Number(body.order);
  if (!Number.isFinite(order) || order < 0 || order > 999) {
    return { ok: false, code: 'INVALID_ORDER', message: '章节顺序需在 0-999 之间' };
  }

  const rawIds = Array.isArray(body.treasureIds) ? body.treasureIds : [];
  const treasureIds = [];
  const seen = new Set();
  for (const id of rawIds) {
    if (!mongoose.isValidObjectId(id)) {
      return { ok: false, code: 'INVALID_TREASURE', message: '包含不合法的宝藏' };
    }
    const key = String(id);
    if (!seen.has(key)) {
      seen.add(key);
      treasureIds.push(id);
    }
  }

  let requiredChapterId = null;
  if (body.requiredChapterId) {
    if (!mongoose.isValidObjectId(body.requiredChapterId)) {
      return { ok: false, code: 'INVALID_REQUIRED', message: '前置章节参数不合法' };
    }
    requiredChapterId = body.requiredChapterId;
  }

  return {
    ok: true,
    value: {
      title,
      summary: String(body.summary || '').slice(0, MAX_SUMMARY_LENGTH),
      order: Math.round(order),
      treasureIds,
      coverImage: String(body.coverImage || ''),
      storyIntro: String(body.storyIntro || '').slice(0, MAX_STORY_LENGTH),
      storyOutro: String(body.storyOutro || '').slice(0, MAX_STORY_LENGTH),
      requiredChapterId,
      isActive: body.isActive === undefined ? true : Boolean(body.isActive)
    }
  };
}

module.exports = {
  chapterProgress,
  buildTimeline,
  countCompleted,
  normalizeChapterPayload
};
