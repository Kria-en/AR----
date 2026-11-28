import { useCallback, useRef, useState } from 'react'

const CAMERA_TIMEOUT = 8000

// 把 getUserMedia 的各种异常翻译成可操作的中文提示
export function describeCameraError(err) {
  if (err && err.message === 'insecure') {
    return '当前环境无法访问摄像头。请使用 localhost 访问，或通过 HTTPS 打开页面后重试。'
  }
  if (err && err.message === 'camera-timeout') {
    return '摄像头没有响应：请检查浏览器顶部的权限提示，允许访问后重试；也可以改用扫码模式。'
  }
  switch (err && err.name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      return '摄像头权限被拒绝，请在浏览器设置中允许访问摄像头后重试。'
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return '未检测到可用摄像头，请检查设备连接后重试。'
    case 'NotReadableError':
    case 'TrackStartError':
      return '摄像头被其他应用占用，请关闭占用程序后重试。'
    case 'OverconstrainedError':
      return '当前摄像头不支持所需分辨率，请更换设备后重试。'
    default:
      return '无法访问摄像头，请检查设备与权限设置。'
  }
}

// 摄像头流管理：申请权限、超时保护、释放轨道
export function useCameraStream() {
  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const [cameraReady, setCameraReady] = useState(false)

  const stopTracks = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    if (videoRef.current) videoRef.current.srcObject = null
    setCameraReady(false)
  }, [])

  const ensureCamera = useCallback(async () => {
    if (streamRef.current) {
      const live = streamRef.current.getTracks().some((t) => t.readyState === 'live')
      if (live) return
      stopTracks()
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('insecure')
    }
    const mediaPromise = navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 }
      },
      audio: false
    })

    // 权限提示被忽略或设备无响应时，避免永久停在“正在启动摄像头”
    let timeoutId = null
    const timeoutPromise = new Promise((resolve, reject) => {
      timeoutId = window.setTimeout(() => reject(new Error('camera-timeout')), CAMERA_TIMEOUT)
    })

    let stream
    try {
      stream = await Promise.race([mediaPromise, timeoutPromise])
    } catch (err) {
      // 超时后如果摄像头稍后才被授权，及时释放，避免占用设备
      mediaPromise.then((late) => late.getTracks().forEach((track) => track.stop())).catch(() => {})
      throw err
    } finally {
      if (timeoutId) window.clearTimeout(timeoutId)
    }

    streamRef.current = stream
    if (videoRef.current) {
      videoRef.current.srcObject = stream
      await videoRef.current.play().catch(() => {})
    }
    setCameraReady(true)
  }, [stopTracks])

  return { videoRef, streamRef, cameraReady, ensureCamera, stopTracks }
}
