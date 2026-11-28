// WebXR 能力检测与会话申请：仅 Android Chrome + ARCore 支持 immersive-ar。
export function isSecureContextOk() {
  if (typeof window === 'undefined') return false
  if (window.isSecureContext) return true
  const host = window.location.hostname
  return host === 'localhost' || host === '127.0.0.1'
}

export async function isWebXRSupported() {
  if (typeof navigator === 'undefined' || !navigator.xr || !navigator.xr.isSessionSupported) {
    return false
  }
  try {
    return await navigator.xr.isSessionSupported('immersive-ar')
  } catch (err) {
    return false
  }
}

export async function requestARSession({ domOverlayRoot } = {}) {
  if (!navigator.xr) throw new Error('当前浏览器不支持 WebXR')
  const options = {
    requiredFeatures: ['hit-test'],
    optionalFeatures: ['dom-overlay', 'local-floor']
  }
  if (domOverlayRoot) options.domOverlay = { root: domOverlayRoot }
  return navigator.xr.requestSession('immersive-ar', options)
}
