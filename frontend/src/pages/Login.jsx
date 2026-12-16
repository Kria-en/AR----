import { useState } from 'react'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import { api } from '../services/api'
import { saveToken, saveUser } from '../services/authStorage'
import { useSchool } from '../context/SchoolContext'
import Icon from '../components/Icon'

function Login({ setUser }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()
  const { schools, setSchool } = useSchool()
  // 登录后回跳地址：仅接受站内路径，避免开放重定向
  const rawRedirect = new URLSearchParams(location.search).get('redirect') || ''
  const redirect =
    rawRedirect.startsWith('/') && !rawRedirect.startsWith('//') ? rawRedirect : '/'

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const data = await api.auth.login({ username, password })
      saveToken(data.token)
      saveUser(data.user)
      setUser(data.user)
      // 登录后回到账号归属校区，避免沿用上一个浏览校区（如游客浏览记录）
      const ownSchoolId = data.user && data.user.schoolId ? String(data.user.schoolId) : ''
      if (ownSchoolId && schools.some((s) => String(s._id) === ownSchoolId)) {
        setSchool(ownSchoolId)
      }
      navigate(redirect, { replace: true })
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
          <Icon name="scan" size={34} />
        </div>
        <h1 className="auth-title">校园AR寻宝</h1>
        <p className="auth-sub">举起镜头，发现校园里的隐藏宝藏</p>
      </div>

      <div className="auth-card">
        {error && <div className="error">{error}</div>}
        <form onSubmit={handleSubmit}>
          <div className="input-group">
            <label>用户名</label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="请输入用户名"
              autoComplete="username"
              required
            />
          </div>
          <div className="input-group">
            <label>密码</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="请输入密码"
              autoComplete="current-password"
              required
            />
          </div>
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? '登录中…' : '登录'}
          </button>
        </form>

        <p className="auth-switch">
          <Link to="/forgot-password">忘记密码？</Link>
        </p>
        <p className="auth-switch">
          还没有账号？<Link to={`/register${redirect !== '/' ? `?redirect=${encodeURIComponent(redirect)}` : ''}`}>立即注册</Link>
        </p>
        <p className="auth-switch">
          <Link to="/">先随便逛逛</Link>
        </p>
      </div>

      <p className="auth-hint">
        学校入驻？<Link to="/apply">申请开通学校</Link>
      </p>
    </div>
  )
}

export default Login
