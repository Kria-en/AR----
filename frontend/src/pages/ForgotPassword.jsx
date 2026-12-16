import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../services/api'
import Icon from '../components/Icon'

// 重发验证码倒计时（秒），与后端 60 秒冷却保持一致
const RESEND_SECONDS = 60

function ForgotPassword() {
  const [step, setStep] = useState('account')
  const [account, setAccount] = useState('')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(false)
  const [countdown, setCountdown] = useState(0)
  const navigate = useNavigate()

  // 重发倒计时：归零前不允许再次请求验证码
  useEffect(() => {
    if (countdown <= 0) return undefined
    const timer = setTimeout(() => setCountdown((value) => value - 1), 1000)
    return () => clearTimeout(timer)
  }, [countdown])

  const sendCode = async (silent = false) => {
    const value = account.trim()
    if (!value) {
      setError('请填写用户名或邮箱')
      return
    }
    setError('')
    if (!silent) setLoading(true)
    try {
      const data = await api.auth.forgotPassword(value)
      setStep('reset')
      setCountdown(RESEND_SECONDS)
      setNotice(
        (data && data.message) || '如果该账号已绑定邮箱，验证码已发送，请查收'
      )
    } catch (err) {
      setError(err.message || '验证码发送失败，请稍后重试')
    } finally {
      if (!silent) setLoading(false)
    }
  }

  const handleReset = async (event) => {
    event.preventDefault()
    setError('')
    if (code.trim().length !== 6) {
      setError('请输入 6 位数字验证码')
      return
    }
    if (password.length < 6) {
      setError('密码至少 6 位')
      return
    }
    if (password !== confirm) {
      setError('两次密码输入不一致')
      return
    }
    setLoading(true)
    try {
      await api.auth.resetPassword({ account: account.trim(), code: code.trim(), password })
      setStep('done')
    } catch (err) {
      setError(err.message || '重置密码失败，请稍后重试')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="auth-wrap">
      <div className="auth-brand">
        <div className="auth-logo">
          <Icon name="shield" size={32} />
        </div>
        <h1 className="auth-title">找回密码</h1>
        <p className="auth-sub">
          {step === 'done' ? '密码已重置，可以重新登录了' : '通过绑定邮箱接收验证码重置密码'}
        </p>
      </div>

      <div className="auth-card">
        {error && <div className="error">{error}</div>}
        {notice && step !== 'done' && <div className="upload-hint">{notice}</div>}

        {step === 'done' ? (
          <>
            <p className="upload-hint">新密码已生效，该账号其他设备上的登录也已失效。</p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => navigate('/login', { replace: true })}
            >
              去登录
            </button>
          </>
        ) : (
          <form onSubmit={handleReset}>
            <div className="input-group">
              <label>用户名或邮箱</label>
              <input
                type="text"
                value={account}
                onChange={(event) => setAccount(event.target.value)}
                placeholder="注册时的用户名，或已绑定的邮箱"
                autoComplete="username"
                readOnly={step === 'reset'}
                required
              />
              {step === 'account' && (
                <span className="upload-hint">
                  需要先在个人中心绑定邮箱，才能通过邮箱找回密码；未绑定请让学校管理员重置。
                </span>
              )}
            </div>

            {step === 'reset' && (
              <>
                <div className="input-group">
                  <label>邮箱验证码</label>
                  <input
                    type="text"
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                    placeholder="请输入 6 位验证码"
                    inputMode="numeric"
                    maxLength={6}
                    autoComplete="one-time-code"
                    required
                  />
                  <span className="upload-hint">
                    {countdown > 0 ? `${countdown} 秒后可重新发送` : '没收到？可重新发送验证码'}
                  </span>
                </div>
                <div className="input-group">
                  <label>新密码</label>
                  <input
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="至少 6 位"
                    autoComplete="new-password"
                    required
                  />
                </div>
                <div className="input-group">
                  <label>确认新密码</label>
                  <input
                    type="password"
                    value={confirm}
                    onChange={(event) => setConfirm(event.target.value)}
                    placeholder="请再次输入新密码"
                    autoComplete="new-password"
                    required
                  />
                </div>
              </>
            )}

            {step === 'account' ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => sendCode()}
                disabled={loading}
              >
                {loading ? '发送中…' : '发送验证码'}
              </button>
            ) : (
              <div className="grid-2">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => sendCode(true)}
                  disabled={countdown > 0 || loading}
                >
                  {countdown > 0 ? `${countdown} 秒后重发` : '重新发送'}
                </button>
                <button type="submit" className="btn btn-primary" disabled={loading}>
                  {loading ? '提交中…' : '重置密码'}
                </button>
              </div>
            )}
          </form>
        )}

        <p className="auth-switch">
          <Link to="/login">返回登录</Link>
        </p>
      </div>
    </div>
  )
}

export default ForgotPassword
