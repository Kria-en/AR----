import { useCallback, useRef } from 'react'
import jsQR from 'jsqr'

// 二维码扫描循环：定时截帧识别，命中后停止
export function useQrScanner({ videoRef, canvasRef, isScanning, onDetected }) {
  const timerRef = useRef(null)

  const stopQrLoop = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const startQrLoop = useCallback(() => {
    stopQrLoop()
    timerRef.current = window.setInterval(() => {
      if (!isScanning()) return
      const video = videoRef.current
      const canvas = canvasRef.current
      if (!video || !canvas || video.readyState < 2) return
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
      const code = jsQR(imageData.data, canvas.width, canvas.height)
      if (code && code.data) {
        stopQrLoop()
        onDetected(code.data)
      }
    }, 160)
  }, [canvasRef, isScanning, onDetected, stopQrLoop, videoRef])

  return { startQrLoop, stopQrLoop }
}
