import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api } from '../services/api'

const SchoolContext = createContext(null)

/**
 * 多校区上下文：负责加载启用校区并维护当前校区。
 * 选中优先级：localStorage.schoolId → 用户归属校区 → 列表第一个。
 */
export function SchoolProvider({ user, children }) {
  const [schools, setSchools] = useState([])
  const [schoolId, setSchoolIdState] = useState(() => localStorage.getItem('schoolId') || '')
  const [loading, setLoading] = useState(true)
  const userSchoolId = user && user.schoolId ? String(user.schoolId) : ''

  const load = useCallback(async () => {
    try {
      const list = await api.schools.list()
      const active = Array.isArray(list) ? list : []
      setSchools(active)
      setSchoolIdState((prev) => {
        if (prev && active.some((s) => String(s._id) === String(prev))) return String(prev)
        if (userSchoolId && active.some((s) => String(s._id) === userSchoolId)) return userSchoolId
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
    if (schoolId) localStorage.setItem('schoolId', schoolId)
    else localStorage.removeItem('schoolId')
  }, [schoolId])

  const setSchool = useCallback((id) => {
    const next = String(id)
    // 同步写入 localStorage：子组件的 effect 先于 Provider 执行，
    // 若等 effect 再写，切换校区后的首次请求仍会带上旧校区 ID
    if (next) localStorage.setItem('schoolId', next)
    setSchoolIdState(next)
  }, [])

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
