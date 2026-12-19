import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { api } from '../services/api'
import { useSchool } from '../context/SchoolContext'
import { distanceMeters, formatDistance, bearing } from '../services/geo'
import { wgs84ToGcj02 } from '../services/coord'
import RewardModal from '../components/RewardModal'
import AIGuide from '../components/AIGuide'
import ARStage from '../components/ar/ARStage'
import { sfx, isMuted, setMuted as setAudioMuted, vibrate } from '../services/audio'
import { isWebXRSupported, isSecureContextOk } from '../services/xr'
import { useToast } from '../components/Toast'
import { useCameraStream, describeCameraError } from '../hooks/useCameraStream'
import { useFpsMonitor } from '../hooks/useFpsMonitor'
import { useGeolocation } from '../hooks/useGeolocation'
import { useQrScanner } from '../hooks/useQrScanner'
import { useLandmarkScanner } from '../hooks/useLandmarkScanner'

// 已解锁宝藏：优先使用当前刷新周期内有效的解锁，历史解锁只用于统计
function activeUnlockedIds(user) {
  if (Array.isArray(user && user.activeUnlockedTreasures)) return user.activeUnlockedTreasures
  return Array.isArray(user && user.unlockedTreasures) ? user.unlockedTreasures : []
}

// AR 页：只做模式/阶段编排、解锁流程与奖励弹窗；相机、识别、二维码、帧率、定位都在 hooks 中
function AR({ refreshUser, user }) {
  const { show } = useToast()
  const { currentSchool } = useSchool()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const raceId = searchParams.get('race') || ''
  // 活动地图进入 AR 时加载活动宝藏作为识别目标
  const activityId = searchParams.get('activity') || ''
  // 从宝藏回忆点「AR 寻宝」进入时带上目标宝藏，用于提示与直接启动识别
  const targetTreasureId = searchParams.get('treasure') || ''
  const schoolKey = currentSchool ? currentSchool._id : ''

  const [mode, setMode] = useState('landmark') // landmark | qr
  const [stage, setStage] = useState('idle') // idle | loading | scanning | matched | unlocking | unlocked | error
  const [landmarks, setLandmarks] = useState([])
  const [landmarksFailed, setLandmarksFailed] = useState(false)
  const [candidates, setCandidates] = useState([])
  const [matched, setMatched] = useState(null)
  const [modelStatus, setModelStatus] = useState({ message: '' })
  const [error, setError] = useState('')
  const [unlockError, setUnlockError] = useState('')
  const [reward, setReward] = useState(null)
  const [coords, setCoords] = useState(null)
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
  const slowTimerRef = useRef(null)
  const lowModeRef = useRef(false)

  const canvasRef = useRef(null)
  const qrCanvasRef = useRef(null)
  const coordsRef = useRef(null)
  const landmarksRef = useRef([])
  const stageRef = useRef('idle')
  const visionEnabledRef = useRef(false)
  // 带目标宝藏进入时只自动启动一次，用户点「停止」后不再自动拉起摄像头
  const autoStartedRef = useRef(false)

  const { videoRef, streamRef, cameraReady, ensureCamera, stopTracks } = useCameraStream()
  const { startFpsMonitor, stopFpsMonitor } = useFpsMonitor()
  const geo = useGeolocation()
  const { coords: gpsCoords, heading } = geo

  // 浏览器 GPS 为 WGS-84，系统内坐标统一为 GCJ-02
  const coordsGcj = useMemo(
    () => (gpsCoords ? wgs84ToGcj02(gpsCoords.lat, gpsCoords.lng) : null),
    [gpsCoords]
  )

  const scanner = useLandmarkScanner({
    videoRef,
    canvasRef,
    coordsRef,
    landmarksRef,
    stageRef,
    lowModeRef,
    visionEnabledRef,
    onCandidates: setCandidates,
    onNearbyEmpty: setNearbyEmpty,
    onMatched: ({ treasure, score, aiVerified }) => {
      stopFpsMonitor()
      stageRef.current = 'matched'
      setStage('matched')
      setShow3D(true)
      setMatched({ treasure, score, via: 'landmark', aiVerified })
      sfx.hit()
      vibrate([30, 40, 60])
    }
  })

  const { startQrLoop, stopQrLoop } = useQrScanner({
    videoRef,
    canvasRef: qrCanvasRef,
    isScanning: () => stageRef.current === 'scanning',
    onDetected: handleQRDetected
  })

  function clearRewardTimer() {
    if (rewardTimerRef.current) {
      clearTimeout(rewardTimerRef.current)
      rewardTimerRef.current = null
    }
  }

  function clearSlowTimer() {
    if (slowTimerRef.current) {
      clearTimeout(slowTimerRef.current)
      slowTimerRef.current = null
    }
  }

  function resetChestState() {
    clearRewardTimer()
    setChestOpened(false)
    setRewardVisible(false)
  }

  function stopLoops() {
    scanner.stopLoop()
    stopFpsMonitor()
  }

  function startScannerLoop() {
    stopFpsMonitor()
    startFpsMonitor(handleLowFps)
    scanner.startLoop()
  }

  function handleLowFps() {
    if (lowModeRef.current) return
    lowModeRef.current = true
    setLowMode(true)
    show('帧率较低，已切换流畅模式', 'info')
    if (stageRef.current === 'scanning') {
      scanner.stopLoop()
      startScannerLoop()
    }
  }

  useEffect(
    () => () => {
      clearRewardTimer()
      clearSlowTimer()
    },
    []
  )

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

    const loader = activityId
      ? api.activities.treasures(activityId)
      : raceId
        ? api.activities.treasures(raceId)
        : api.treasures.landmarks()
    loader
      .then((data) => {
        const list = Array.isArray(data) ? data : []
        setLandmarks(list)
        setLandmarksFailed(false)
        // 从「我的回忆」进入时直接开始识别，省掉一次手动点按
        // 等校区信息就绪再启动，避免校区切换重置扫描状态把摄像头关掉
        if (targetTreasureId && currentSchool && !autoStartedRef.current) {
          autoStartedRef.current = true
          startAR(list)
        }
      })
      .catch(() => {
        setLandmarks([])
        setLandmarksFailed(true)
      })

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

    return () => {
      stopLoops()
      stopQrLoop()
      stopFpsMonitor()
      stopTracks()
      scanner.dispose()
      clearSlowTimer()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolKey, raceId, activityId])

  // 页面切到后台时暂停识别，回到前台后自动恢复，降低耗电
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) {
        stopLoops()
        stopQrLoop()
      } else if (stageRef.current === 'scanning') {
        if (mode === 'landmark') startScannerLoop()
        else startQrLoop()
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode])

  // 补偿拉取地标：断网后点「重试」时先重新取一次地标数据
  async function reloadLandmarks() {
    try {
      const data = await (raceId ? api.activities.treasures(raceId) : api.treasures.landmarks())
      const list = Array.isArray(data) ? data : []
      setLandmarks(list)
      landmarksRef.current = list
      setLandmarksFailed(false)
      return list
    } catch (err) {
      setLandmarks([])
      landmarksRef.current = []
      setLandmarksFailed(true)
      return []
    }
  }

  async function startAR(preloaded) {
    setError('')
    setUnlockError('')
    setMatched(null)
    setCandidates([])
    setReward(null)
    resetChestState()
    scanner.resetHits()
    scanner.resetNearby()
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
      if (!streamRef.current) return
      clearSlowTimer()
      // 地标为空（多半是上次网络失败）时先补拉一次，避免直接判定无可用地标
      let list = Array.isArray(preloaded) && preloaded.length > 0 ? preloaded : landmarks
      let landmarksUnavailable = landmarksFailed
      if (list.length === 0) {
        setModelStatus({ message: '正在获取地标数据…' })
        list = await reloadLandmarks()
        landmarksUnavailable = list.length === 0
      }
      // 慢网下加载会很久：先给出可操作提示，避免用户以为页面卡死
      slowTimerRef.current = setTimeout(() => {
        if (stageRef.current !== 'loading') return
        setModelStatus({
          message: '识别模型加载得有点慢，可继续等待，也可以点「重试」重新加载',
          slow: true
        })
      }, 15000)
      const result = await scanner.prepare(list, (p) => {
        if (stageRef.current !== 'loading') return
        if (p.phase === 'model') {
          setModelStatus({ message: p.message })
        } else {
          setModelStatus({
            message: `准备地标参考图 ${p.done}/${p.total}`,
            progress: Math.round((p.done / p.total) * 100)
          })
        }
      })
      clearSlowTimer()
      if (result.ready === 0) {
        setStage('error')
        setError(
          landmarksUnavailable
            ? '地标数据没能加载出来，可能是网络不稳定。请检查网络后点「重试」，或先用扫码模式。'
            : '暂无可用地标参考图。请管理员在后台上传地标照片，或先使用扫码模式。'
        )
        return
      }
      stageRef.current = 'scanning'
      setStage('scanning')
      startScannerLoop()
    } catch (err) {
      clearSlowTimer()
      setStage('error')
      setError('识别模型没能加载成功，请检查网络后点「重试」，或先用扫码模式。')
    }
  }

  async function startQR() {
    setError('')
    setUnlockError('')
    setMatched(null)
    setCandidates([])
    setReward(null)
    resetChestState()
    scanner.resetNearby()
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
    startQrLoop()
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
      if (stageRef.current === 'scanning') startQrLoop()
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
        // 之前扫码时没参加活动的情况，这里补上自动参加，后续打卡点才能计入队伍积分
        show(
          res.autoJoinedActivity
            ? `该宝藏已领取过，本次不重复计分；已自动参加活动「${res.autoJoinedActivity.activityName}」，队伍 ${res.autoJoinedActivity.teamName}`
            : '该宝藏已领取过，本次不重复计分',
          'info'
        )
        return
      }
      const activityPoints = Number(res.activityPoints) || 0
      const globalPoints =
        typeof res.awardedPoints === 'number'
          ? res.awardedPoints
          : matched.treasure.rewardPoints || 0
      // 活动专属宝藏发的是限时积分，不再走全局积分；两者都为 0 时说明本次未计分
      setReward({
        points: activityPoints > 0 ? activityPoints : globalPoints,
        pointsUnit: activityPoints > 0 ? '限时积分' : '积分',
        pointsHint:
          activityPoints > 0
            ? '限时积分已到账，可在本活动详情页兑换'
            : globalPoints > 0
              ? '积分已到账'
              : res.visitorLimited
                ? '跨校访客：该宝藏未开启现场定位校验，本次不计积分'
                : '该宝藏本次未产生积分',
        name: matched.treasure.name,
        achievements: res.newAchievements || [],
        sponsor: res.sponsor || null
      })
      if (res.sharedMembers > 0) {
        show(`已为 ${res.sharedMembers} 位队友同步解锁该宝藏`, 'info')
      }
      if (res.autoJoinedActivity) {
        const { activityName, teamName, teamCode } = res.autoJoinedActivity
        show(`已自动参加活动「${activityName}」，队伍 ${teamName}（队伍码 ${teamCode}）`, 'success')
      }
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
    scanner.bumpToken()
    setGuideOpen(false)
    resetChestState()
    setMatched(null)
    setUnlockError('')
    setCandidates([])
    scanner.resetHits()
    scanner.resetNearby()
    setAiVerifying(false)
    if (mode === 'landmark') {
      if (!streamRef.current) {
        startAR()
        return
      }
      stageRef.current = 'scanning'
      setStage('scanning')
      startScannerLoop()
    } else {
      if (!streamRef.current) {
        startQR()
        return
      }
      stageRef.current = 'scanning'
      setStage('scanning')
      startQrLoop()
    }
  }

  function stopAllAndIdle() {
    scanner.bumpToken()
    setGuideOpen(false)
    resetChestState()
    stopLoops()
    stopQrLoop()
    stopTracks()
    setMatched(null)
    setCandidates([])
    setUnlockError('')
    scanner.resetHits()
    scanner.resetNearby()
    setAiVerifying(false)
    stageRef.current = 'idle'
    setStage('idle')
  }

  function switchMode(next) {
    if (next === mode) return
    stopLoops()
    stopQrLoop()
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
  // 目标宝藏：来自「我的回忆」里的 AR 寻宝按钮，扫描时提示正在寻找的地标
  const targetTreasure = useMemo(
    () =>
      targetTreasureId
        ? landmarks.find((item) => String(item._id) === String(targetTreasureId)) || null
        : null,
    [landmarks, targetTreasureId]
  )
  const targetDistance =
    coordsGcj && targetTreasure && targetTreasure.location
      ? distanceMeters(coordsGcj, targetTreasure.location)
      : null
  const targetHint = targetTreasure
    ? `目标：${targetTreasure.name}${targetDistance !== null ? ` · 距你 ${formatDistance(targetDistance)}` : ''}`
    : ''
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
  // 已解锁列表优先取当前刷新周期内的解锁，周期过期后会重新显示为未解锁
  const alreadyClaimed =
    !!treasure &&
    activeUnlockedIds(user).some((id) => String(id) === String(treasure._id))

  const showInfo = treasure && ['matched', 'unlocking', 'unlocked'].includes(stage)

  // 战绩海报数据：解锁数只统计当前校区的宝藏，避免跨校区进度串台
  const shareData = useMemo(() => {
    const unlockedIds = activeUnlockedIds(user).map((id) => String(id))
    const unlockedCount = landmarks.filter((item) => unlockedIds.includes(String(item._id))).length
    const firstAchievement =
      reward && Array.isArray(reward.achievements) && reward.achievements.length > 0
        ? reward.achievements[0].name
        : ''
    return {
      schoolName: currentSchool ? currentSchool.name : '',
      nickname: (user && user.nickname) || '寻宝玩家',
      points: (user && user.points) || 0,
      unlockedCount,
      totalCount: landmarks.length,
      achievement: firstAchievement || (user && user.achievements?.[0]?.name) || ''
    }
  }, [user, landmarks, reward, currentSchool])

  // 解锁后推荐下一个还没解锁的宝藏；全部解锁时不显示继续寻宝按钮
  const nextTreasure = useMemo(() => {
    const unlockedIds = new Set(activeUnlockedIds(user).map((id) => String(id)))
    if (treasure) unlockedIds.add(String(treasure._id))
    return landmarks.find((item) => !unlockedIds.has(String(item._id))) || null
  }, [landmarks, user, treasure])

  return (
    <div className="page ar-page" style={{ paddingBottom: 0 }}>
      <ARStage
        videoRef={videoRef}
        canvasRef={canvasRef}
        qrCanvasRef={qrCanvasRef}
        stage={stage}
        mode={mode}
        cameraReady={cameraReady}
        xrActive={xrActive}
        lowMode={lowMode}
        muted={muted}
        rewardVisible={rewardVisible}
        showInfo={showInfo}
        show3D={show3D}
        chestOpened={chestOpened}
        aiVerifying={aiVerifying}
        nearbyEmpty={nearbyEmpty}
        hasCoords={Boolean(coordsGcj)}
        candidates={candidates}
        nearest={nearest}
        heading={heading}
        arrowLeft={arrowLeft}
        modelStatus={modelStatus}
        error={error}
        treasure={treasure}
        targetHint={targetHint}
        matched={matched}
        matchedDistance={matchedDistance}
        alreadyClaimed={alreadyClaimed}
        outOfRange={outOfRange}
        needsLocation={needsLocation}
        unlockError={unlockError}
        xrSupported={xrSupported}
        onToggleMute={() => {
          const next = !muted
          setAudioMuted(next)
          setMutedState(next)
        }}
        onSkipAnimation={() => setRewardVisible(true)}
        onToggle3D={() => setShow3D((v) => !v)}
        onResetScan={resetToScan}
        onStop={stopAllAndIdle}
        onSwitchMode={() => switchMode(mode === 'landmark' ? 'qr' : 'landmark')}
        onStartLandmark={startAR}
        onStartQr={startQR}
        onModeChange={setMode}
        onUnlock={handleUnlock}
        onOpenGuide={() => setGuideOpen(true)}
        onEnterXR={() => setXrActive(true)}
        onExitXR={(message) => {
          setXrActive(false)
          if (message) show(message, 'info')
        }}
      />

      <RewardModal
        open={rewardVisible}
        title="寻宝成功"
        treasureName={reward ? reward.name : ''}
        points={reward ? reward.points : 0}
        pointsUnit={reward ? reward.pointsUnit : '积分'}
        pointsHint={reward ? reward.pointsHint : '积分已到账'}
        achievements={reward ? reward.achievements : []}
        sponsor={reward ? reward.sponsor : null}
        shareData={user ? shareData : undefined}
        nextTreasure={nextTreasure}
        onClose={() => {
          setRewardVisible(false)
          setReward(null)
        }}
      />

      <AIGuide
        open={guideOpen}
        treasure={treasure}
        onNavigate={(target) => {
          setGuideOpen(false)
          // 跳到地图页并在那边自动规划步行路线
          navigate('/map', { state: { routeTreasureId: target._id } })
        }}
        onClose={() => setGuideOpen(false)}
      />
    </div>
  )
}

export default AR
