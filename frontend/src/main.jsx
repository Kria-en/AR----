import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)

// PWA：仅生产环境注册，开发环境避免缓存干扰热更新
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  let reloading = false
  let waitingWorker = null
  let updateAccepted = false

  // 新版本安装完成且已有旧版本控制页面时，交给页面提示用户手动更新
  const notifyUpdate = (worker) => {
    waitingWorker = worker
    window.dispatchEvent(new CustomEvent('sw:update-ready'))
  }

  window.addEventListener('sw:accept-update', () => {
    if (!waitingWorker) return
    updateAccepted = true
    waitingWorker.postMessage({ type: 'SKIP_WAITING' })
  })

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!updateAccepted || reloading) return
    reloading = true
    window.location.reload()
  })

  // 自愈：若页面样式表完全没加载（旧缓解缓存引用了已被部署删除的 CSS），
  // 主动注销 Service Worker、清空缓存并刷新一次，避免用户看到无样式页面
  const recoverFromStaleCache = async () => {
    if (document.styleSheets.length > 0) return
    if (sessionStorage.getItem('sw-style-recover')) return
    sessionStorage.setItem('sw-style-recover', '1')
    try {
      const registrations = await navigator.serviceWorker.getRegistrations()
      await Promise.all(registrations.map((item) => item.unregister()))
      if (window.caches) {
        const keys = await caches.keys()
        await Promise.all(keys.map((key) => caches.delete(key)))
      }
    } catch (err) {
      // 清理失败也继续刷新一次，交给浏览器重新请求
    }
    window.location.reload()
  }
  window.setTimeout(recoverFromStaleCache, 1500)

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(`/sw.js?v=${__BUILD_ID__}`, { updateViaCache: 'none' })
      .then((registration) => {
        if (registration.waiting && navigator.serviceWorker.controller) {
          notifyUpdate(registration.waiting)
        }
        registration.addEventListener('updatefound', () => {
          const worker = registration.installing
          if (!worker) return
          worker.addEventListener('statechange', () => {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) {
              notifyUpdate(worker)
            }
          })
        })
        // 每次打开都主动检查更新
        registration.update().catch(() => {})
      })
      .catch(() => {})
  })
}
