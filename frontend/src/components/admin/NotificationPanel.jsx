import { useEffect, useState } from 'react'
import { api } from '../../services/api'
import Icon from '../Icon'
import { useToast } from '../Toast'

const initialForm = { title: '', content: '', type: 'system', link: '' }

// 后台：发布系统/活动通知，查看已读人数并支持撤回
function NotificationPanel() {
  const { show } = useToast()
  const [form, setForm] = useState(initialForm)
  const [data, setData] = useState({ items: [], totalUsers: 0 })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [showForm, setShowForm] = useState(false)

  const load = async () => {
    try {
      const result = await api.notifications.adminList()
      setData({
        items: Array.isArray(result.items) ? result.items : [],
        totalUsers: result.totalUsers || 0
      })
    } catch (err) {
      show(err.message || '加载通知失败', 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (!form.title.trim()) return
    setSaving(true)
    try {
      await api.notifications.create({
        title: form.title,
        content: form.content,
        type: form.type,
        link: form.link
      })
      show('通知已发布，校区用户会立即收到', 'success')
      setForm(initialForm)
      setShowForm(false)
      await load()
    } catch (err) {
      show(err.message || '发布失败', 'error')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (id) => {
    if (!window.confirm('确定撤回这条通知吗？')) return
    try {
      await api.notifications.remove(id)
      show('已撤回', 'success')
      await load()
    } catch (err) {
      show(err.message || '撤回失败', 'error')
    }
  }

  return (
    <>
      <div className="row between" style={{ margin: '0 0 12px' }}>
        <h3 style={{ fontSize: '16px' }}>通知管理</h3>
        <button className="btn btn-primary btn-sm" onClick={() => setShowForm(true)}>
          <Icon name="bell" size={15} /> 发布通知
        </button>
      </div>

      {showForm && (
        <div className="modal-backdrop" onClick={() => setShowForm(false)}>
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <h3 className="card-title">
              <Icon name="bell" size={17} /> 发布通知
            </h3>
        <form onSubmit={handleSubmit}>
          <div className="input-group">
            <label>标题 *</label>
            <input
              type="text"
              value={form.title}
              maxLength={60}
              required
              placeholder="如：今晚 19:00 校园寻宝限时活动开启"
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </div>
          <div className="input-group">
            <label>正文</label>
            <textarea
              rows={3}
              maxLength={500}
              value={form.content}
              placeholder="活动时间、集合地点、奖励说明等"
              onChange={(e) => setForm({ ...form, content: e.target.value })}
            />
          </div>
          <div className="field-row">
            <div className="input-group">
              <label>类型</label>
              <select
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value })}
              >
                <option value="system">系统通知</option>
                <option value="activity">活动通知</option>
              </select>
            </div>
            <div className="input-group">
              <label>跳转页面（选填）</label>
              <input
                type="text"
                value={form.link}
                maxLength={200}
                placeholder="/map 或 /shop"
                onChange={(e) => setForm({ ...form, link: e.target.value })}
              />
            </div>
          </div>
          <div className="row between">
            <span className="muted" style={{ fontSize: '12px' }}>
              发布后当前校区所有用户都会收到
            </span>
            <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
              <Icon name="bell" size={15} /> {saving ? '发布中…' : '发布通知'}
            </button>
          </div>
        </form>
          </div>
        </div>
      )}

      <div className="row between" style={{ margin: '18px 0 10px' }}>
        <h3 style={{ fontSize: '16px' }}>已发布通知</h3>
        <span className="muted" style={{ fontSize: '12px' }}>
          校区用户 {data.totalUsers} 人
        </span>
      </div>

      {loading ? (
        <div className="card muted">加载中…</div>
      ) : data.items.length === 0 ? (
        <div className="card">
          <p className="muted" style={{ fontSize: '13px' }}>
            还没有发布过通知。
          </p>
        </div>
      ) : (
        data.items.map((item) => (
          <div key={item._id} className="admin-item">
            <div className="admin-item-head">
              <div className="grow">
                <div style={{ fontWeight: 700, fontSize: '15px' }}>
                  {item.title}
                  <span
                    className={`badge ${item.type === 'activity' ? 'badge-success' : 'badge-muted'}`}
                    style={{ marginLeft: 8 }}
                  >
                    {item.type === 'activity' ? '活动' : '系统'}
                  </span>
                </div>
                {item.content && <div className="admin-meta">{item.content}</div>}
                <div className="admin-meta">
                  {new Date(item.createdAt).toLocaleString('zh-CN')} · 已读 {item.readCount}/
                  {data.totalUsers}
                  {item.link ? ` · 跳转 ${item.link}` : ''}
                </div>
              </div>
              <div className="admin-item-actions">
                <button
                  className="btn btn-danger btn-sm"
                  onClick={() => handleDelete(item._id)}
                >
                  撤回
                </button>
              </div>
            </div>
          </div>
        ))
      )}
    </>
  )
}

export default NotificationPanel
