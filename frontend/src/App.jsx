import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { useState, useEffect } from 'react'
import Login from './pages/Login'
import Register from './pages/Register'
import Apply from './pages/Apply'
import Notifications from './pages/Notifications'
import Home from './pages/Home'
import Map from './pages/Map'
import AR from './pages/AR'
import Tasks from './pages/Tasks'
import Chapters from './pages/Chapters'
import Shop from './pages/Shop'
import Leaderboard from './pages/Leaderboard'
import Profile from './pages/Profile'
import Admin from './pages/Admin'
import ARPreview from './pages/ARPreview'
import NavBar from './components/NavBar'
import { ToastProvider } from './components/Toast'
import { SchoolProvider } from './context/SchoolContext'
import { api } from './services/api'
import { isAdminUser } from './services/roles'

function Shell({ user, children }) {
  const location = useLocation()
  const hideNav = location.pathname === '/ar-preview'
  return (
    <div className={`app-container ${user ? '' : 'no-nav'} ${hideNav ? 'no-nav' : ''}`}>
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
              <Route
                path="/shop"
                element={user ? <Shop user={user} refreshUser={refreshUser} /> : <Navigate to="/login" />}
              />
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
          </Shell>
        </BrowserRouter>
      </SchoolProvider>
    </ToastProvider>
  )
}

export default App
