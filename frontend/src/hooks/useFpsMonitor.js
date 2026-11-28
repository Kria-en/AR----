import { useCallback, useEffect, useRef } from 'react'

// 帧率监控：最近 3 秒平均帧率低于 24 时回调一次，用于切换流畅模式
export function useFpsMonitor() {
  const fpsRef = useRef(null)

  const stopFpsMonitor = useCallback(() => {
    if (fpsRef.current) {
      cancelAnimationFrame(fpsRef.current)
      fpsRef.current = null
    }
  }, [])

  const startFpsMonitor = useCallback(
    (onLowFps) => {
      if (fpsRef.current) return
      let frames = 0
      let last = performance.now()
      const loop = () => {
        frames += 1
        const now = performance.now()
        if (now - last >= 3000) {
          const fps = (frames * 1000) / (now - last)
          frames = 0
          last = now
          if (fps < 24) {
            stopFpsMonitor()
            if (onLowFps) onLowFps()
            return
          }
        }
        fpsRef.current = requestAnimationFrame(loop)
      }
      fpsRef.current = requestAnimationFrame(loop)
    },
    [stopFpsMonitor]
  )

  useEffect(() => stopFpsMonitor, [stopFpsMonitor])

  return { startFpsMonitor, stopFpsMonitor }
}
