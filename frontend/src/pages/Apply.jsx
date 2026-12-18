import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../services/api'
import Icon from '../components/Icon'

const emptyForm = {
  name: '',
  code: '',
  address: '',
  contactName: '',
  contactPhone: '',
  contactEmail: '',
  expectedUsers: ''
}

// 学校入驻申请：公开页面，提交后展示受理编号
function Apply() {
  const [form, setForm] = useState(emptyForm)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState(null)

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value })
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const data = await api.schools.apply(form)
      setResult(data)
    } catch (err) {
      setError(err.message || '提交申请失败')
    } finally {
      setLoading(false)
    }
  }

  if (result) {
    return (
      <div className="auth-wrap">
        <div className="auth-brand">
          <div className="auth-logo">
            <Icon name="check" size={32} />
          </div>
          <h1 className="auth-title">申请已提交</h1>
          <p className="auth-sub">受理编号 {result.applicationNo}</p>
        </div>
        <div className="auth-card">
          <p className="upload-hint mb-16">
            我们会尽快审核「{result.name}」的入驻申请。审核通过后会生成校区管理员账号，
            请保持联系电话畅通。受理编号：<strong>{result.applicationNo}</strong>
          </p>
          <Link className="btn btn-primary" to="/login">
            返回登录
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="auth-wrap">
      <div className="auth-brand">
        <div className="auth-logo">
          <Icon name="sparkles" size={32} />
        </div>
        <h1 className="auth-title">申请开通学校</h1>
        <p className="auth-sub">提交后由平台超级管理员审核并开通校区</p>
      </div>

      <div className="auth-card">
        {error && <div className="error">{error}</div>}
        <form onSubmit={handleSubmit}>
          <div className="field-row">
            <div className="input-group">
              <label>学校名称 *</label>
              <input
                type="text"
                name="name"
                value={form.name}
                onChange={handleChange}
                placeholder="如 XX大学"
                required
              />
            </div>
            <div className="input-group">
              <label>学校编码 *</label>
              <input
                type="text"
                name="code"
                value={form.code}
                onChange={handleChange}
                placeholder="如 sample_uni"
                required
              />
            </div>
          </div>
          <div className="input-group">
            <label>学校地址 *</label>
            <input
              type="text"
              name="address"
              value={form.address}
              onChange={handleChange}
              placeholder="用于审核通过后自动定位校区中心"
              required
            />
          </div>
          <div className="field-row">
            <div className="input-group">
              <label>联系人 *</label>
              <input
                type="text"
                name="contactName"
                value={form.contactName}
                onChange={handleChange}
                required
              />
            </div>
            <div className="input-group">
              <label>联系电话 *</label>
              <input
                type="text"
                name="contactPhone"
                value={form.contactPhone}
                onChange={handleChange}
                placeholder="手机或固定电话"
                required
              />
            </div>
          </div>
          <div className="field-row">
            <div className="input-group">
              <label>联系邮箱 *</label>
              <input
                type="email"
                name="contactEmail"
                value={form.contactEmail}
                onChange={handleChange}
                placeholder="例如 school@example.com"
                required
              />
            </div>
            <div className="input-group">
              <label>预计使用人数（选填）</label>
              <input
                type="number"
                min="0"
                name="expectedUsers"
                value={form.expectedUsers}
                onChange={handleChange}
                placeholder="如 2000"
              />
            </div>
          </div>
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? '提交中…' : '提交申请'}
          </button>
        </form>

        <p className="auth-switch">
          已有账号？<Link to="/login">返回登录</Link>
        </p>
      </div>
    </div>
  )
}

export default Apply
