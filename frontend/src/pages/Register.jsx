import { useState, useEffect, useMemo } from 'react'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import { api } from '../services/api'
import { wgs84ToGcj02 } from '../services/coord'
import { distanceMeters } from '../services/geo'
import { provinceOptions } from '../utils/provinces'
import { isEmail, normalizeEmail } from '../utils/email'
import Icon from '../components/Icon'

// 定位点与校区中心的距离在此范围内才自动预选，避免跨城市误绑校区
const GEO_MAX_DISTANCE_KM = 8

// 按浏览器定位匹配最近校区；定位被拒、不支持或超出范围时返回 null
function nearestSchoolByLocation(list) {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return resolve(null)
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return resolve(null)
        // 浏览器 GPS 为 WGS-84，校区坐标为高德 GCJ-02
        const point = wgs84ToGcj02(latitude, longitude)
        let nearest = null
        let nearestMeters = Infinity
        list.forEach((school) => {
          const meters = distanceMeters(point, school.center)
          if (meters === null || !Number.isFinite(meters)) return
          if (meters < nearestMeters) {
            nearestMeters = meters
            nearest = school
          }
        })
        return resolve(nearest && nearestMeters <= GEO_MAX_DISTANCE_KM * 1000 ? nearest : null)
      },
      () => resolve(null),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 5 * 60 * 1000 }
    )
  })
}

