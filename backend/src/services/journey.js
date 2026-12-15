// 「探索手册」进度计算：步骤以字符串键持久化在用户账户上，天然支持幂等与刷新续玩。
const { JOURNEY } = require('../data/journeyJxauFirstStop');

function normalize(value) {
  return String(value === undefined || value === null ? '' : value).trim();
}

function stepKey(journeyId, stationId, stepId) {
  return `${journeyId}:${stationId}:${stepId}`;
}

function landmarkKey(journeyId, stationId) {
  return `${journeyId}:${stationId}:landmark`;
}

// 通关时间以键的形式落在 journeySteps 里，避免新增数据库字段；
// 纪念卡与证书读取原始通关时间，隔天重新打开不会变成当天日期。
const COMPLETED_PREFIX = 'completed-at';

function completionKey(journeyId, iso) {
  return `${journeyId}:${COMPLETED_PREFIX}:${iso}`;
}

function findCompletedAt(journeyId, journeySteps) {
  const prefix = `${journeyId}:${COMPLETED_PREFIX}:`;
  const list = Array.isArray(journeySteps) ? journeySteps : [];
  const hit = list.find((key) => typeof key === 'string' && key.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : null;
}

function toStepSet(journeySteps) {
  return new Set(Array.isArray(journeySteps) ? journeySteps.filter(Boolean) : []);
}

function findStation(journey, stationId) {
  return journey.stations.find((station) => station.id === stationId) || null;
}

function findStep(station, stepId) {
  if (!station) return null;
  return station.steps.find((step) => step.id === stepId) || null;
}

function completedStepIds(journey, station, keys) {
  return station.steps
    .filter((step) => keys.has(stepKey(journey.id, station.id, step.id)))
    .map((step) => step.id);
}

function stationCompleted(journey, station, keys) {
  return station.steps.every((step) => keys.has(stepKey(journey.id, station.id, step.id)));
}

// 解锁规则：第一站默认开放，后续站点需上一站全部任务完成
function unlockedStations(journey, keys) {
  const completed = journey.stations.map((station) => stationCompleted(journey, station, keys));
  return journey.stations.map((station, index) => index === 0 || completed[index - 1]);
}

function sanitizeStep(journey, station, step, keys) {
  const answered = keys.has(stepKey(journey.id, station.id, step.id));
  const payload = {
    id: step.id,
    title: step.title,
    prompt: step.prompt,
    options: step.options,
    hint: step.hint,
    answered
  };
  // 答对后再下发解析与出处，避免提前泄露答案
  if (answered) {
    payload.explanation = step.explanation;
    payload.sources = step.sources || [];
  }
  return payload;
}

function buildJourneyState(journey, journeySteps) {
  const keys = toStepSet(journeySteps);
  const completedFlags = journey.stations.map((station) => stationCompleted(journey, station, keys));
  const unlockedFlags = unlockedStations(journey, keys);

  const stations = journey.stations.map((station, index) => {
    const completed = completedFlags[index];
    const unlocked = unlockedFlags[index];
    const steps = station.steps.map((step) => sanitizeStep(journey, station, step, keys));
    const currentStep = completed ? null : steps.find((step) => !step.answered) || null;
    return {
      id: station.id,
      order: station.order,
      markerId: station.markerId,
      landmarkName: station.landmarkName,
      title: station.title,
      eyebrow: station.eyebrow,
      stamp: station.stamp,
      taskSummary: station.taskSummary,
      tip: station.tip || '',
      intro: station.intro,
      content: station.content,
      steps,
      currentStep,
      completedStepIds: completedStepIds(journey, station, keys),
      totalSteps: station.steps.length,
      completed,
      unlocked,
      status: completed ? 'completed' : unlocked ? 'current' : 'locked',
      landmarkVerified: keys.has(landmarkKey(journey.id, station.id))
    };
  });

  const completedStations = completedFlags.filter(Boolean).length;
  const totalStations = journey.stations.length;
  const nextStation = stations.find((station) => station.status === 'current' && !station.completed);
  const stamps = stations.filter((station) => station.completed).map((station) => station.stamp);

  return {
    journey: {
      id: journey.id,
      title: journey.title,
      subtitle: journey.subtitle,
      description: journey.description,
      coverNote: journey.coverNote,
      completionTitle: journey.completionTitle,
      completionText: journey.completionText,
      nextStageHint: journey.nextStageHint,
      disclaimer: journey.disclaimer,
      guide: journey.guide || null,
      campusTips: Array.isArray(journey.campusTips) ? journey.campusTips.slice(0, 3) : []
    },
    stations,
    progress: {
      completedStations,
      totalStations,
      percent: totalStations > 0 ? Math.round((completedStations / totalStations) * 100) : 0,
      stamps,
      completed: completedStations === totalStations,
      completedAt: findCompletedAt(journey.id, journeySteps),
      nextStationId: nextStation ? nextStation.id : null
    }
  };
}

// 校验并判定一个步骤；返回 justStamped 时前端才播放盖章动效
function answerJourneyStep({ journey, stationId, stepId, answer, journeySteps }) {
  const station = findStation(journey, stationId);
  if (!station) return { ok: false, code: 'STATION_NOT_FOUND' };

  const step = findStep(station, stepId);
  if (!step) return { ok: false, code: 'STEP_NOT_FOUND' };

  const keys = toStepSet(journeySteps);
  const completedBefore = stationCompleted(journey, station, keys);
  const unlocked = unlockedStations(journey, keys)[journey.stations.indexOf(station)];
  if (!completedBefore && !unlocked) {
    return { ok: false, code: 'STATION_LOCKED' };
  }

  const raw = normalize(answer);
  if (!raw) return { ok: false, code: 'ANSWER_REQUIRED' };

  const option = step.options.find(
    (item) => normalize(item.value) === raw || normalize(item.label) === raw
  );
  const canonical = option ? normalize(option.value) : raw;
  const correct = canonical === normalize(step.answer);
  const key = stepKey(journey.id, station.id, step.id);
  const alreadyStamped = keys.has(key);

  if (!correct) {
    return {
      ok: true,
      correct: false,
      key,
      step,
      station,
      feedback: step.wrongFeedback || '还不对，再试一次。',
      hint: step.hint || ''
    };
  }

  const nextKeys = new Set(keys);
  nextKeys.add(key);
  const completedAfter = stationCompleted(journey, station, nextKeys);

  return {
    ok: true,
    correct: true,
    key,
    step,
    station,
    alreadyStamped,
    justStamped: completedAfter && !completedBefore,
    stationCompleted: completedAfter,
    explanation: step.explanation || '',
    sources: step.sources || []
  };
}

// 地标识别事件：当前阶段仅开发环境提供模拟入口，下一阶段由真实 AR 识别调用同一逻辑
function landmarkMockEnabled(env = process.env) {
  if (String(env.JOURNEY_DEV_MOCK || '') === '1') return true;
  return (env.NODE_ENV || 'development') !== 'production';
}

module.exports = {
  JOURNEY,
  normalize,
  stepKey,
  landmarkKey,
  completionKey,
  findCompletedAt,
  toStepSet,
  findStation,
  findStep,
  stationCompleted,
  unlockedStations,
  buildJourneyState,
  answerJourneyStep,
  landmarkMockEnabled
};
