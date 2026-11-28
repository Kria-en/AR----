import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../services/api'
import { useToast } from '../components/Toast'
import Icon from '../components/Icon'

// 站内通知：列表、未读数、全部已读、标记已读并跳转
function Notifications() {
  const { show } = useToast()
  const navigate = useNavigate()
  const [items, setItems] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('all')

  const load = async () => {
    try {
      const data = await api.notifications.list()
      setItems(Array.isArray(data.items) ? data.items : [])
      setUnreadCount(data.unreadCount || 0)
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

  const handleOpen = async (item) => {
    if (!item.read) {
      try {
        await api.notifications.read(item._id)
        setItems((prev) => prev.map((row) => (row._id === item._id ? { ...row, read: true } : row)))
        setUnreadCount((prev) => Math.max(0, prev - 1))
      } catch (err) {
        // 标记失败不阻断跳转
      }
    }
    if (item.link) navigate(item.link)
  }

  const handleReadAll = async () => {
    if (unreadCount === 0) return
    try {
      await api.notifications.readAll()
      setItems((prev) => prev.map((row) => ({ ...row, read: true })))
      setUnreadCount(0)
      show('已全部标记为已读', 'success')
    } catch (err) {
      show(err.message || '操作失败', 'error')
    }
  }

  const visible = filter === 'unread' ? items.filter((item) => !item.read) : items

  return (
    <div className="page">
      <div className="page-head">
        <h1 className="page-title">消息通知</h1>
        <p className="page-sub">{unreadCount > 0 ? `${unreadCount} 条未读` : '暂无未读消息'}</p>
      </div>

      <div className="row between mb-16">
        <div className="tabs" style={{ marginBottom: 0 }}>
          <button
            className={`tab ${filter === 'all' ? 'active' : ''}`}
            onClick={() => setFilter('all')}
          >
            全部
          </button>
          <button
            className={`tab ${filter === 'unread' ? 'active' : ''}`}
            onClick={() => setFilter('unread')}
          >
            未读 {unreadCount > 0 ? `(${unreadCount})` : ''}
          </button>
        </div>
        <button
          className="btn btn-secondary btn-sm"
          onClick={handleReadAll}
          disabled={unreadCount === 0}
        >
          <Icon name="check" size={15} /> 全部已读
        </button>
      </div>

      {loading ? (
        <div className="card muted">加载中…</div>
      ) : visible.length === 0 ? (
        <div className="card">
          <p className="muted" style={{ fontSize: '13px' }}>
            {filter === 'unread' ? '没有未读通知。' : '还没有收到通知。'}
          </p>
        </div>
      ) : (
        visible.map((item) => (
          <button
            key={item._id}
            className={`notice-item ${item.read ? '' : 'unread'}`}
            onClick={() => handleOpen(item)}
          >
            <span className={`notice-icon ${item.type === 'activity' ? 'activity' : ''}`}>
              <Icon name={item.type === 'activity' ? 'gift' : 'bell'} size={18} />
            </span>
            <span className="grow" style={{ textAlign: 'left' }}>
              <span className="notice-title">
                {item.title}
                <span
                  className={`badge ${item.type === 'activity' ? 'badge-success' : 'badge-muted'}`}
                  style={{ marginLeft: 6 }}
                >
                  {item.type === 'activity' ? '活动' : '系统'}
                </span>
                {!item.read && <i className="notice-dot" />}
              </span>
              {item.content && <span className="notice-content">{item.content}</span>}
              <span className="notice-time">
                {new Date(item.createdAt).toLocaleString('zh-CN')}
                {item.link ? ' · 点击查看' : ''}
              </span>
            </span>
            <Icon name="chevron" size={16} className="notice-arrow" />
          </button>
        ))
      )}
    </div>
  )
}

export default Notifications