function Register() {
  const [formData, setFormData] = useState({
    username: '',
    password: '',
    confirmPassword: '',
    nickname: '',
    studentId: '',
    email: '',
    schoolId: '',
    inviteCode: ''
  })
  const [schools, setSchools] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  // 校区选择器：搜索 + 省份筛选 + 找不到学校时用当前位置自建
  const [pickerOpen, setPickerOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [provinceFilter, setProvinceFilter] = useState('')
  const [customSchool, setCustomSchool] = useState(null)
  const [customName, setCustomName] = useState('')
  const [customCoords, setCustomCoords] = useState(null)
  const [locating, setLocating] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()
  const rawRedirect = new URLSearchParams(location.search).get('redirect') || ''
  const redirect =
    rawRedirect.startsWith('/') && !rawRedirect.startsWith('//') ? rawRedirect : '/'
  const loginPath = `/login${redirect !== '/' ? `?redirect=${encodeURIComponent(redirect)}` : ''}`

  useEffect(() => {
    let cancelled = false
    api.schools
      .list()
      .then(async (list) => {
        const active = Array.isArray(list) ? list : []
        if (cancelled) return
        setSchools(active)
        if (!active.length) return
        // 已按定位或主动选择过校区时沿用；否则重新按定位匹配，
        // 不再默认为校区列表第一个，避免新用户被静默绑定到其他学校
        const source = localStorage.getItem('schoolSource')
        const saved = localStorage.getItem('schoolId')
        const savedPick = active.find((s) => String(s._id) === String(saved))
        if (savedPick && (source === 'geo' || source === 'manual')) {
          setFormData((prev) => ({ ...prev, schoolId: savedPick._id }))
          return
        }
        const nearest = await nearestSchoolByLocation(active)
        if (cancelled || !nearest) return
        setFormData((prev) => ({ ...prev, schoolId: nearest._id }))
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  const provinceChoices = useMemo(() => provinceOptions(schools), [schools])
  const pickedSchool = schools.find((item) => String(item._id) === String(formData.schoolId)) || null
  // 关键词同时匹配校名、地址、省份与编码
  const filteredSchools = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    return schools.filter((school) => {
      if (provinceFilter && (school.province || '') !== provinceFilter) return false
      if (!keyword) return true
      return [school.name, school.address, school.province, school.code]
        .map((value) => String(value || '').toLowerCase())
        .some((value) => value.includes(keyword))
    })
  }, [schools, query, provinceFilter])

  const pickSchool = (school) => {
    setFormData((prev) => ({ ...prev, schoolId: school._id }))
    setCustomSchool(null)
    setPickerOpen(false)
  }

  // 找不到自己的学校：直接用浏览器定位拿到学校坐标，无需库里已有该学校
  const locateMySchool = () => {
    setError('')
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setError('当前浏览器不支持定位，可以选择已有校区，或填写邀请码注册')
      return
    }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const point = wgs84ToGcj02(position.coords.latitude, position.coords.longitude)
        setCustomCoords(point)
        setLocating(false)
      },
      () => {
        setLocating(false)
        setError('没拿到定位，请允许浏览器获取位置后重试')
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    )
  }

  const applyCustomSchool = () => {
    const name = customName.trim()
    if (!name || !customCoords) return
    setCustomSchool({ name, lat: customCoords.lat, lng: customCoords.lng })
    setFormData((prev) => ({ ...prev, schoolId: '' }))
    setPickerOpen(false)
  }

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value })
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')

    if (formData.password !== formData.confirmPassword) {
      setError('两次密码输入不一致')
      return
    }

    // 邮箱选填，但填了就必须合法：它是找回密码的唯一途径
    if (formData.email.trim() && !isEmail(formData.email)) {
      setError('邮箱格式不正确，请检查后再注册')
      return
    }

    if (!formData.schoolId && !formData.inviteCode && !customSchool) {
      setError('请选择所属校区；找不到自己的学校时，可点「找不到我的学校」用当前位置定位')
      return
    }

    setLoading(true)
    try {
      const { confirmPassword, ...data } = formData
      // 邮箱留空时不提交，避免写入空字符串占用唯一索引
      if (data.email) data.email = normalizeEmail(data.email)
      else delete data.email
      // 自建学校：库里没有也能用坐标完成注册与地图定位
      if (customSchool && !formData.inviteCode && !formData.schoolId) {
        data.customSchool = customSchool
      }
      await api.auth.register(data)
      navigate(loginPath)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="auth-wrap">
      <div className="auth-brand">
        <div className="auth-logo">
          <Icon name="sparkles" size={32} />
        </div>
        <h1 className="auth-title">创建账号</h1>
        <p className="auth-sub">加入寻宝，开启你的校园探索之旅</p>
      </div>

      <div className="auth-card">
        {error && <div className="error">{error}</div>}
        <form onSubmit={handleSubmit}>
          <div className="input-group">
            <label>用户名</label>
            <input
              type="text"
              name="username"
              value={formData.username}
              onChange={handleChange}
              placeholder="用于登录的用户名"
              autoComplete="username"
              required
            />
          </div>
          <div className="input-group">
            <label>昵称</label>
            <input
              type="text"
              name="nickname"
              value={formData.nickname}
              onChange={handleChange}
              placeholder="在排行榜展示的昵称"
              required
            />
          </div>
          <div className="input-group">
            <label>学号（选填）</label>
            <input
              type="text"
              name="studentId"
              value={formData.studentId}
              onChange={handleChange}
              placeholder="请输入学号"
            />
          </div>
          <div className="input-group">
            <label>邮箱（选填，用于找回密码）</label>
            <input
              type="email"
              name="email"
              value={formData.email}
              onChange={handleChange}
              placeholder="例如 stu001@example.com"
              autoComplete="email"
            />
            <span className="upload-hint">
              填写后忘记密码可通过邮箱验证码自助重置；也可以稍后在个人中心绑定。
            </span>
          </div>
          <div className="input-group">
            <label>所属校区</label>
            <button
              type="button"
              className="school-pick-trigger"
              onClick={() => setPickerOpen((open) => !open)}
              aria-expanded={pickerOpen}
            >
              <span className="grow">
                {pickedSchool
                  ? pickedSchool.name
                  : customSchool
                    ? `我的学校：${customSchool.name}（自建）`
                    : '搜索并选择我的学校'}
              </span>
              <Icon name={pickerOpen ? 'close' : 'search'} size={15} />
            </button>
            {!pickedSchool && !customSchool && (
              <span className="upload-hint">
                {formData.inviteCode
                  ? '已填写邀请码，将以邀请码对应的校区为准。'
                  : '可按学校名称或省份搜索；找不到自己的学校时，用「我的学校不在列表里」定位即可。'}
              </span>
            )}

            {pickerOpen && (
              <div className="school-pick-panel">
                <div className="row" style={{ gap: '8px', flexWrap: 'wrap' }}>
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="搜索学校名称 / 城市"
                    aria-label="搜索学校"
                    style={{ flex: '1 1 140px' }}
                  />
                  <select
                    value={provinceFilter}
                    onChange={(e) => setProvinceFilter(e.target.value)}
                    aria-label="按省份筛选"
                    style={{ maxWidth: '150px' }}
                  >
                    <option value="">全部省份</option>
                    {provinceChoices.map((province) => (
                      <option key={province} value={province}>
                        {province}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="school-pick-list">
                  {filteredSchools.length === 0 ? (
                    <p className="upload-hint" style={{ margin: '6px 0' }}>
                      没搜到匹配的学校，可用下面的方式定位你的学校。
                    </p>
                  ) : (
                    filteredSchools.map((school) => (
                      <button
                        key={school._id}
                        type="button"
                        className={`school-pick-item ${
                          String(school._id) === String(formData.schoolId) ? 'active' : ''
                        }`}
                        onClick={() => pickSchool(school)}
                      >
                        <strong>{school.name}</strong>
                        <span>
                          {school.province || '省份未设置'}
                          {school.address ? ` · ${school.address}` : ''}
                        </span>
                      </button>
                    ))
                  )}
                </div>

                <div className="school-pick-self">
                  <strong>我的学校不在列表里</strong>
                  <input
                    type="text"
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    placeholder="填写学校名称，例如：某某职业技术学院"
                    maxLength={40}
                  />
                  <div className="row" style={{ gap: '8px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={locateMySchool}
                      disabled={locating}
                    >
                      <Icon name="location" size={15} />
                      {locating ? '定位中…' : customCoords ? '重新定位' : '用当前位置定位'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={applyCustomSchool}
                      disabled={!customName.trim() || !customCoords}
                    >
                      使用这所学校
                    </button>
                  </div>
                  <span className="upload-hint">
                    当前站在你学校门口时定位最准。库里没有这所学校也没关系：我们只用这个坐标给你显
                    示地图定位，宝藏内容由学校管理员后续补充。
                  </span>
                  {customCoords && (
                    <span className="upload-hint">
                      已获取坐标：{customCoords.lat.toFixed(5)}, {customCoords.lng.toFixed(5)}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
          <div className="input-group">
            <label>学校邀请码（选填）</label>
            <input
              type="text"
              name="inviteCode"
              value={formData.inviteCode}
              onChange={handleChange}
              placeholder="填写后自动加入对应学校"
              autoComplete="off"
            />
            {formData.inviteCode && (
              <span className="upload-hint">邀请码优先于上方校区选择，请注意核对。</span>
            )}
          </div>
          <div className="input-group">
            <label>密码</label>
            <input
              type="password"
              name="password"
              value={formData.password}
              onChange={handleChange}
              placeholder="请设置密码"
              autoComplete="new-password"
              required
            />
          </div>
          <div className="input-group">
            <label>确认密码</label>
            <input
              type="password"
              name="confirmPassword"
              value={formData.confirmPassword}
              onChange={handleChange}
              placeholder="请再次输入密码"
              autoComplete="new-password"
              required
            />
          </div>
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? '注册中…' : '注册'}
          </button>
        </form>

        <p className="auth-switch">
          已有账号？<Link to={loginPath}>立即登录</Link>
        </p>
      </div>
    </div>
  )
}

export default Register
