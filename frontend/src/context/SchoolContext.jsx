import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api } from '../services/api'
import { clearSchoolId, getSchoolId, saveSchoolId } from '../services/authStorage'
import { wgs84ToGcj02 } from '../services/coord'

const SchoolContext = createContext(null)

// 校区选择来源：manual 表示用户主动切换，不再被定位覆盖
const SCHOOL_SOURCE_KEY = 'schoolSource'
const GEO_ASKED_KEY = 'schoolGeoAsked'
// 定位点与校区中心的距离在此范围内才自动切换，避免跨城市误判
const GEO_MAX_DISTANCE_KM = 8

function readSource() {
  try {
    return localStorage.getItem(SCHOOL_SOURCE_KEY) || ''
  } catch (err) {
    return ''
  }
}

function writeSource(source) {
  try {
    if (source) localStorage.setItem(SCHOOL_SOURCE_KEY, source)
    else localStorage.removeItem(SCHOOL_SOURCE_KEY)
  } catch (err) {
    // 忽略隐私模式下的存储异常
  }
}

function distanceKm(a, b) {
  const toRad = (value) => (value * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const lat1 = toRad(a.lat)
  const lat2 = toRad(b.lat)
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}

/**
 * 多校区上下文：负责加载启用校区并维护当前校区。
 * 选中优先级：用户主动切换 → 用户归属校区 → 定位最近的校区 → 上次浏览 → 列表第一个。
 */
export function SchoolProvider({ user, children }) {
  const [schools, setSchools] = useState([])
  const [schoolId, setSchoolIdState] = useState(() => getSchoolId())
  const [loading, setLoading] = useState(true)
  const userSchoolId = user && user.schoolId ? String(user.schoolId) : ''

  const load = useCallback(async () => {
    try {
      const list = await api.schools.list()
      const active = Array.isArray(list) ? list : []
      setSchools(active)
      setSchoolIdState((prev) => {
        const inList = (id) => Boolean(id) && active.some((s) => String(s._id) === String(id))
        // 用户主动切换过的校区优先保留，避免被账号归属覆盖
        if (readSource() === 'manual' && inList(prev)) return String(prev)
        // 登录后以账号归属校区为准，避免游客阶段留下的默认校区导致显示成别的学校
        if (inList(userSchoolId)) return userSchoolId
        if (inList(prev)) return String(prev)
        return active[0] ? String(active[0]._id) : ''
      })
    } catch (err) {
      console.error('加载校区失败:', err)
      setSchools([])
    } finally {
      setLoading(false)
    }
  }, [userSchoolId])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    if (schoolId) saveSchoolId(schoolId)
    else clearSchoolId()
  }, [schoolId])

  // 兜底：校区列表重新加载后，若缓存中的校区 ID 丢失（例如旧版本清登录态时被一并清空），
  // 按内存中仍然有效的校区写回，避免后续请求缺少 X-School-Id 被后端回落到默认校区
  useEffect(() => {
    if (!schoolId || !schools.length) return
    if (getSchoolId() === String(schoolId)) return
    saveSchoolId(schoolId)
  }, [schoolId, schools])

  const applySchool = useCallback((id, source) => {
    const next = String(id)
    // 同步写入 localStorage：子组件的 effect 先于 Provider 执行，
    // 若等 effect 再写，切换校区后的首次请求仍会带上旧校区 ID
    if (next) saveSchoolId(next)
    if (source) writeSource(source)
    setSchoolIdState(next)
  }, [])

  // 用户主动选择校区（下拉切换），之后不再被定位结果覆盖
  const setSchool = useCallback(
    (id) => {
      applySchool(id, 'manual')
    },
    [applySchool]
  )

  // 未登录且用户没有主动选过校区时，按定位自动匹配最近校区
  useEffect(() => {
    if (loading || user) return
    if (!schools.length || !navigator.geolocation) return
    if (readSource() === 'manual') return
    try {
      if (sessionStorage.getItem(GEO_ASKED_KEY)) return
      sessionStorage.setItem(GEO_ASKED_KEY, '1')
    } catch (err) {
      return
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return
        // 浏览器 GPS 为 WGS-84，校区坐标为高德 GCJ-02
        const point = wgs84ToGcj02(latitude, longitude)
        let nearest = null
        let nearestDistance = Infinity
        schools.forEach((school) => {
          const center = school.center || {}
          if (!Number.isFinite(center.lat) || !Number.isFinite(center.lng)) return
          const distance = distanceKm(point, center)
          if (distance < nearestDistance) {
            nearestDistance = distance
            nearest = school
          }
        })
        if (nearest && nearestDistance <= GEO_MAX_DISTANCE_KM) {
          applySchool(nearest._id, 'geo')
        }
      },
      () => {
        // 用户拒绝定位或定位失败时保持默认校区，不打扰浏览
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 5 * 60 * 1000 }
    )
  }, [applySchool, loading, schools, user])

  const value = useMemo(
    () => ({
      schools,
      loading,
      schoolId,
      currentSchool: schools.find((s) => String(s._id) === String(schoolId)) || null,
      setSchool,
      refresh: load
    }),
    [schools, loading, schoolId, setSchool, load]
  )

  return <SchoolContext.Provider value={value}>{children}</SchoolContext.Provider>
}

export function useSchool() {
  const ctx = useContext(SchoolContext)
  if (!ctx) throw new Error('useSchool 必须在 SchoolProvider 内使用')
  return ctx
}
