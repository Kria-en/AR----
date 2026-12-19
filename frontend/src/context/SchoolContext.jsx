import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../services/api'
import { clearSchoolId, getSchoolId, saveSchoolId } from '../services/authStorage'
import { wgs84ToGcj02 } from '../services/coord'
import { useToast } from '../components/Toast'

const SchoolContext = createContext(null)

// 校区选择来源：manual 表示用户主动切换，本次浏览会话内不再被定位覆盖
const SCHOOL_SOURCE_KEY = 'schoolSource'
// 定位点与校区中心的距离在此范围内才自动切换，避免跨城市误判
const GEO_MAX_DISTANCE_KM = 8
const GEO_TIMEOUT_MS = 8000

function readSource(scope) {
  try {
    const storage = scope === 'session' ? sessionStorage : localStorage
    return storage.getItem(SCHOOL_SOURCE_KEY) || ''
  } catch (err) {
    return ''
  }
}

function writeSource(source) {
  try {
    if (!source) {
      localStorage.removeItem(SCHOOL_SOURCE_KEY)
      sessionStorage.removeItem(SCHOOL_SOURCE_KEY)
      return
    }
    // 同时写两处：localStorage 供登录用户跨会话保留，sessionStorage 记录本次会话是否手动选择过
    localStorage.setItem(SCHOOL_SOURCE_KEY, source)
    sessionStorage.setItem(SCHOOL_SOURCE_KEY, source)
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
 * 按当前定位匹配最近的校区，失败或被拒绝时返回 null
 */
function locateNearestSchool(schools) {
  return new Promise((resolve) => {
    if (!navigator.geolocation) {
      resolve(null)
      return
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
          resolve(null)
          return
        }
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
        resolve(nearest && nearestDistance <= GEO_MAX_DISTANCE_KM ? nearest : null)
      },
      () => resolve(null),
      { enableHighAccuracy: false, timeout: GEO_TIMEOUT_MS, maximumAge: 5 * 60 * 1000 }
    )
  })
}

/**
 * 多校区上下文：负责加载启用校区并维护当前校区。
 * 选中优先级：本次会话手动切换 → 定位最近校区 → 上次定位校区 → 账号归属校区 → 上次浏览 → 列表第一个。
 * 每次进入（页面首次加载）都按定位匹配所在校区，定位与缓存校区不符时以定位为准，注册前即可进入正确校区。
 */
export function SchoolProvider({ user, children }) {
  const { show } = useToast()
  const [schools, setSchools] = useState([])
  // 本次会话没有手动选过校区时先留空，等定位结果再落定，避免先闪一下其他校区的内容
  const [schoolId, setSchoolIdState] = useState(() =>
    readSource('session') === 'manual' ? getSchoolId() : ''
  )
  const [locating, setLocating] = useState(() => readSource('session') !== 'manual')
  const [loading, setLoading] = useState(true)
  // 定位只在页面生命周期内首次加载时执行一次，避免退出登录后突然跳到别的校区
  const bootstrapped = useRef(false)
  const userSchoolId = user && user.schoolId ? String(user.schoolId) : ''

  const load = useCallback(async () => {
    try {
      const list = await api.schools.list()
      const active = Array.isArray(list) ? list : []
      setSchools(active)
      const inList = (id) => Boolean(id) && active.some((s) => String(s._id) === String(id))
      const labelOf = (id) => (active.find((s) => String(s._id) === String(id)) || {}).name || ''

      const storedId = getSchoolId()
      const source = readSource()
      let next = ''
      // 用户主动切换过的校区优先保留，避免被定位或账号归属覆盖
      if (source === 'manual' && inList(storedId)) next = String(storedId)
      // 账号归属仅作为兜底：定位与上次定位校区都没有时才用
      else if (source === 'geo' && inList(storedId)) next = String(storedId)
      else if (inList(userSchoolId)) next = String(userSchoolId)
      else if (inList(storedId)) next = String(storedId)

      const firstBoot = !bootstrapped.current
      bootstrapped.current = true
      const sessionManual = readSource('session') === 'manual'
      // 每次进入都按定位匹配所在校区：与当前校区不符时以定位为准
      if (firstBoot && !sessionManual && active.length) {
        setLocating(true)
        const nearest = await locateNearestSchool(active)
        setLocating(false)
        if (nearest) {
          next = String(nearest._id)
          writeSource('geo')
          if (String(storedId) !== next) show(`已根据定位进入${nearest.name}`, 'success')
        } else if (!next) {
          next = active[0] ? String(active[0]._id) : ''
          if (next) show(`未获取到定位，已进入${labelOf(next)}`, 'info')
        }
      }
      if (!next) next = active[0] ? String(active[0]._id) : ''
      // 先落盘再更新状态：子页面的 effect 早于 Provider 执行，只有 storage 里已有校区 ID，
      // 首次请求才会带上 X-School-Id，否则会被后端回落到默认校区
      if (next) saveSchoolId(next)
      setSchoolIdState(next)
    } catch (err) {
      console.error('加载校区失败:', err)
      setSchools([])
    } finally {
      setLoading(false)
      setLocating(false)
    }
  }, [show, user, userSchoolId])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    // 定位过程中不清空缓存，否则定位失败时无法回退到上次浏览的校区
    if (schoolId) saveSchoolId(schoolId)
    else if (!locating) clearSchoolId()
  }, [schoolId, locating])

  // 兜底：校区列表重新加载后，若缓存中的校区 ID 丢失（例如旧版本清登录态时被一并清空），
  // 按内存中仍然有效的校区写回，避免后续请求缺少 X-School-Id 被后端回落到默认校区
  useEffect(() => {
    if (!schoolId || !schools.length) return
    if (getSchoolId() === String(schoolId)) return
    saveSchoolId(schoolId)
  }, [schoolId, schools])

  const applySchool = useCallback((id, source) => {
    const next = String(id)
    // 同步写入 storage：子组件的 effect 先于 Provider 执行，
    // 若等 effect 再写，切换校区后的首次请求仍会带上旧校区 ID
    if (next) saveSchoolId(next)
    if (source) writeSource(source)
    setSchoolIdState(next)
  }, [])

  // 用户主动选择校区（下拉切换），本次浏览会话内不再被定位结果覆盖
  const setSchool = useCallback(
    (id) => {
      applySchool(id, 'manual')
    },
    [applySchool]
  )

  const value = useMemo(
    () => ({
      schools,
      loading,
      locating,
      schoolId,
      currentSchool: schools.find((s) => String(s._id) === String(schoolId)) || null,
      setSchool,
      refresh: load
    }),
    [schools, loading, locating, schoolId, setSchool, load]
  )

  return <SchoolContext.Provider value={value}>{children}</SchoolContext.Provider>
}

export function useSchool() {
  const ctx = useContext(SchoolContext)
  if (!ctx) throw new Error('useSchool 必须在 SchoolProvider 内使用')
  return ctx
}
