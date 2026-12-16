// 试玩进度的本机存档：由路线提供存储 key 与站点列表，不同校区互不覆盖
export function emptyTrialProgress() {
  return { version: 1, stamps: {}, current: 0, completedAt: null, updatedAt: null }
}

export function normalizeTrialProgress(raw, stationIds = []) {
  const ids = Array.isArray(stationIds) ? stationIds.map(String) : []
  const base = emptyTrialProgress()
  if (!raw || typeof raw !== 'object') return base
  const stamps = {}
  for (const id of ids) {
    const value = raw.stamps && raw.stamps[id]
    if (value && typeof value === 'object') {
      stamps[id] = {
        at: value.at || null,
        score: typeof value.score === 'number' ? value.score : null,
        simulated: Boolean(value.simulated)
      }
    }
  }
  const current = ids.findIndex((id) => !stamps[id])
  const completed = current === -1
  return {
    version: 1,
    stamps,
    current: completed ? ids.length : current,
    completedAt: completed ? raw.completedAt || new Date().toISOString() : null,
    updatedAt: raw.updatedAt || null
  }
}

export function createTrialStore({ storageKey, stationIds }) {
  const ids = (Array.isArray(stationIds) ? stationIds : []).map(String)

  const normalize = (raw) => normalizeTrialProgress(raw, ids)

  const read = () => {
    try {
      const raw = localStorage.getItem(storageKey)
      if (!raw) return emptyTrialProgress()
      return normalize(JSON.parse(raw))
    } catch (err) {
      return emptyTrialProgress()
    }
  }

  const write = (progress) => {
    const next = normalize({ ...progress, updatedAt: new Date().toISOString() })
    let persisted = true
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
    } catch (err) {
      // 隐私模式或配额不足：当前页面继续可用，但不能声称已保存
      persisted = false
    }
    return { ...next, persisted }
  }

  const stamp = (progress, stationId, detail = {}) =>
    write({
      ...progress,
      stamps: {
        ...(progress.stamps || {}),
        [stationId]: {
          at: new Date().toISOString(),
          score: typeof detail.score === 'number' ? detail.score : null,
          simulated: Boolean(detail.simulated)
        }
      }
    })

  const clear = () => {
    try {
      localStorage.removeItem(storageKey)
    } catch (err) {
      // 忽略存储失败
    }
    return emptyTrialProgress()
  }

  return { storageKey, stationIds: ids, normalize, read, write, stamp, clear }
}
