// 轻量 LLM 客户端（OpenAI 兼容协议）
// 设计目标：零新依赖、可超时、可重试、可解析 JSON、无 Key 时整体降级到 aiMock。
// 注意：提示词与密钥都不会写进日志，日志只记录耗时、状态码与错误码。

const DEFAULT_BASE_URL = 'https://api.deepseek.com/v1';
const DEFAULT_MODEL = 'deepseek-chat';
const DEFAULT_TIMEOUT_MS = 20000;
const MAX_RESPONSE_BYTES = 256 * 1024;

class AIError extends Error {
  constructor(code, message, options = {}) {
    super(message || code);
    this.name = 'AIError';
    this.code = code;
    this.status = options.status || null;
    this.cause = options.cause || null;
  }
}

function getConfig(overrides = {}) {
  const env = process.env;
  const timeout = Number(overrides.timeoutMs || env.AI_TIMEOUT_MS || DEFAULT_TIMEOUT_MS);
  return {
    baseUrl: String(overrides.baseUrl || env.AI_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, ''),
    apiKey: overrides.apiKey !== undefined ? overrides.apiKey : env.AI_API_KEY || '',
    model: overrides.model || env.AI_MODEL || DEFAULT_MODEL,
    visionModel: overrides.visionModel || env.AI_VISION_MODEL || '',
    forceMock: overrides.forceMock !== undefined
      ? overrides.forceMock
      : env.AI_MOCK === '1' || env.AI_MOCK === 'true',
    timeoutMs: Number.isFinite(timeout) && timeout > 0 ? timeout : DEFAULT_TIMEOUT_MS
  };
}

function isConfigured(overrides = {}) {
  const cfg = getConfig(overrides);
  return !cfg.forceMock && Boolean(cfg.apiKey);
}

function isVisionConfigured(overrides = {}) {
  const cfg = getConfig(overrides);
  return isConfigured(overrides) && Boolean(cfg.visionModel);
}

function describeStatus(overrides = {}) {
  const cfg = getConfig(overrides);
  return {
    configured: isConfigured(overrides),
    mock: !isConfigured(overrides),
    model: isConfigured(overrides) ? cfg.model : 'mock',
    vision: isVisionConfigured(overrides)
  };
}

function isRetryable(error) {
  if (!(error instanceof AIError)) return false;
  return (
    error.code === 'AI_TIMEOUT' ||
    error.code === 'AI_NETWORK' ||
    error.code === 'AI_EMPTY' ||
    (error.status && (error.status === 429 || error.status >= 500))
  );
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractContent(payload) {
  const choice = payload && payload.choices && payload.choices[0];
  const content = choice && choice.message && choice.message.content;
  if (typeof content === 'string' && content.trim()) return content;
  // 兼容多模态返回的分段内容
  if (Array.isArray(content)) {
    const text = content
      .map((part) => (typeof part === 'string' ? part : (part && part.text) || ''))
      .join('');
    if (text.trim()) return text;
  }
  throw new AIError('AI_EMPTY', '模型返回了空内容');
}

async function requestOnce({ messages, temperature, maxTokens, model, timeoutMs, json }) {
  const cfg = getConfig({ model, timeoutMs });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);
  const startedAt = Date.now();

  try {
    const response = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`
      },
      body: JSON.stringify({
        model: cfg.model,
        messages,
        temperature: typeof temperature === 'number' ? temperature : 0.7,
        max_tokens: maxTokens || 1200,
        stream: false
      }),
      signal: controller.signal
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new AIError(`AI_HTTP_${response.status}`, `模型服务返回 ${response.status}`, {
        status: response.status,
        cause: detail.slice(0, 200)
      });
    }

    const text = await response.text();
    if (text.length > MAX_RESPONSE_BYTES) {
      throw new AIError('AI_TOO_LARGE', '模型响应体过大');
    }

    let payload;
    try {
      payload = JSON.parse(text);
    } catch (error) {
      throw new AIError('AI_BAD_RESPONSE', '模型响应不是合法 JSON', { cause: error });
    }

    return {
      content: extractContent(payload),
      model: payload.model || cfg.model,
      latencyMs: Date.now() - startedAt,
      usage: payload.usage || null
    };
  } catch (error) {
    if (error instanceof AIError) throw error;
    if (error && error.name === 'AbortError') {
      throw new AIError('AI_TIMEOUT', `模型调用超时（${cfg.timeoutMs}ms）`);
    }
    throw new AIError('AI_NETWORK', '无法连接模型服务', { cause: error });
  } finally {
    clearTimeout(timer);
  }
}

async function chat(options) {
  if (!isConfigured()) {
    throw new AIError('AI_NOT_CONFIGURED', '未配置 AI_API_KEY，或已开启 AI_MOCK');
  }

  let lastError = null;
  // 提示类请求对延迟敏感，可传 retry:false 只尝试一次，超时后立刻由调用方降级
  const attempts = options && options.retry === false ? 1 : 2;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      return await requestOnce({ ...options, json: Boolean(options.json) });
    } catch (error) {
      lastError = error;
      if (!isRetryable(error) || attempt === attempts - 1) break;
      await sleep(400);
    }
  }
  throw lastError;
}

/**
 * 从模型文本中提取 JSON。
 * 兼容 ```json 代码块、前后夹杂解释文字、BOM 等情况。
 */
function extractJson(text) {
  if (typeof text !== 'string' || !text.trim()) {
    throw new AIError('AI_BAD_JSON', '没有可解析的内容');
  }
  let source = text.replace(/^\uFEFF/, '').trim();

  const fenced = source.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) source = fenced[1].trim();

  const start = source.indexOf('{');
  const end = source.lastIndexOf('}');
  if (start === -1 || end <= start) {
    throw new AIError('AI_BAD_JSON', '响应中没有 JSON 对象');
  }

  const slice = source.slice(start, end + 1);
  try {
    const parsed = JSON.parse(slice);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new AIError('AI_BAD_JSON', 'JSON 顶层不是对象');
    }
    return parsed;
  } catch (error) {
    if (error instanceof AIError) throw error;
    throw new AIError('AI_BAD_JSON', 'JSON 解析失败', { cause: error });
  }
}

/**
 * 调用模型并解析为 JSON；解析失败时追加一条修复指令重试一次。
 */
async function chatJson(options) {
  const first = await chat(options);
  try {
    return { ...first, data: extractJson(first.content) };
  } catch (error) {
    if (!(error instanceof AIError) || error.code !== 'AI_BAD_JSON') throw error;
  }

  const repair = await chat({
    ...options,
    temperature: 0.1,
    messages: [
      ...options.messages,
      { role: 'assistant', content: first.content.slice(0, 4000) },
      {
        role: 'user',
        content: '上面的输出不是合法 JSON。请只输出一个 JSON 对象，不要解释，不要 markdown 代码块。'
      }
    ]
  });

  return {
    ...repair,
    latencyMs: first.latencyMs + repair.latencyMs,
    data: extractJson(repair.content)
  };
}

module.exports = {
  AIError,
  getConfig,
  isConfigured,
  isVisionConfigured,
  describeStatus,
  chat,
  chatJson,
  extractJson,
  extractContent
};
