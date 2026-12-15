import { useEffect, useState, useRef } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { io } from 'socket.io-client'
import { api } from '../services/api'
import { getToken } from '../services/authStorage'
import Icon from './Icon'
import '../styles/fieldbook.css'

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

  // 游客点 AR：弹出底部选择面板；登录用户保持原逻辑直达 /ar
  const [arSheetOpen, setArSheetOpen] = useState(false)
  // 是否向 history 压入了一条用于「返回键关闭面板」的占位记录
  const arSheetPushed = useRef(false)

  const openArSheet = () => {
    if (arSheetOpen || arSheetPushed.current) return
    setArSheetOpen(true)
    // 压入一条占位历史，使用户按系统返回键时先收回面板，而不是离开当前页
    window.history.pushState({ fbArSheet: true }, '')
    arSheetPushed.current = true
  }

  // 非导航触发的关闭（X / 遮罩 / Esc）：消费掉我们压入的那条历史
  const dismissArSheet = () => {
    if (arSheetPushed.current) {
      arSheetPushed.current = false
      window.history.back()
      return
    }
    setArSheetOpen(false)
  }

  // 返回键 / Esc 关闭面板
  useEffect(() => {
    const onPop = () => {
      arSheetPushed.current = false
      setArSheetOpen(false)
    }
    const onKey = (event) => {
      if (event.key === 'Escape' && arSheetOpen) dismissArSheet()
    }
    window.addEventListener('popstate', onPop)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('popstate', onPop)
      window.removeEventListener('keydown', onKey)
    }
  }, [arSheetOpen])

  // 切路由时关闭面板：不调用 history.back，避免撤销用户刚触发的导航
  useEffect(() => {
    if (arSheetOpen) {
      arSheetPushed.current = false
      setArSheetOpen(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname])

  // 面板打开时锁定背景滚动，关闭后恢复
  useEffect(() => {
    if (!arSheetOpen) return undefined
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [arSheetOpen])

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
          // 登录用户保持原逻辑直达识别页；游客弹出选择面板（免登录试玩 / 登录后实地识别）
          return (
            <button
              key={item.id}
              className="nav-fab"
              onClick={() => (user ? navigate(item.path) : openArSheet())}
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

      {arSheetOpen && (
        <div className="fb-ar-sheet-backdrop" onClick={dismissArSheet}>
          <div
            className="fb-ar-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="选择探索方式"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="fb-ar-sheet-grab" />
            <button
              type="button"
              className="fb-ar-sheet-close"
              onClick={dismissArSheet}
              aria-label="关闭"
            >
              <Icon name="close" size={18} />
            </button>
            <div className="fb-ar-sheet-title">选择探索方式</div>
            <div className="fb-ar-sheet-sub">
              游客可先免登录体验样图识别；实地寻宝需登录账号，并授权相机与定位
            </div>

            <button
              type="button"
              className="fb-ar-option fb-ar-option-primary"
              onClick={() => {
                dismissArSheet()
                navigate('/try')
              }}
            >
              <span className="fb-ar-option-icon">
                <Icon name="sparkles" size={22} />
              </span>
              <span className="fb-ar-option-main">
                <span className="fb-ar-option-name">免登录样图探索</span>
                <span className="fb-ar-option-desc">无需登录 · 无需相机 · 无需定位</span>
              </span>
              <Icon name="chevron" size={18} />
            </button>

            <button
              type="button"
              className="fb-ar-option"
              onClick={() => {
                dismissArSheet()
                navigate('/login?redirect=%2Far')
              }}
            >
              <span className="fb-ar-option-icon">
                <Icon name="scan" size={22} />
              </span>
              <span className="fb-ar-option-main">
                <span className="fb-ar-option-name">实地 AR 识别</span>
                <span className="fb-ar-option-desc">需登录 · 需相机 · 需定位</span>
              </span>
              <Icon name="chevron" size={18} />
            </button>

            <div className="fb-ar-sheet-foot">
              仅在校园内、靠近宝藏地标时，实地识别才能命中目标
            </div>
          </div>
        </div>
      )}
    </nav>
  )
}

export default NavBar
