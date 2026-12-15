// 江农第一站分级提示：现场模式优先走 AI，远程试玩与异常场景回退到预置提示。
// 判题与关卡进度不在这里处理，仍由 journey 服务与用户 journeySteps 负责。
const { AIError, isConfigured, chatJson } = require('./llm');
const { buildJourneyHintMessages } = require('./prompts');

const HINT_LEVELS = [1, 2];
const MAX_HINT_LENGTH = 90;
const MAX_FOCUS_LENGTH = 24;
const DEFAULT_TIMEOUT_MS = 6000;
// 明显泄题的表述：直接报结论、报选项序号
const LEAK_PHRASES = /正确答案|答案就是|答案应|应该选|直接选|选第[一二三四1-4]|选项[ABCDＡ-Ｄ1-4]/;

function normalizeHintLevel(level) {
  const value = Number(level);
  return HINT_LEVELS.includes(value) ? value : null;
}

// 远程试玩只认这两个模式；未知值按现场模式处理，避免误标
function normalizeHintMode(mode) {
  return String(mode || '').trim() === 'remote' ? 'remote' : 'onsite';
}

// 比对时忽略空白与标点，避免「S1–S3 / S1-S3 / S1S3」这类写法绕过检查
function normalizeHintText(value) {
  return String(value === undefined || value === null ? '' : value)
    .toLowerCase()
    .replace(/[\s，。、；：！？,.;:!?「」『』“”"'（）()《》<>【】\-—–_/\\|｜]/g, '');
}

// 本题的标准答案文本：正确答案值 + 正确选项文案
function answerTexts(step) {
  if (!step) return [];
  const texts = new Set();
  const answer = normalizeHintText(step.answer);
  if (answer) texts.add(answer);
  (step.options || []).forEach((option) => {
    if (!option) return;
    if (normalizeHintText(option.value) === answer && option.label) {
      texts.add(normalizeHintText(option.label));
    }
  });
  return Array.from(texts).filter((text) => text.length >= 2);
}

// 服务端兜底检查：空内容、超长、结构与明显泄题都视为不合格，由调用方回退预置线索
function assertUsableHint(text, step) {
  const hint = String(text === undefined || text === null ? '' : text).trim();
  if (!hint) throw new AIError('AI_EMPTY', '模型返回了空提示');
  if (hint.length > MAX_HINT_LENGTH) throw new AIError('AI_TOO_LONG', '模型提示超过长度上限');
  if (LEAK_PHRASES.test(hint)) throw new AIError('AI_LEAK', '模型提示直接报出了答案');

  const normalized = normalizeHintText(hint);
  const leaked = answerTexts(step).some((answer) => normalized.includes(answer));
  if (leaked) throw new AIError('AI_LEAK', '模型提示包含正确选项原文');
  return hint;
}

function presetHintForStep(step, level) {
  if (!step) return '';
  const preset = step.hints && step.hints[level];
  const text = String(preset || step.hint || '').trim();
  return text.slice(0, MAX_HINT_LENGTH);
}

function hintTimeout(env = process.env) {
  const value = Number(env.AI_HINT_TIMEOUT_MS || DEFAULT_TIMEOUT_MS);
  if (!Number.isFinite(value) || value <= 0) return DEFAULT_TIMEOUT_MS;
  return Math.min(20000, Math.max(1000, Math.round(value)));
}

function presetResult({ journey, step, level, mode, reason, fallback, latencyMs }) {
  return {
    ok: true,
    hint: presetHintForStep(step, level),
    focus: step.guideFocus || '',
    level,
    mode,
    source: 'preset',
    remote: mode === 'remote',
    fallback: Boolean(fallback),
    reason: reason || null,
    latencyMs: latencyMs || 0,
    guide: journey.guide || null
  };
}

async function requestAiHint({ journey, station, step, level, timeoutMs }) {
  const { data, latencyMs } = await chatJson({
    messages: buildJourneyHintMessages({ journey, station, step, level }),
    temperature: 0.4,
    maxTokens: 260,
    timeoutMs,
    retry: false
  });

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new AIError('AI_BAD_SHAPE', '模型返回结构不是对象');
  }
  const focus = String(data.focus || '').trim();
  if (data.focus !== undefined && typeof data.focus !== 'string') {
    throw new AIError('AI_BAD_SHAPE', '模型返回的 focus 字段格式异常');
  }

  const hint = assertUsableHint(String(data.hint || '').replace(/^提示[:：]\s*/, ''), step);

  return {
    hint,
    focus: (focus || step.guideFocus || '').slice(0, MAX_FOCUS_LENGTH),
    latencyMs: latencyMs || 0
  };
}

/**
 * 获取某一站任务的分级提示。
 * - 远程试玩：直接返回预置提示，并如实标记 remote=true
 * - 现场模式：优先 AI；未配置、超时、网络或结构异常时自动回退预置提示
 */
async function hintForJourneyStep({ journey, station, step, level, mode = 'onsite', timeoutMs }) {
  const hintLevel = normalizeHintLevel(level);
  if (!hintLevel) return { ok: false, code: 'INVALID_LEVEL' };

  const hintMode = normalizeHintMode(mode);
  const preset = presetHintForStep(step, hintLevel);
  if (!preset) return { ok: false, code: 'HINT_NOT_FOUND' };

  if (hintMode === 'remote') {
    return presetResult({
      journey,
      step,
      level: hintLevel,
      mode: hintMode,
      reason: 'REMOTE_TRIAL',
      fallback: false
    });
  }

  if (!isConfigured()) {
    return presetResult({
      journey,
      step,
      level: hintLevel,
      mode: hintMode,
      reason: 'AI_NOT_CONFIGURED',
      fallback: true
    });
  }

  const startedAt = Date.now();
  try {
    const result = await requestAiHint({
      journey,
      station,
      step,
      level: hintLevel,
      timeoutMs: timeoutMs || hintTimeout()
    });
    return {
      ok: true,
      hint: result.hint,
      focus: result.focus,
      level: hintLevel,
      mode: hintMode,
      source: 'ai',
      remote: false,
      fallback: false,
      reason: null,
      latencyMs: result.latencyMs || Date.now() - startedAt,
      guide: journey.guide || null
    };
  } catch (error) {
    return presetResult({
      journey,
      step,
      level: hintLevel,
      mode: hintMode,
      reason: (error && error.code) || 'AI_UNAVAILABLE',
      fallback: true,
      latencyMs: Date.now() - startedAt
    });
  }
}

module.exports = {
  HINT_LEVELS,
  MAX_HINT_LENGTH,
  DEFAULT_TIMEOUT_MS,
  normalizeHintLevel,
  normalizeHintMode,
  normalizeHintText,
  answerTexts,
  assertUsableHint,
  presetHintForStep,
  hintTimeout,
  hintForJourneyStep
};
