import { useEffect, useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { api } from '../services/api'
import Icon from './Icon'

const navItems = [
  { id: 'home', label: '首页', path: '/', icon: 'home' },
  { id: 'map', label: '地图', path: '/map', icon: 'map' },
  { id: 'ar', label: 'AR', path: '/ar', icon: 'scan', fab: true },
  { id: 'leaderboard', label: '排行', path: '/leaderboard', icon: 'trophy' },
  { id: 'profile', label: '我的', path: '/profile', icon: 'user' }
]

function NavBar() {
  const navigate = useNavigate()
  const location = useLocation()
  const [unread, setUnread] = useState(0)

  // 通知未读数：进入页面时刷新，之后每分钟轮询一次
  useEffect(() => {
    let active = true
    const load = () =>
      api.notifications
        .list()
        .then((data) => {
          if (active) setUnread(data && data.unreadCount ? data.unreadCount : 0)
        })
        .catch(() => {})
    load()
    const timer = setInterval(load, 60000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [location.pathname])

  const activeTab = (() => {
    const path = location.pathname
    if (path === '/') return 'home'
    if (path.startsWith('/map')) return 'map'
    if (path.startsWith('/ar')) return 'ar'
    if (path.startsWith('/leaderboard')) return 'leaderboard'
    if (path.startsWith('/profile')) return 'profile'
    return ''
  })()

  return (
    <nav className="nav-bar">
      <button
        className={`nav-bell ${location.pathname.startsWith('/notifications') ? 'active' : ''}`}
        onClick={() => navigate('/notifications')}
        aria-label="通知"
      >
        <Icon name="bell" size={20} />
        {unread > 0 && <span className="nav-bell-dot">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {navItems.map((item) => {
        const active = activeTab === item.id
        if (item.fab) {
          return (
            <button
              key={item.id}
              className="nav-fab"
              onClick={() => navigate(item.path)}
              aria-label="AR识别"
              style={{ background: 'transparent', border: 'none' }}
            >
              <span className={`nav-fab-inner ${active ? 'active' : ''}`}>
                <Icon name={item.icon} />
              </span>
            </button>
          )
        }
        return (
          <button
            key={item.id}
            className={`nav-item ${active ? 'active' : ''}`}
            onClick={() => navigate(item.path)}
            aria-label={item.label}
          >
            <Icon name={item.icon} />
            <span>{item.label}</span>
          </button>
        )
      })}
    </nav>
  )
}

export default NavBar
