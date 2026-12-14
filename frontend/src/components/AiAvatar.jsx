// AI 向导数字人头像：纯 CSS 绘制的卡通圆脸，呼吸 / 眨眼 / 说话动画全部由 ai.css 驱动。
// 不依赖任何动画库，也不依赖出声能力，朗读不可用时头像照常显示。
const TONE_RULES = [
  {
    key: 'warm',
    keywords: ['热情', '活泼', '开朗', '元气', '热血', '外向', '幽默', '俏皮', '调皮', '豪爽']
  },
  {
    key: 'calm',
    keywords: ['安静', '沉稳', '稳重', '温和', '温柔', '内敛', '文静', '严谨', '慈祥', '古朴']
  },
  {
    key: 'bright',
    keywords: ['轻快', '清爽', '清新', '明朗', '灵动', '轻盈', '爽朗', '明快']
  }
]

// 人格关键词 → 配色档位，未命中时回落到站点主题色
function resolveTone(tone) {
  const text = String(tone || '')
  if (!text) return 'default'
  const matched = TONE_RULES.find((rule) => rule.keywords.some((word) => text.includes(word)))
  return matched ? matched.key : 'default'
}

function AiAvatar({ name = '', tone = '', speaking = false }) {
  const initial = String(name || '').trim().slice(0, 1) || '向'
  const toneKey = resolveTone(tone)

  return (
    <div className={`ai-avatar tone-${toneKey}${speaking ? ' is-speaking' : ''}`} aria-hidden="true">
      <span className="ai-avatar-wave" />
      <span className="ai-avatar-wave ai-avatar-wave-late" />
      <span className="ai-avatar-head">
        <span className="ai-avatar-eye ai-avatar-eye-left" />
        <span className="ai-avatar-eye ai-avatar-eye-right" />
        <span className="ai-avatar-mouth" />
      </span>
      <span className="ai-avatar-initial">{initial}</span>
    </div>
  )
}

export default AiAvatar
