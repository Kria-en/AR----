// AI 内容编排层：生成 draft、语义判题、角色对话、拍照认地标。
// 约定：对外不抛"演示级"错误，AI 故障一律降级为 mock/规则，并附 warning 供界面提示。

const {
  AIError,
  isConfigured,
  isVisionConfigured,
  describeStatus,
  chat,
  chatJson,
  getConfig
} = require('./llm');
const { mockDraft, mockJudge, mockGuide, mockIdentify, SUGGESTIONS } = require('./aiMock');
const {
  buildGenerateMessages,
  buildJudgeMessages,
  buildGuideMessages,
  buildVisionMessages
} = require('./prompts');
const { isAnswerCorrect } = require('./answerMatch');

const TASK_TYPES = ['quiz', 'puzzle', 'spot'];
const JUDGE_CONFIDENCE_FLOOR = 0.55;

const LIMITS = {
  question: 120,
  answer: 60,
  option: 60,
  hint: 60,
  explanation: 120,
  story: 200,
  personaName: 20,
  personaTitle: 30,
  personaTone: 40,
  greeting: 80,
  knowledge: 60
};

function text(value, max) {
  return String(value == null ? '' : value).trim().slice(0, max);
}

function clampInt(value, min, max, fallback) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/**
 * 把任意来源的 draft（模型输出/管理员编辑）规整成可入库的形状。
 * 只做截断与类型修正，不做合法性判断。
 */
function sanitizeDraft(input) {
  const source = input && typeof input === 'object' ? input : {};
  const rawPersona = source.persona && typeof source.persona === 'object' ? source.persona : {};
  const rawKnowledge = Array.isArray(rawPersona.knowledge) ? rawPersona.knowledge : [];

  const persona = {
    name: text(rawPersona.name, LIMITS.personaName),
    title: text(rawPersona.title, LIMITS.personaTitle),
    tone: text(rawPersona.tone, LIMITS.personaTone),
    greeting: text(rawPersona.greeting, LIMITS.greeting),
    knowledge: rawKnowledge
      .map((item) => text(item, LIMITS.knowledge))
      .filter(Boolean)
      .slice(0, 5)
  };

  const rawTasks = Array.isArray(source.tasks) ? source.tasks : [];
  const tasks = rawTasks.slice(0, 3).map((item) => {
    const raw = item && typeof item === 'object' ? item : {};
    const type = TASK_TYPES.includes(raw.type) ? raw.type : 'puzzle';
    const options = Array.isArray(raw.options)
      ? raw.options.map((option) => text(option, LIMITS.option)).filter(Boolean).slice(0, 4)
      : [];

    const task = {
      type,
      question: text(raw.question, LIMITS.question),
      answer: text(raw.answer, LIMITS.answer),
      hint: text(raw.hint, LIMITS.hint),
      explanation: text(raw.explanation, LIMITS.explanation),
      rewardPoints: clampInt(raw.rewardPoints, 5, 50, 10),
      difficulty: clampInt(raw.difficulty, 1, 5, 2)
    };
    if (type === 'quiz' && options.length > 0) task.options = options;
    return task;
  });

  return {
    persona,
    storyFragment: text(source.storyFragment, LIMITS.story),
    tasks
  };
}

/**
 * 校验 draft 是否可入库。返回 { ok, errors, draft }，draft 已是规整后的版本。
 */
function validateDraft(input) {
  const draft = sanitizeDraft(input);
  const errors = [];

  if (!draft.persona.name) errors.push('缺少角色名');
  if (!draft.persona.title) errors.push('缺少角色身份');
  if (draft.persona.knowledge.length < 3) errors.push('角色知识至少 3 条');
  if (!draft.storyFragment) errors.push('缺少故事碎片');

  if (draft.tasks.length !== 3) {
    errors.push('任务必须正好 3 条');
  }

  const types = draft.tasks.map((task) => task.type);
  TASK_TYPES.forEach((type) => {
    if (!types.includes(type)) errors.push(`缺少 ${type} 类型任务`);
  });

  draft.tasks.forEach((task, index) => {
    const label = `第 ${index + 1} 题`;
    if (!task.question) errors.push(`${label}缺少题干`);
    if (!task.answer) errors.push(`${label}缺少答案`);
    if (task.type !== 'quiz') return;

    if (!task.options || task.options.length !== 4) {
      errors.push(`${label}需要 4 个选项`);
      return;
    }
    if (new Set(task.options).size !== task.options.length) {
      errors.push(`${label}选项重复`);
    }
    if (!task.options.includes(task.answer)) {
      errors.push(`${label}答案不在选项中`);
    }
  });

  return { ok: errors.length === 0, errors, draft };
}

async function requestDraft(treasure, extraMessages = []) {
  const result = await chatJson({
    messages: [...buildGenerateMessages(treasure), ...extraMessages],
    temperature: extraMessages.length ? 0.3 : 0.7,
    maxTokens: 1400
  });
  return result;
}

/**
 * 生成地标内容 draft。任何异常都回落到 mock，保证演示不中断。
 */
