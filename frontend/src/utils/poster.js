// 分享海报数据整理：纯函数，便于单测与 Canvas 绘制复用。
export const POSTER_WIDTH = 1080
export const POSTER_HEIGHT = 1440

const clampText = (value, max) => {
  const text = String(value === undefined || value === null ? '' : value).trim()
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

export function formatPosterNumber(value) {
  const num = Number(value) || 0
  if (num >= 100000) return `${(num / 10000).toFixed(1)}w`
  return String(Math.max(0, Math.round(num)))
}

export function normalizePosterData(input = {}) {
  const totalCount = Math.max(0, Math.round(Number(input.totalCount) || 0))
  const unlockedCount = Math.min(totalCount, Math.max(0, Math.round(Number(input.unlockedCount) || 0)))
  let url = String(input.url || '')
  if (!url && typeof window !== 'undefined') url = window.location.origin
  return {
    schoolName: clampText(input.schoolName || '我的校园', 20),
    nickname: clampText(input.nickname || '寻宝玩家', 16),
    points: Math.max(0, Math.round(Number(input.points) || 0)),
    unlockedCount,
    totalCount,
    percent: totalCount > 0 ? Math.round((unlockedCount / totalCount) * 100) : 0,
    achievement: clampText(input.achievement || '', 24),
    url
  }
}
