import { useState, useEffect } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { api } from '../services/api'
import Icon from '../components/Icon'

function Register() {
  const [formData, setFormData] = useState({
    username: '',
    password: '',
    confirmPassword: '',
    nickname: '',
    studentId: '',
    schoolId: '',
    inviteCode: ''
  })
  const [schools, setSchools] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()

  useEffect(() => {
    api.schools
      .list()
      .then((list) => {
        const active = Array.isArray(list) ? list : []
        setSchools(active)
        const saved = localStorage.getItem('schoolId')
        const pick = active.find((s) => String(s._id) === String(saved)) || active[0]
        if (pick) setFormData((prev) => ({ ...prev, schoolId: pick._id }))
      })
      .catch(() => {})
  }, [])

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

    setLoading(true)
    try {
      const { confirmPassword, ...data } = formData
      await api.auth.register(data)
      navigate('/login')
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
          {schools.length > 0 && (
            <div className="input-group">
              <label>所属校区</label>
              <select name="schoolId" value={formData.schoolId} onChange={handleChange} required>
                {schools.map((school) => (
                  <option key={school._id} value={school._id}>
                    {school.name}
                  </option>
                ))}
              </select>
            </div>
          )}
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
          已有账号？<Link to="/login">立即登录</Link>
        </p>
      </div>
    </div>
  )
}

export default Register
