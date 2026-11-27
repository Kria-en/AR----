// 高德地图 JS API 动态加载（不新增 npm 依赖）
const SCRIPT_ID = 'amap-jsapi'
const SCRIPT_BASE = 'https://webapi.amap.com/maps?v=2.0'

let amapPromise = null

/**
 * 加载高德 JS API。模块级单例：同一页面只注入一次脚本。
 * 必须先设置 securityJsCode，再插入脚本，否则 2.0 会报 INVALID_USER_SCODE。
 */
export function loadAMap({ key, securityCode } = {}) {
  if (!key) {
    return Promise.reject(new Error('AMAP_KEY_MISSING'))
  }
  if (typeof window !== 'undefined' && window.AMap) {
    return Promise.resolve(window.AMap)
  }
  if (amapPromise) return amapPromise

  amapPromise = new Promise((resolve, reject) => {
    window._AMapSecurityConfig = { securityJsCode: securityCode || '' }

    // HMR 或上一次加载失败时可能残留脚本节点，先清理再注入
    const stale = document.getElementById(SCRIPT_ID)
    if (stale) stale.remove()

    const script = document.createElement('script')
    script.id = SCRIPT_ID
    script.async = true
    script.src = `${SCRIPT_BASE}&key=${encodeURIComponent(key)}&plugin=AMap.Scale,AMap.ToolBar`
    script.onload = () => {
      if (window.AMap) resolve(window.AMap)
      else reject(new Error('AMAP_LOAD_FAILED'))
    }
    script.onerror = () => reject(new Error('AMAP_LOAD_FAILED'))
    document.head.appendChild(script)
  }).catch((error) => {
    amapPromise = null
    throw error
  })

  return amapPromise
}
