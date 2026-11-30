import { useEffect, useState } from 'react'

// PWA 新版本提示：Service Worker 更新就绪后由 main.jsx 派发 sw:update-ready
function UpdateBanner() {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const onReady = () => setVisible(true)
    window.addEventListener('sw:update-ready', onReady)
    return () => window.removeEventListener('sw:update-ready', onReady)
  }, [])

  if (!visible) return null

  const accept = () => {
    setVisible(false)
    window.dispatchEvent(new Event('sw:accept-update'))
  }

  return (
    <div className="sw-update" role="status" aria-live="polite">
      <span>发现新版本，刷新后生效</span>
      <button type="button" className="sw-update-accept" onClick={accept}>
        立即更新
      </button>
      <button type="button" className="sw-update-later" onClick={() => setVisible(false)}>
        稍后
      </button>
    </div>
  )
}

export default UpdateBanner
