import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { lazy, Suspense, useState, useEffect } from 'react'
import Login from './pages/Login'
import Register from './pages/Register'
import Apply from './pages/Apply'
import Notifications from './pages/Notifications'
import NavBar from './components/NavBar'
import Icon from './components/Icon'
import UpdateBanner from './components/UpdateBanner'
import { ToastProvider } from './components/Toast'
import { SchoolProvider } from './context/SchoolContext'
import { api } from './services/api'
import { isAdminUser } from './services/roles'

// 路由级懒加载：AR/地图/后台等重页面按需下载，降低首屏体积
const Home = lazy(() => import('./pages/Home'))
const Map = lazy(() => import('./pages/Map'))
const AR = lazy(() => import('./pages/AR'))
const Tasks = lazy(() => import('./pages/Tasks'))
const Chapters = lazy(() => import('./pages/Chapters'))
const Activities = lazy(() => import('./pages/Activities'))
const RaceArena = lazy(() => import('./pages/RaceArena'))
const Shop = lazy(() => import('./pages/Shop'))
const MerchantDetail = lazy(() => import('./pages/MerchantDetail'))
const Chat = lazy(() => import('./pages/Chat'))
const Friends = lazy(() => import('./pages/Friends'))
const Leaderboard = lazy(() => import('./pages/Leaderboard'))
const Profile = lazy(() => import('./pages/Profile'))
const Admin = lazy(() => import('./pages/Admin'))
const ARPreview = lazy(() => import('./pages/ARPreview'))
const Journey = lazy(() => import('./pages/Journey'))
const JourneyAR = lazy(() => import('./pages/JourneyAR'))
const TryTrial = lazy(() => import('./pages/TryTrial'))

function PageFallback() {
  return (
    <div className="loading" style={{ minHeight: '60vh' }}>
      <div className="spinner" />
    </div>
  )
}

// 二级页面统一显示左上角返回按钮（底部导航的一级页面除外）
const BACK_ROUTE = /^\/(shop|tasks|chapters|journey|friends|notifications|admin|activities|merchants)(\/|$)/

function Shell({ user, children }) {
  const location = useLocation()
  const navigate = useNavigate()
  const hideNav =
    location.pathname === '/ar-preview' ||
    location.pathname === '/try' ||
    /^\/journey\/[^/]+\/ar$/.test(location.pathname)
  const showBack = BACK_ROUTE.test(location.pathname) && !/\/ar$/.test(location.pathname)

  const goBack = () => {
    // 有站内历史时返回上一页，直接打开链接时回到首页
    if (window.history.state && window.history.state.idx > 0) navigate(-1)
    else navigate('/')
  }

  return (
    <div className={`app-container ${user ? '' : 'no-nav'} ${hideNav ? 'no-nav' : ''}`}>
      {showBack && (
        <div className="back-bar">
          <button type="button" className="back-btn" onClick={goBack} aria-label="返回">
            <Icon name="chevron" size={18} />
            <span>返回</span>
          </button>
        </div>
      )}
      {children}
      {user && !hideNav && <NavBar />}
    </div>
  )
}

function App() {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    loadUser()
  }, [])

  const loadUser = async () => {
    try {
      const token = localStorage.getItem('token')
      if (token) {
        const userData = await api.users.me()
        localStorage.setItem('user', JSON.stringify(userData))
        setUser(userData)
      }
    } catch (err) {
      console.error('加载用户数据失败:', err)
    } finally {
      setLoading(false)
    }
  }

  const refreshUser = async () => {
    try {
      const userData = await api.users.me()
      localStorage.setItem('user', JSON.stringify(userData))
      setUser(userData)
    } catch (err) {
      console.error('刷新用户数据失败:', err)
    }
  }

  if (loading) {
    return (
      <div className="loading" style={{ minHeight: '100vh' }}>
        <div className="spinner" />
      </div>
    )
  }

  return (
    <ToastProvider>
      <SchoolProvider user={user}>
        <BrowserRouter>
          <Shell user={user}>
            <Suspense fallback={<PageFallback />}>
              <Routes>
              <Route path="/login" element={user ? <Navigate to="/" /> : <Login setUser={setUser} />} />
              <Route path="/register" element={user ? <Navigate to="/" /> : <Register />} />
              <Route path="/apply" element={<Apply />} />
              <Route path="/" element={user ? <Home user={user} refreshUser={refreshUser} /> : <Navigate to="/login" />} />
              <Route path="/map" element={user ? <Map user={user} /> : <Navigate to="/login" />} />
              <Route
                path="/ar"
                element={user ? <AR user={user} refreshUser={refreshUser} /> : <Navigate to="/login" />}
              />
              <Route path="/tasks" element={user ? <Tasks user={user} setUser={setUser} /> : <Navigate to="/login" />} />
              <Route path="/chapters" element={user ? <Chapters user={user} /> : <Navigate to="/login" />} />
              {/* 公开试玩 /try 无需登录；现场识别沿用受保护的三站路线 */}
              <Route path="/try" element={<TryTrial />} />
              <Route
                path="/journey/:stationId/ar"
                element={user ? <JourneyAR /> : <Navigate to="/login" />}
              />
              <Route path="/journey" element={user ? <Journey user={user} /> : <Navigate to="/login" />} />
              <Route path="/journey/complete" element={user ? <Journey user={user} /> : <Navigate to="/login" />} />
              <Route path="/journey/:stationId" element={user ? <Journey user={user} /> : <Navigate to="/login" />} />
              <Route
                path="/activities"
                element={user ? <Activities user={user} refreshUser={refreshUser} /> : <Navigate to="/login" />}
              />
              <Route
                path="/activities/:id/race"
                element={user ? <RaceArena user={user} /> : <Navigate to="/login" />}
              />
              <Route
                path="/activities/:id"
                element={user ? <Activities user={user} refreshUser={refreshUser} /> : <Navigate to="/login" />}
              />
              <Route
                path="/shop"
                element={user ? <Shop user={user} refreshUser={refreshUser} /> : <Navigate to="/login" />}
              />
              <Route
                path="/merchants/:id"
                element={user ? <MerchantDetail /> : <Navigate to="/login" />}
              />
              <Route path="/chat" element={user ? <Chat user={user} /> : <Navigate to="/login" />} />
              <Route path="/friends" element={user ? <Friends /> : <Navigate to="/login" />} />
              <Route path="/leaderboard" element={user ? <Leaderboard user={user} /> : <Navigate to="/login" />} />
              <Route
                path="/notifications"
                element={user ? <Notifications /> : <Navigate to="/login" />}
              />
              <Route path="/profile" element={user ? <Profile user={user} setUser={setUser} /> : <Navigate to="/login" />} />
              <Route
                path="/admin"
                element={
                  user ? (
                    isAdminUser(user) ? <Admin user={user} /> : <Navigate to="/" />
                  ) : (
                    <Navigate to="/login" />
                  )
                }
              />
              {/* 演示兜底页：仅管理员可访问，避免对访客暴露调试入口 */}
              <Route
                path="/ar-preview"
                element={
                  user ? (
                    isAdminUser(user) ? <ARPreview /> : <Navigate to="/" />
                  ) : (
                    <Navigate to="/login" />
                  )
                }
              />
            </Routes>
            </Suspense>
          </Shell>
        </BrowserRouter>
      </SchoolProvider>
      <UpdateBanner />
    </ToastProvider>
  )
}

export default App
