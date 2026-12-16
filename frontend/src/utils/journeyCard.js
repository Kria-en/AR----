// 江农第一站纪念卡：纯数据整理，便于单测与 Canvas 绘制复用。
export const JOURNEY_CARD_WIDTH = 900
export const JOURNEY_CARD_HEIGHT = 1280

// 官方示例卡的默认文案；其他校区的试玩卡会传入自己的文案覆盖
const DEFAULT_KICKER = 'JIANGXI AGRICULTURAL UNIVERSITY · EAST CAMPUS'
const DEFAULT_SEAL_TOP = '江农'
const DEFAULT_SEAL_BOTTOM = '第一站'

const clampText = (value, max) => {
  const text = String(value === undefined || value === null ? '' : value).trim()
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

function formatDate(value) {
  const date = value instanceof Date ? value : new Date(value || Date.now())
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  })
}

export function normalizeJourneyCard(input = {}) {
  const rawStamps = Array.isArray(input.stamps) ? input.stamps : []
  const stamps = rawStamps.slice(0, 3).map((stamp) => ({
    glyph: clampText(stamp && stamp.glyph ? stamp.glyph : '印', 2),
    label: clampText(stamp && stamp.label ? stamp.label : '校园印章', 10)
  }))
  while (stamps.length < 3) stamps.push({ glyph: '印', label: '待盖章' })

  const rawTips = Array.isArray(input.tips) ? input.tips : []
  const tips = rawTips.slice(0, 3).map((tip) => clampText(tip, 46))
  while (tips.length < 3) tips.push('继续探索校园，把手册写满。')

  return {
    routeName: clampText(input.routeName || '江农第一站', 20),
    subtitle: clampText(input.subtitle || '新生校园探索手册', 28),
    nickname: clampText(input.nickname || '校园探索者', 16),
    schoolName: clampText(input.schoolName || '江西农业大学 · 东区', 20),
    dateText: clampText(input.dateText || formatDate(input.completedAt), 24),
    stamps,
    tips,
    // 卡面文案：官方示例卡保持原样，其他校区按路线传入自己的文案
    kicker:
      input.kicker === undefined
        ? DEFAULT_KICKER
        : clampText(input.kicker || '', 64),
    footerText: clampText(
      input.footerText || `${clampText(input.routeName || '江农第一站', 20)} · 校园探索手册`,
      40
    ),
    sealTop: clampText(input.sealTop || DEFAULT_SEAL_TOP, 4),
    sealBottom: clampText(input.sealBottom || DEFAULT_SEAL_BOTTOM, 6),
    filePrefix: clampText(
      input.filePrefix || `${clampText(input.routeName || '江农第一站', 20)}纪念卡`,
      30
    )
  }
}

// 如实标记提示来源：AI 实时、预置库、或模型异常后的预置兜底
export function hintSourceLabel({ source, remote, fallback, reason } = {}) {
  if (source === 'ai') return 'AI 实时提示'
  if (remote) return '预置提示 · 不调用 AI'
  if (fallback) {
    const reasonMap = {
      AI_NOT_CONFIGURED: '未配置模型',
      AI_TIMEOUT: '模型超时',
      AI_NETWORK: '网络不可用',
      AI_EMPTY: '模型返回空内容',
      AI_BAD_JSON: '模型返回格式异常',
      AI_BAD_SHAPE: '模型返回结构异常',
      AI_LEAK: '模型提示含答案',
      AI_TOO_LONG: '模型提示过长',
      REQUEST_FAILED: '请求失败'
    }
    return `预置提示 · ${reasonMap[reason] || 'AI 暂不可用'}`
  }
  return '预置提示'
}

// 面板名称与回答来源分开：两种模式都叫「现场向导 / 预置提示」，
// 具体是 AI 实时还是预置，由每次回答的 hintSourceLabel 决定。
export function hintModeCopy(mode) {
  if (mode === 'remote') {
    return {
      label: '预置提示',
      note: '只使用手册内置的分级线索，并如实标注来源；适合没有网络或需要稳定线索时。'
    }
  }
  return {
    label: '现场向导',
    note: '优先请求向导生成线索；模型超时、格式异常或含答案时自动回退预置线索，并如实标注来源。'
  }
}