async function generateDraft(treasure) {
  if (!isConfigured()) {
    return { draft: mockDraft(treasure), provider: 'mock', warning: null };
  }

  let latencyMs = 0;
  try {
    const first = await requestDraft(treasure);
    latencyMs = first.latencyMs;
    const checked = validateDraft(first.data);

    if (checked.ok) {
      return { draft: checked.draft, provider: 'llm', latencyMs };
    }

    // 结构不合法：把错误回喂给模型，让它只修结构，再试一次
    const repaired = await requestDraft(treasure, [
      { role: 'assistant', content: JSON.stringify(first.data) },
      {
        role: 'user',
        content: `上面的输出不符合要求：${checked.errors.join('；')}。请严格按 schema 重新输出完整 JSON，不要解释。`
      }
    ]);
    latencyMs += repaired.latencyMs;

    const recheck = validateDraft(repaired.data);
    if (recheck.ok) {
      return { draft: recheck.draft, provider: 'llm', latencyMs };
    }
    throw new AIError('AI_DRAFT_INVALID', recheck.errors.join('；'));
  } catch (error) {
    return {
      draft: mockDraft(treasure),
      provider: 'mock',
      warning: `模型输出不可用（${error && error.code ? error.code : 'AI_ERROR'}），已使用预置内容`,
      latencyMs
    };
  }
}

/**
 * 语义判题（填空/发现题）。低置信度或异常时回退规则判题。
 */
async function judgeAnswer({ task, answer }) {
  const ruleCorrect = isAnswerCorrect(task.answer, answer);

  if (!isConfigured()) {
    return { ...mockJudge({ task, answer }), judgedBy: 'mock' };
  }

  try {
    const { data } = await chatJson({
      messages: buildJudgeMessages({ task, answer }),
      temperature: 0,
      maxTokens: 200
    });

    const confidence = Number(data.confidence);
    const feedback = typeof data.feedback === 'string' ? data.feedback.slice(0, 80) : '';

    // 置信度不足时不采信模型判断，改用规则结果，但保留模型的反馈文案
    if (!Number.isFinite(confidence) || confidence < JUDGE_CONFIDENCE_FLOOR) {
      return {
        correct: ruleCorrect,
        confidence: Number.isFinite(confidence) ? confidence : 0.5,
        feedback: feedback || (ruleCorrect ? '答对了。' : '再想想。'),
        judgedBy: 'rule'
      };
    }

    return {
      correct: Boolean(data.correct),
      confidence,
      feedback,
      judgedBy: 'ai'
    };
  } catch (error) {
    return { ...mockJudge({ task, answer }), judgedBy: 'rule', warning: error.code || 'AI_UNAVAILABLE' };
  }
}

function fallbackPersona(treasure) {
  return {
    name: '小寻',
    title: '校园寻宝向导',
    tone: '温和，好奇',
    greeting: `第一次来${treasure.name || '这儿'}？我带你转转。`
  };
}

/**
 * 角色对话。只传故事与题目文本，绝不把标准答案交给模型。
 */
async function guideReply({ treasure, persona, user, question, history }) {
  const activePersona = persona && persona.name ? persona : fallbackPersona(treasure);

  if (!isConfigured()) {
    return { ...mockGuide({ treasure, persona: activePersona, question }), provider: 'mock' };
  }

  try {
    const result = await chat({
      messages: buildGuideMessages({ treasure, persona: activePersona, user, question, history }),
      temperature: 0.8,
      maxTokens: 320
    });
    const reply = String(result.content || '').trim().slice(0, 240);
    if (!reply) throw new AIError('AI_EMPTY', '角色回复为空');
    return { reply, suggestions: SUGGESTIONS, provider: 'llm', latencyMs: result.latencyMs };
  } catch (error) {
    return {
      ...mockGuide({ treasure, persona: activePersona, question }),
      provider: 'mock',
      warning: error.code || 'AI_UNAVAILABLE'
    };
  }
}

/**
 * 拍照认地标（可选能力，未配置视觉模型时直接报 VISION_DISABLED）。
 */
async function identifyLandmark({ image, candidates }) {
  if (!isVisionConfigured()) {
    throw new AIError('VISION_DISABLED', '未配置视觉模型');
  }

  const { model } = getConfig();
  const visionModel = getConfig().visionModel;
  const { data } = await chatJson({
    messages: buildVisionMessages({ image, candidates }),
    temperature: 0,
    maxTokens: 300,
    model: visionModel
  });

  const id = String(data.treasureId || '');
  const hit = (candidates || []).find((item) => String(item.id) === id);
  return {
    treasureId: hit ? hit.id : null,
    name: hit ? hit.name : null,
    confidence: Number.isFinite(Number(data.confidence)) ? Number(data.confidence) : 0,
    reason: typeof data.reason === 'string' ? data.reason.slice(0, 80) : '',
    model
  };
}

function status() {
  return describeStatus();
}

module.exports = {
  LIMITS,
  TASK_TYPES,
  JUDGE_CONFIDENCE_FLOOR,
  sanitizeDraft,
  validateDraft,
  generateDraft,
  judgeAnswer,
  guideReply,
  identifyLandmark,
  status,
  isAnswerCorrect
};
