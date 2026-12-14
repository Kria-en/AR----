import { useEffect, useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { io } from 'socket.io-client'
import { api } from '../services/api'
import { getToken } from '../services/authStorage'
import Icon from './Icon'

const navItems = [
  { id: 'home', label: '首页', path: '/', icon: 'home' },
  { id: 'map', label: '地图', path: '/map', icon: 'map' },
  { id: 'ar', label: 'AR', path: '/ar', icon: 'scan', fab: true },
  { id: 'leaderboard', label: '排行', path: '/leaderboard', icon: 'trophy' },
  { id: 'profile', label: '我的', path: '/profile', icon: 'user' }
]

function NavBar({ user }) {
  const navigate = useNavigate()
  const location = useLocation()
  const [unread, setUnread] = useState(0)
  const [chatUnread, setChatUnread] = useState(0)

  // 通知与聊天未读数：进入页面时刷新，之后每分钟轮询一次
  useEffect(() => {
    let active = true
    const load = () => {
      if (!user || !getToken()) return
      api.notifications
        .list()
        .then((data) => {
          if (active) setUnread(data && data.unreadCount ? data.unreadCount : 0)
        })
        .catch(() => {})
      api.chat
        .conversations()
        .then((list) => {
          if (!active) return
          const total = (Array.isArray(list) ? list : []).reduce(
            (sum, item) => sum + (item.unread || 0),
            0
          )
          setChatUnread(total)
        })
        .catch(() => {})
    }
    load()
    const timer = setInterval(load, 60000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [location.pathname, user])

  // 实时房间：新通知与聊天消息即时更新角标
  useEffect(() => {
    const token = getToken()
    if (!user || !token) return undefined
    const socket = io()
    // chat:join 同时加入个人房间与校区房间，兼顾私聊未读与通知推送
    socket.emit('chat:join', { token })
    socket.on('notification:new', () => {
      api.notifications
        .list()
        .then((data) => setUnread(data && data.unreadCount ? data.unreadCount : 0))
        .catch(() => {})
    })
    socket.on('chat:message', () => {
      api.chat
        .conversations()
        .then((list) =>
          setChatUnread(
            (Array.isArray(list) ? list : []).reduce((sum, item) => sum + (item.unread || 0), 0)
          )
        )
        .catch(() => {})
    })
    return () => socket.disconnect()
  }, [user])

  const activeTab = (() => {
    const path = location.pathname
    if (path === '/') return 'home'
    if (path.startsWith('/map')) return 'map'
    if (path.startsWith('/ar')) return 'ar'
    if (path.startsWith('/leaderboard')) return 'leaderboard'
    if (path.startsWith('/profile')) return 'profile'
    return ''
  })()

  // 聊天页与后台页面隐藏悬浮快捷按钮，避免遮挡输入框、表单按钮；游客不展示需登录的入口
  const showQuickActions =
    Boolean(user) &&
    !location.pathname.startsWith('/chat') &&
    !location.pathname.startsWith('/admin')

  return (
    <nav className="nav-bar">
      {showQuickActions && (
        <>
          <button
            className={`nav-chat ${location.pathname.startsWith('/chat') ? 'active' : ''}`}
            onClick={() => navigate('/chat')}
            aria-label="消息"
          >
            <Icon name="chat" size={20} />
            {chatUnread > 0 && (
              <span className="nav-bell-dot">{chatUnread > 99 ? '99+' : chatUnread}</span>
            )}
          </button>
          <button
            className={`nav-bell ${
              location.pathname.startsWith('/notifications') ? 'active' : ''
            }`}
            onClick={() => navigate('/notifications')}
            aria-label="通知"
          >
            <Icon name="bell" size={20} />
            {unread > 0 && <span className="nav-bell-dot">{unread > 99 ? '99+' : unread}</span>}
          </button>
        </>
      )}
      {navItems.map((item) => {
        const active = activeTab === item.id
        if (item.fab) {
          // AR 需要登录：游客点击后跳登录页，登录成功自动回到识别页
          const fabTarget = user ? item.path : '/login?redirect=%2Far'
          return (
            <button
              key={item.id}
              className="nav-fab"
              onClick={() => navigate(fabTarget)}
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
