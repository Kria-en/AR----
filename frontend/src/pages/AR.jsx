import { useState, useEffect, useRef, useMemo, lazy, Suspense } from 'react'
import jsQR from 'jsqr'
import { api } from '../services/api'
import { useSchool } from '../context/SchoolContext'
import { LandmarkMatcher, centerCropToCanvas, MIN_VISIBLE_SCORE } from '../services/landmarkRecognizer'
import { distanceMeters, formatDistance, bearing } from '../services/geo'
import { wgs84ToGcj02 } from '../services/coord'
import Icon from '../components/Icon'
import RewardModal from '../components/RewardModal'
import AIGuide from '../components/AIGuide'
import AROverlay from '../components/AROverlay'
import { sfx, isMuted, setMuted as setAudioMuted, vibrate } from '../services/audio'
import { isWebXRSupported, isSecureContextOk } from '../services/xr'
import { useToast } from '../components/Toast'

const ARModelViewer = lazy(() => import('../components/ARModelViewer'))
const ARXrStage = lazy(() => import('../components/ARXrStage'))

const SCAN_INTERVAL = 700
const SCAN_INTERVAL_LOW = 1200
const STABLE_HITS = 2
const CAMERA_TIMEOUT = 8000

// 给 AI 复核加超时，避免网络异常时卡在识别中
function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('AI_TIMEOUT')), ms)
    promise.then(
      (value) => {
        window.clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        window.clearTimeout(timer)
        reject(error)
      }
    )
  })
}

