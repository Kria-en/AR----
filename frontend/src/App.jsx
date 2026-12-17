import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { lazy, Suspense, useState, useEffect } from 'react'
import Login from './pages/Login'
import Register from './pages/Register'
import ForgotPassword from './pages/ForgotPassword'
import Apply from './pages/Apply'
import Notifications from './pages/Notifications'
import NavBar from './components/NavBar'
import Icon from './components/Icon'
import UpdateBanner from './components/UpdateBanner'
import { ToastProvider } from './components/Toast'
import { SchoolProvider } from './context/SchoolContext'
import { api } from './services/api'
import { isAdminUser, isDemoUser } from './services/roles'
import { getToken, saveUser } from './services/authStorage'
import { applySkin, readCachedSkin, DEFAULT_SKIN } from './services/skins'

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
const TryTrial = lazy(() => import('./pages/TryTrial'))
const GuestProfile = lazy(() => import('./pages/GuestProfile'))
const Verify = lazy(() => import('./pages/Verify'))
const SkinCenter = lazy(() => import('./pages/SkinCenter'))

// 江农第一站作为演示示例：仅 demo 账号可进入，其他账号回到首页
function DemoOnly({ user, children }) {
  if (!user) return <Navigate to="/login" />
  return isDemoUser(user) ? children : <Navigate to="/" />
}

// 需要登录的路由：未登录时带上原地址跳登录页，登录后回跳
function RequireAuth({ user, children }) {
  const location = useLocation()
  if (user) return children
  const redirect = encodeURIComponent(location.pathname + location.search)
  return <Navigate to={`/login?redirect=${redirect}`} replace />
}

function PageFallback() {
  return (
    <div className="loading" style={{ minHeight: '60vh' }}>
      <div className="spinner" />
    </div>
  )
}

// 二级页面统一显示左上角返回按钮（底部导航的一级页面除外）
const BACK_ROUTE = /^\/(shop|tasks|chapters|journey|friends|notifications|admin|activities|merchants|verify|skins)(\/|$)/

function Shell({ user, children }) {
  const location = useLocation()
  const navigate = useNavigate()
  const hideNav =
    location.pathname === '/ar-preview' ||
    location.pathname === '/try'
  const showBack = BACK_ROUTE.test(location.pathname) && !/\/ar$/.test(location.pathname)

  const goBack = () => {
    // 有站内历史时返回上一页，直接打开链接时回到首页
    if (window.history.state && window.history.state.idx > 0) navigate(-1)
    else navigate('/')
  }

  return (
    <div className={`app-container ${hideNav ? 'no-nav' : ''}`}>
      {showBack && (
        <div className="back-bar">
          <button type="button" className="back-btn" onClick={goBack} aria-label="返回">
            <Icon name="chevron" size={18} />
            <span>返回</span>
          </button>
        </div>
      )}
      {children}
      {!hideNav && <NavBar user={user} />}
    </div>
  )
}

function App() {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    loadUser()
  }, [])

  // 无障碍字号：启动时恢复「我的」页保存的整体缩放
  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem('a11y_fontscale'))
      if (saved && saved !== 1) document.documentElement.style.zoom = String(saved)
    } catch (err) {
      // 读取失败按标准字号展示
    }
  }, [])

  // 界面皮肤：先用本地缓存铺上，请求返回后再以服务端记录为准
  useEffect(() => {
    applySkin(getToken() ? readCachedSkin() : DEFAULT_SKIN)
  }, [])

  const loadUser = async () => {
    try {
      const token = getToken()
      if (token) {
        const userData = await api.users.me()
        saveUser(userData)
        setUser(userData)
        applySkin(userData.activeSkin)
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
      saveUser(userData)
      setUser(userData)
      applySkin(userData.activeSkin)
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
              <Route
                path="/forgot-password"
                element={user ? <Navigate to="/" /> : <ForgotPassword />}
              />
              <Route path="/apply" element={<Apply />} />
              {/* 游客可直接浏览的公开页面 */}
              <Route path="/" element={<Home user={user} refreshUser={refreshUser} />} />
              <Route path="/map" element={<Map />} />
              <Route path="/tasks" element={<Tasks user={user} setUser={setUser} />} />
              <Route path="/chapters" element={<Chapters user={user} />} />
              <Route path="/activities" element={<Activities user={user} refreshUser={refreshUser} />} />
              <Route path="/activities/:id" element={<Activities user={user} refreshUser={refreshUser} />} />
              {/* 活动地图：只展示该活动的宝藏，避免活动限定宝藏混进主地图 */}
              <Route path="/activities/:id/map" element={<Map />} />
              <Route path="/leaderboard" element={<Leaderboard user={user} />} />
              <Route
                path="/profile"
                element={user ? <Profile user={user} setUser={setUser} /> : <GuestProfile />}
              />
              {/* 远程试玩对所有人开放（无需登录/相机/定位）；路线手册仍仅 demo 账号可见 */}
              <Route path="/try" element={<TryTrial />} />
              <Route path="/journey" element={<DemoOnly user={user}><Journey user={user} /></DemoOnly>} />
              <Route path="/journey/complete" element={<DemoOnly user={user}><Journey user={user} /></DemoOnly>} />
              <Route path="/journey/:stationId" element={<DemoOnly user={user}><Journey user={user} /></DemoOnly>} />
              {/* 需登录的页面：未登录跳登录页，登录后回跳 */}
              <Route
                path="/ar"
                element={
                  <RequireAuth user={user}>
                    <AR user={user} refreshUser={refreshUser} />
                  </RequireAuth>
                }
              />
              <Route
                path="/activities/:id/race"
                element={
                  <RequireAuth user={user}>
                    <RaceArena user={user} />
                  </RequireAuth>
                }
              />
              {/* 商城与商户支持游客浏览，兑换时再要求登录 */}
              <Route path="/shop" element={<Shop user={user} refreshUser={refreshUser} />} />
              {/* 皮肤中心：需登录，积分兑换后立即切换主题 */}
              <Route
                path="/skins"
                element={
                  <RequireAuth user={user}>
                    <SkinCenter user={user} setUser={setUser} />
                  </RequireAuth>
                }
              />
              <Route path="/merchants/:id" element={<MerchantDetail />} />
              <Route path="/chat" element={<RequireAuth user={user}><Chat user={user} /></RequireAuth>} />
              <Route path="/friends" element={<RequireAuth user={user}><Friends /></RequireAuth>} />
              <Route
                path="/notifications"
                element={<RequireAuth user={user}><Notifications /></RequireAuth>}
              />
              <Route
                path="/admin"
                element={
                  <RequireAuth user={user}>
                    {isAdminUser(user) ? <Admin user={user} /> : <Navigate to="/" replace />}
                  </RequireAuth>
                }
              />
              {/* 核销台：管理员专属快捷入口，扫码/输码直接核销 */}
              <Route
                path="/verify"
                element={
                  <RequireAuth user={user}>
                    {isAdminUser(user) ? <Verify /> : <Navigate to="/" replace />}
                  </RequireAuth>
                }
              />
              {/* 演示兜底页：仅管理员可访问，避免对访客暴露调试入口 */}
              <Route
                path="/ar-preview"
                element={
                  <RequireAuth user={user}>
                    {isAdminUser(user) ? <ARPreview /> : <Navigate to="/" replace />}
                  </RequireAuth>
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
