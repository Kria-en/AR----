import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../services/api'
import { useToast } from '../components/Toast'
import Icon from '../components/Icon'

// 站内通知：列表、未读数、标记已读并跳转
function Notifications() {
  const { show } = useToast()
  const navigate = useNavigate()
  const [items, setItems] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [loading, setLoading] = useState(true)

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

  return (
    <div className="page">
      <div className="page-head">
        <h1 className="page-title">消息通知</h1>
        <p className="page-sub">{unreadCount > 0 ? `${unreadCount} 条未读` : '暂无未读消息'}</p>
      </div>

      {loading ? (
        <div className="card muted">加载中…</div>
      ) : items.length === 0 ? (
        <div className="card">
          <p className="muted" style={{ fontSize: '13px' }}>还没有收到通知。</p>
        </div>
      ) : (
        items.map((item) => (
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
                {!item.read && <i className="notice-dot" />}
              </span>
              {item.content && <span className="notice-content">{item.content}</span>}
              <span className="notice-time">
                {new Date(item.createdAt).toLocaleString('zh-CN')}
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