function describeCameraError(err) {  if (err && err.message === 'insecure') {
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

function AR({ refreshUser, user }) {
  const { show } = useToast()
  const { currentSchool } = useSchool()
  const schoolKey = currentSchool ? currentSchool._id : ''

  const [mode, setMode] = useState('landmark') // landmark | qr
  const [stage, setStage] = useState('idle') // idle | loading | scanning | matched | unlocking | unlocked | error
  const [landmarks, setLandmarks] = useState([])
  const [candidates, setCandidates] = useState([])
  const [matched, setMatched] = useState(null)
  const [modelStatus, setModelStatus] = useState({ message: '' })
  const [error, setError] = useState('')
  const [unlockError, setUnlockError] = useState('')
  const [reward, setReward] = useState(null)
  const [cameraReady, setCameraReady] = useState(false)
  const [coords, setCoords] = useState(null)
  const [heading, setHeading] = useState(null)
  const [show3D, setShow3D] = useState(true)
  const [chestOpened, setChestOpened] = useState(false)
  const [rewardVisible, setRewardVisible] = useState(false)
  const [guideOpen, setGuideOpen] = useState(false)
  const [aiVerifying, setAiVerifying] = useState(false)
  const [nearbyEmpty, setNearbyEmpty] = useState(false)
  const [lowMode, setLowMode] = useState(false)
  const [muted, setMutedState] = useState(() => isMuted())
  const [xrSupported, setXrSupported] = useState(false)
  const [xrActive, setXrActive] = useState(false)
  const rewardTimerRef = useRef(null)
  const lowModeRef = useRef(false)
  const fpsRef = useRef(null)
  const lastTickRef = useRef(0)

  // 浏览器 GPS 为 WGS-84，系统内坐标统一为 GCJ-02
  const coordsGcj = useMemo(
    () => (coords ? wgs84ToGcj02(coords.lat, coords.lng) : null),
    [coords]
  )

  function clearRewardTimer() {
    if (rewardTimerRef.current) {
      clearTimeout(rewardTimerRef.current)
      rewardTimerRef.current = null
    }
  }

  function resetChestState() {
    clearRewardTimer()
    setChestOpened(false)
    setRewardVisible(false)
  }

  useEffect(
    () => () => {
      clearRewardTimer()
    },
    []
  )

  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const qrCanvasRef = useRef(null)
  const streamRef = useRef(null)
  const scanTimerRef = useRef(null)
  const qrTimerRef = useRef(null)
  const matcherRef = useRef(null)
  const hitsRef = useRef(0)
  const hitTreasureRef = useRef(null)
  const processingRef = useRef(false)
  const stageRef = useRef('idle')
  const coordsRef = useRef(null)
  const landmarksRef = useRef([])
  const visionEnabledRef = useRef(false)
  const lastAiAtRef = useRef(0)
  const noNearbyRef = useRef(false)
  const scanTokenRef = useRef(0)

  useEffect(() => {
    coordsRef.current = coordsGcj
  }, [coordsGcj])

  useEffect(() => {
    landmarksRef.current = landmarks
  }, [landmarks])

  useEffect(() => {
    stageRef.current = stage
  }, [stage])

  useEffect(() => {
    // 切换校区时回到待启动状态，避免用旧校区地标继续识别
    stageRef.current = 'idle'
    setStage('idle')
    setMatched(null)
    setCandidates([])

    api.treasures
      .landmarks()
      .then((data) => setLandmarks(Array.isArray(data) ? data : []))
      .catch(() => setLandmarks([]))

    // WebXR 仅在安全上下文且设备支持时可用
    isWebXRSupported()
      .then((supported) => setXrSupported(Boolean(supported) && isSecureContextOk()))
      .catch(() => setXrSupported(false))

    // 视觉模型是否可用，决定是否在本地命中后做 AI 复核
    api.ai
      .status()
      .then((status) => {
        visionEnabledRef.current = Boolean(status && status.vision)
      })
      .catch(() => {
        visionEnabledRef.current = false
      })

    let watchId = null
    if (navigator.geolocation) {
      watchId = navigator.geolocation.watchPosition(
        (pos) => setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        () => {},
        { enableHighAccuracy: true, maximumAge: 10000, timeout: 8000 }
      )
    }

    const onOrient = (e) => {
      let h = null
      if (typeof e.webkitCompassHeading === 'number') h = e.webkitCompassHeading
      else if (typeof e.alpha === 'number') h = (360 - e.alpha) % 360
      if (h !== null && !Number.isNaN(h)) setHeading(h)
    }
    window.addEventListener('deviceorientationabsolute', onOrient, true)
    window.addEventListener('deviceorientation', onOrient, true)

    return () => {
      if (watchId !== null && navigator.geolocation) navigator.geolocation.clearWatch(watchId)
      window.removeEventListener('deviceorientationabsolute', onOrient, true)
      window.removeEventListener('deviceorientation', onOrient, true)
      stopLoop()
      stopQRLoop()
      stopFpsMonitor()
      stopTracks()
      if (matcherRef.current) {
        matcherRef.current.dispose()
        matcherRef.current = null
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolKey])

  // 页面切到后台时暂停识别，回到前台后自动恢复，降低耗电
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) {
        stopLoop()
        stopQRLoop()
      } else if (stageRef.current === 'scanning') {
        if (mode === 'landmark') startLoop()
        else startQRLoop()
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode])

  function stopLoop() {
    if (scanTimerRef.current) {
      clearInterval(scanTimerRef.current)
      scanTimerRef.current = null
    }
    processingRef.current = false
    stopFpsMonitor()
  }

  function stopQRLoop() {
    if (qrTimerRef.current) {
      clearInterval(qrTimerRef.current)
      qrTimerRef.current = null
    }
  }

  function stopFpsMonitor() {
    if (fpsRef.current) {
      cancelAnimationFrame(fpsRef.current)
      fpsRef.current = null
    }
  }

  // 最近 3 秒平均帧率低于 24 时切换流畅模式（降低采样频率、关闭粒子与光柱）
  function startFpsMonitor() {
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
        if (fps < 24 && !lowModeRef.current) {
          lowModeRef.current = true
          setLowMode(true)
          show('帧率较低，已切换流畅模式', 'info')
          if (stageRef.current === 'scanning') {
            stopLoop()
            startLoop()
          }
        }
      }
      fpsRef.current = requestAnimationFrame(loop)
    }
    fpsRef.current = requestAnimationFrame(loop)
  }

  function stopTracks() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    if (videoRef.current) videoRef.current.srcObject = null
    setCameraReady(false)
  }

  async function ensureCamera() {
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

    // 权限提示被忽略或设备无响应时，避免永久停在"正在启动摄像头"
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
  }

  async function startAR() {
    setError('')
    setUnlockError('')
    setMatched(null)
    setCandidates([])
    setReward(null)
    resetChestState()
    hitsRef.current = 0
    hitTreasureRef.current = null
    noNearbyRef.current = false
    setNearbyEmpty(false)
    setAiVerifying(false)
    setStage('loading')
    setModelStatus({ message: '正在启动摄像头…' })

    try {
      await ensureCamera()
    } catch (err) {
      setStage('error')
      setError(describeCameraError(err))
      return
    }

    try {
      if (!matcherRef.current) {
        const matcher = new LandmarkMatcher(landmarks)
        const result = await matcher.prepare((p) => {
          if (p.phase === 'model') {
            setModelStatus({ message: p.message })
          } else {
            setModelStatus({
              message: `准备地标参考图 ${p.done}/${p.total}`,
              progress: Math.round((p.done / p.total) * 100)
            })
          }
        })
        matcherRef.current = matcher
        if (result.ready === 0) {
          setStage('error')
          setError('暂无可用地标参考图。请管理员在后台上传地标照片，或先使用扫码模式。')
          return
        }
      }
      stageRef.current = 'scanning'
      setStage('scanning')
      startLoop()
    } catch (err) {
      setStage('error')
      setError('识别模型加载失败，请检查网络连接，或改用扫码模式。')
    }
  }

  function startLoop() {
    stopLoop()
    startFpsMonitor()
    const tick = async () => {
      if (stageRef.current !== 'scanning') return
      if (processingRef.current) return
      const video = videoRef.current
      const canvas = canvasRef.current
      if (!video || !canvas || !matcherRef.current || video.readyState < 2) return
      processingRef.current = true
      try {
        // 地理围栏：只允许当前位置附近的地标参与识别
        let allowedIds = null
        const gps = coordsRef.current
        if (gps) {
          const allowed = []
          for (const lm of landmarksRef.current || []) {
            const loc = lm.location
            if (!loc || typeof loc.lat !== 'number' || typeof loc.lng !== 'number') continue
            if (distanceMeters(gps, loc) <= (lm.recognitionRadius || 150)) allowed.push(lm._id)
          }
          if (allowed.length === 0) {
            if (!noNearbyRef.current) {
              noNearbyRef.current = true
              setNearbyEmpty(true)
            }
            setCandidates([])
            hitsRef.current = 0
            hitTreasureRef.current = null
            return
          }
          allowedIds = allowed
        }
        if (noNearbyRef.current) {
          noNearbyRef.current = false
          setNearbyEmpty(false)
        }

        centerCropToCanvas(video, canvas)
        const result = await matcherRef.current.matchCanvas(canvas, allowedIds)
        if (!result || stageRef.current !== 'scanning') return
        setCandidates(result.top3 || [])
        if (Date.now() - lastTickRef.current > 1200) {
          lastTickRef.current = Date.now()
          sfx.tick()
        }
        const best = result.best
        if (best && best.score >= best.treasure.threshold) {
          // 连续命中必须是同一个宝藏，避免不同地标交替误判
          if (hitTreasureRef.current === best.treasure._id) {
            hitsRef.current += 1
          } else {
            hitTreasureRef.current = best.treasure._id
            hitsRef.current = 1
          }
          if (hitsRef.current >= STABLE_HITS) confirmMatch(result)
        } else {
          hitsRef.current = 0
          hitTreasureRef.current = null
        }
      } catch (err) {
        // 单帧识别失败不中断扫描
      } finally {
        processingRef.current = false
      }
    }
    scanTimerRef.current = window.setInterval(
      tick,
      lowModeRef.current ? SCAN_INTERVAL_LOW : SCAN_INTERVAL
    )
    tick()
  }

  // 导出当前摄像头画面，供 AI 视觉复核使用
  function captureFrameForAI() {
    const video = videoRef.current
    if (!video || !video.videoWidth || !video.videoHeight) return null
    const size = 640
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    const side = Math.min(video.videoWidth, video.videoHeight)
    const sx = (video.videoWidth - side) / 2
    const sy = (video.videoHeight - side) / 2
    ctx.drawImage(video, sx, sy, side, side, 0, 0, size, size)
    return canvas.toDataURL('image/jpeg', 0.72)
  }

  async function confirmMatch(result) {
    const best = result.best
    stopLoop()
    const token = ++scanTokenRef.current
    hitsRef.current = 0
    hitTreasureRef.current = null
    let chosen = best

    // 稳定命中后做一次 AI 视觉复核：未配置/超时/失败都静默回退本地结果
    if (visionEnabledRef.current && Date.now() - lastAiAtRef.current > 8000) {
      lastAiAtRef.current = Date.now()
      setAiVerifying(true)
      try {
        const image = captureFrameForAI()
        if (image) {
          const top3 = result.top3 || [best]
          const ai = await withTimeout(
            api.ai.identify({
              image,
              candidates: top3.map((item) => ({
                id: item.treasure._id,
                name: item.treasure.name
              }))
            }),
            2500
          )
          const hit =
            ai && ai.treasureId
              ? top3.find((item) => String(item.treasure._id) === String(ai.treasureId))
              : null
          if (
            hit &&
            Number(ai.confidence) >= 0.8 &&
            String(hit.treasure._id) !== String(best.treasure._id)
          ) {
            chosen = hit
          }
        }
      } catch (err) {
        // 视觉模型未配置或请求失败，保持本地识别结果
      } finally {
        setAiVerifying(false)
      }
    }

    // 复核期间用户可能已退出扫描
    if (token !== scanTokenRef.current || stageRef.current !== 'scanning') return
    stageRef.current = 'matched'
    setStage('matched')
    setShow3D(true)
    setMatched({
      treasure: chosen.treasure,
      score: chosen.score,
      via: 'landmark',
      aiVerified: chosen !== best
    })
    sfx.hit()
    vibrate([30, 40, 60])
  }

  async function startQR() {
    setError('')
    setUnlockError('')
    setMatched(null)
    setCandidates([])
    setReward(null)
    resetChestState()
    hitTreasureRef.current = null
    noNearbyRef.current = false
    setNearbyEmpty(false)
    setAiVerifying(false)
    setStage('loading')
    setModelStatus({ message: '正在启动摄像头…' })
    try {
      await ensureCamera()
    } catch (err) {
      setStage('error')
      setError(describeCameraError(err))
      return
    }
    stageRef.current = 'scanning'
    setStage('scanning')
    startQRLoop()
  }

  function startQRLoop() {
    stopQRLoop()
    qrTimerRef.current = window.setInterval(() => {
      if (stageRef.current !== 'scanning') return
      const video = videoRef.current
      const canvas = qrCanvasRef.current
      if (!video || !canvas || video.readyState < 2) return
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
      const code = jsQR(imageData.data, canvas.width, canvas.height)
      if (code && code.data) {
        stopQRLoop()
        handleQRDetected(code.data)
      }
    }, 160)
  }

  async function handleQRDetected(markerId) {
    try {
      const treasure = await api.treasures.get(markerId)
      stageRef.current = 'matched'
      setStage('matched')
      setShow3D(true)
      setMatched({ treasure, score: null, via: 'qr' })
    } catch (err) {
      show('未找到该二维码对应的宝藏，请重试', 'error')
      if (stageRef.current === 'scanning') startQRLoop()
    }
  }

  async function handleUnlock() {
    if (!matched || !matched.treasure) return
    if (stageRef.current === 'unlocking') return
    setUnlockError('')
    stageRef.current = 'unlocking'
    setStage('unlocking')
    try {
      const res = await api.treasures.unlock(matched.treasure._id, coordsGcj || undefined)
      try {
        if (refreshUser) await refreshUser()
      } catch (err) {
        // 用户信息刷新失败不影响解锁结果
      }
      if (res.alreadyUnlocked) {
        stageRef.current = 'unlocked'
        setStage('unlocked')
        setChestOpened(true)
        sfx.open()
        vibrate([30, 40, 60])
        show('该宝藏已领取过，本次不重复计分', 'info')
        return
      }
      setReward({
        points:
          typeof res.awardedPoints === 'number'
            ? res.awardedPoints
            : matched.treasure.rewardPoints || 0,
        multiplier: res.multiplier || 1,
        name: matched.treasure.name,
        achievements: res.newAchievements || []
      })
      stageRef.current = 'unlocked'
      setStage('unlocked')
      // 先播放开箱动画，约 1 秒后再弹出奖励结算，避免遮挡
      setChestOpened(true)
      sfx.open()
      vibrate([30, 40, 60])
      if (res.newAchievements && res.newAchievements.length > 0) sfx.achievement()
      clearRewardTimer()
      rewardTimerRef.current = setTimeout(() => setRewardVisible(true), 1000)
    } catch (err) {
      let message = err.message || '解锁失败'
      if (err.code === 'OUT_OF_RANGE' && err.data) {
        message = `距离过远：当前约 ${formatDistance(err.data.distance)}，需进入 ${err.data.radius} 米范围内`
      } else if (err.code === 'LOCATION_REQUIRED') {
        message = '领取需要定位：请允许浏览器获取位置后重试'
      }
      setUnlockError(message)
      stageRef.current = 'matched'
      setStage('matched')
    }
  }

  function resetToScan() {
    scanTokenRef.current += 1
    setGuideOpen(false)
    resetChestState()
    setMatched(null)
    setUnlockError('')
    setCandidates([])
    hitsRef.current = 0
    hitTreasureRef.current = null
    noNearbyRef.current = false
    setNearbyEmpty(false)
    setAiVerifying(false)
    if (mode === 'landmark') {
      if (!streamRef.current) {
        startAR()
        return
      }
      stageRef.current = 'scanning'
      setStage('scanning')
      startLoop()
    } else {
      if (!streamRef.current) {
        startQR()
        return
      }
      stageRef.current = 'scanning'
      setStage('scanning')
      startQRLoop()
    }
  }

  function stopAllAndIdle() {
    scanTokenRef.current += 1
    setGuideOpen(false)
    resetChestState()
    stopLoop()
    stopQRLoop()
    stopTracks()
    setMatched(null)
    setCandidates([])
    setUnlockError('')
    hitsRef.current = 0
    hitTreasureRef.current = null
    noNearbyRef.current = false
    setNearbyEmpty(false)
    setAiVerifying(false)
    stageRef.current = 'idle'
    setStage('idle')
  }

  function switchMode(next) {
    if (next === mode) return
    stopLoop()
    stopQRLoop()
    setMode(next)
    setMatched(null)
    setCandidates([])
    setUnlockError('')
    if (next === 'qr') startQR()
    else startAR()
  }

  const nearby = useMemo(() => {
    if (!coordsGcj) return []
    return landmarks
      .filter((l) => l.location && typeof l.location.lat === 'number' && typeof l.location.lng === 'number')
      .map((l) => {
        const d = distanceMeters(coordsGcj, l.location)
        const b = bearing(coordsGcj, l.location)
        return { ...l, distance: d, bearing: b }
      })
      .filter((l) => l.distance !== null)
      .sort((a, b) => a.distance - b.distance)
  }, [coordsGcj, landmarks])

  const nearest = nearby[0]
  const relative = nearest && heading !== null ? ((nearest.bearing - heading + 540) % 360) - 180 : null
  const arrowLeft = relative !== null ? Math.min(94, Math.max(6, 50 + relative / 4)) : 50

  const treasure = matched && matched.treasure ? matched.treasure : null
  const matchedDistance =
    coordsGcj && treasure && treasure.location ? distanceMeters(coordsGcj, treasure.location) : null
  const outOfRange =
    treasure &&
    treasure.requireLocation &&
    matchedDistance !== null &&
    matchedDistance > (treasure.radius || 80)
  const needsLocation =
    !!treasure &&
    treasure.requireLocation &&
    treasure.location &&
    typeof treasure.location.lat === 'number' &&
    matchedDistance === null
  const alreadyClaimed =
    !!treasure &&
    Array.isArray(user && user.unlockedTreasures) &&
    user.unlockedTreasures.some((id) => String(id) === String(treasure._id))

  const showInfo = treasure && ['matched', 'unlocking', 'unlocked'].includes(stage)

  const statusText =
    stage === 'loading'
      ? '正在初始化…'
      : stage === 'scanning'
        ? mode === 'landmark'
          ? aiVerifying
            ? 'AI 复核中…'
            : nearbyEmpty
              ? '附近暂无可识别地标'
              : coordsGcj
                ? 'AI 识别中'
                : 'AI 识别中（未开启定位）'
          : '二维码识别中'
        : stage === 'matched'
          ? '已识别地标'
          : stage === 'unlocking'
            ? '正在解锁…'
            : stage === 'unlocked'
              ? '已解锁'
              : stage === 'error'
                ? '初始化失败'
                : 'AR 待启动'

  return (
    <div className="page ar-page" style={{ paddingBottom: 0 }}>
      <div className="ar-stage">
        {xrActive && (
          <Suspense fallback={null}>
            <ARXrStage
              modelUrl={treasure ? treasure.modelUrl : undefined}
              onExit={(message) => {
                setXrActive(false)
                if (message) show(message, 'info')
              }}
            />
          </Suspense>
        )}

        <video
          ref={videoRef}
          className={`ar-video ${cameraReady ? 'live' : ''}`}
          autoPlay
          playsInline
          muted
        />
        <canvas ref={canvasRef} className="ar-canvas" width={224} height={224} />
        <canvas ref={qrCanvasRef} className="ar-canvas" width={640} height={480} />

        {(stage === 'scanning' || stage === 'matched') && <div className="ar-scrim" />}

        {!xrActive && (
          <AROverlay
            stage={stage}
            nearest={nearest}
            heading={heading}
            lowMode={lowMode}
            muted={muted}
          />
        )}

        <div className="ar-topbar">
          <div className="ar-status">
            <span className="ar-dot" />
            {statusText}
          </div>
          <div className="ar-top-actions">
            <button
              className="ar-retry"
              onClick={() => {
                const next = !muted
                setAudioMuted(next)
                setMutedState(next)
              }}
            >
              {muted ? '开启音效' : '静音'}
            </button>
            {stage === 'unlocked' && !rewardVisible && (
              <button className="ar-retry" onClick={() => setRewardVisible(true)}>
                跳过动画
              </button>
            )}
            {showInfo && (
              <button className="ar-retry" onClick={() => setShow3D((v) => !v)}>
                {show3D ? '隐藏 3D' : '显示 3D'}
              </button>
            )}
            {(stage === 'scanning' || stage === 'matched') && (
              <button className="ar-retry" onClick={resetToScan}>
                重新扫描
              </button>
            )}
          </div>
        </div>

        {mode === 'landmark' && stage === 'scanning' && candidates.length > 0 && (
          <div className="ar-candidates">
            {candidates.map((c, i) => {
              const pct = Math.max(0, Math.min(100, Math.round(c.score * 100)))
              const visible = c.score >= MIN_VISIBLE_SCORE
              if (!visible) return null
              return (
                <div key={c.id || i} className={`candidate ${i === 0 ? 'top' : ''}`}>
                  <span className="candidate-name">{c.name}</span>
                  <span className="candidate-bar">
                    <i style={{ width: `${pct}%` }} />
                  </span>
                  <span className="candidate-score">{pct}%</span>
                </div>
              )
            })}
          </div>
        )}

        {(stage === 'scanning' || stage === 'matched') && (
          <div className={`ar-reticle ${stage === 'matched' ? 'matched' : ''}`}>
            <span className="ar-corner tl" />
            <span className="ar-corner tr" />
            <span className="ar-corner bl" />
            <span className="ar-corner br" />
            <span className="ar-scanline" />
          </div>
        )}

        {stage === 'scanning' && nearest && (
          <div className="ar-compass">
            <div className="compass-track">
              <span>W</span>
              <span>N</span>
              <span>E</span>
              <span>S</span>
              <span className="compass-needle" />
              <span className="compass-arrow" style={{ left: `${arrowLeft}%` }}>
                ▲
              </span>
            </div>
            <div className="row between" style={{ fontSize: '11px', color: 'var(--muted)' }}>
              <span>最近地标：{nearest.name}</span>
              <span>{formatDistance(nearest.distance)}</span>
            </div>
          </div>
        )}

        {stage === 'scanning' && (
          <div className="ar-bottom">
            <div className="ar-hint">
              {mode === 'landmark'
                ? '将校园地标准确放入取景框，保持稳定即可识别'
                : '将二维码放入取景框内'}
            </div>
            <div className="ar-actions">
              <button className="btn btn-secondary" onClick={stopAllAndIdle}>
                停止
              </button>
              <button
                className="btn btn-primary"
                onClick={() => switchMode(mode === 'landmark' ? 'qr' : 'landmark')}
              >
                <Icon name={mode === 'landmark' ? 'qr' : 'scan'} size={18} />
                {mode === 'landmark' ? '扫码模式' : 'AI识别'}
              </button>
            </div>
          </div>
        )}

        {(stage === 'idle' || stage === 'loading' || stage === 'error') && (
          <div className="ar-unavailable">
            {stage === 'loading' ? (
              <div className="spinner" style={{ marginBottom: '18px' }} />
            ) : (
              <div className="empty-icon">
                <Icon name={stage === 'error' ? 'alert' : 'camera'} size={30} />
              </div>
            )}
            <h3>{stage === 'error' ? '暂时无法识别' : stage === 'loading' ? '正在准备 AR' : 'AI 地标识别'}</h3>
            <p>
              {stage === 'error'
                ? error
                : stage === 'loading'
                  ? modelStatus.message || '加载识别模型中…'
                  : '对准校园地标，系统将识别并叠加宝藏信息。也可以切换到扫码模式。'}
            </p>

            {stage === 'loading' && modelStatus.progress != null && (
              <div className="progress" style={{ width: '220px', marginTop: '16px' }}>
                <div className="progress-bar" style={{ width: `${modelStatus.progress}%` }} />
              </div>
            )}

            {stage !== 'loading' && (
              <>
                <div className="ar-mode-switch">
                  <button
                    className={mode === 'landmark' ? 'active' : ''}
                    onClick={() => setMode('landmark')}
                  >
                    AI 地标识别
                  </button>
                  <button className={mode === 'qr' ? 'active' : ''} onClick={() => setMode('qr')}>
                    扫码模式
                  </button>
                </div>
                <button
                  className="btn btn-primary mt-16"
                  style={{ maxWidth: '260px' }}
                  onClick={mode === 'landmark' ? startAR : startQR}
                >
                  <Icon name={mode === 'landmark' ? 'scan' : 'qr'} size={18} />
                  {mode === 'landmark' ? '启动 AR 识别' : '启动扫码'}
                </button>
              </>
            )}
          </div>
        )}

        {showInfo && show3D && treasure && (
          <Suspense fallback={null}>
            <ARModelViewer
              className="ar-model"
              modelUrl={treasure.modelUrl}
              open={chestOpened}
              quality={lowMode ? 'low' : 'high'}
            />
          </Suspense>
        )}

        {showInfo && (
          <div className="ar-info">
            <div className="ar-info-title">
              <h3>{treasure.name}</h3>
              {matched.score != null && (
                <span className="badge badge-success">置信度 {Math.round(matched.score * 100)}%</span>
              )}
            </div>
            {treasure.description && <div className="ar-info-desc">{treasure.description}</div>}
            {treasure.storyFragment && <div className="ar-story">{treasure.storyFragment}</div>}

            <div className="ar-info-meta">
              <span className="chip">
                <Icon name="star" size={14} /> 难度 {treasure.difficulty || 1}
              </span>
              <span className="chip">
                <Icon name="gift" size={14} /> +{treasure.rewardPoints} 积分
              </span>
              {matchedDistance !== null && (
                <span className="chip">
                  <Icon name="location" size={14} /> {formatDistance(matchedDistance)}
                </span>
              )}
            </div>

            <button className="ai-guide-entry mb-12" onClick={() => setGuideOpen(true)}>
              <Icon name="sparkles" size={16} />
              {treasure.aiPersona && treasure.aiPersona.name
                ? `和${treasure.aiPersona.name}聊聊`
                : '问问 AI 向导'}
            </button>

            {alreadyClaimed && stage === 'matched' && (
              <div className="badge badge-success" style={{ marginBottom: '12px' }}>
                <Icon name="check" size={14} /> 已领取过，本次不再计分，可再次开箱查看
              </div>
            )}
            {outOfRange && !alreadyClaimed && stage !== 'unlocked' && (
              <div className="error" style={{ marginBottom: '12px' }}>
                距离超过 {treasure.radius || 80} 米（当前约 {formatDistance(matchedDistance)}），请靠近宝藏点后再领取。
              </div>
            )}
            {needsLocation && !alreadyClaimed && stage !== 'unlocked' && stage !== 'unlocking' && (
              <div className="error" style={{ marginBottom: '12px' }}>
                该宝藏需要定位才能领取，请允许浏览器获取位置后重试。
              </div>
            )}
            {unlockError && (
              <div className="error" style={{ marginBottom: '12px' }}>
                {unlockError}
              </div>
            )}

            {stage === 'unlocked' ? (
              <>
                <div className="ar-unlocked">
                  <Icon name="check" size={18} /> 已解锁此宝藏
                </div>
                <button className="btn btn-secondary mt-12" onClick={resetToScan}>
                  继续寻宝
                </button>
                {xrSupported && (
                  <button className="btn btn-primary mt-12" onClick={() => setXrActive(true)}>
                    <Icon name="scan" size={18} /> 进入真 AR
                  </button>
                )}
              </>
            ) : (
              <div className="ar-actions">
                <button
                  className="btn btn-secondary"
                  onClick={resetToScan}
                  disabled={stage === 'unlocking'}
                >
                  重新扫描
                </button>
                <button
                  className="btn btn-success"
                  onClick={handleUnlock}
                  disabled={
                    stage === 'unlocking' || (!alreadyClaimed && (outOfRange || needsLocation))
                  }
                >
                  {stage === 'unlocking'
                    ? '解锁中…'
                    : needsLocation && !alreadyClaimed
                      ? '等待定位…'
                      : alreadyClaimed
                        ? '再次开箱'
                        : '领取宝藏'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <RewardModal
        open={rewardVisible}
        title="寻宝成功"
        treasureName={reward ? reward.name : ''}
        points={reward ? reward.points : 0}
        achievements={reward ? reward.achievements : []}
        onClose={() => {
          setRewardVisible(false)
          setReward(null)
        }}
      />

      <AIGuide open={guideOpen} treasure={treasure} onClose={() => setGuideOpen(false)} />
    </div>
  )
}

export default AR
