import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import Icon from '../components/Icon'
import { api } from '../services/api'
import { distanceMeters, formatDistance } from '../services/geo'
import { wgs84ToGcj02 } from '../services/coord'
import { sfx, vibrate } from '../services/audio'
import { useCameraStream, describeCameraError } from '../hooks/useCameraStream'
import { useFpsMonitor } from '../hooks/useFpsMonitor'
import { useGeolocation } from '../hooks/useGeolocation'
import { useLandmarkScanner } from '../hooks/useLandmarkScanner'
import { MIN_VISIBLE_SCORE } from '../services/landmarkRecognizer'
import { stationById, stationLandmark } from '../services/journeyTrial'

const ARModelViewer = lazy(() => import('../components/ARModelViewer'))

// 现场模式：识别当前站点 → 登记地标事件 → 开箱 → 进入站点答题
function JourneyARScreen({ stationId }) {
  const navigate = useNavigate()
  const station = stationById(stationId)

  const [journey, setJourney] = useState(null)
  const [journeyError, setJourneyError] = useState('')
  const [journeyLoading, setJourneyLoading] = useState(true)
  const [stage, setStage] = useState('idle')
  const [error, setError] = useState('')
  const [modelStatus, setModelStatus] = useState({ message: '' })
  const [candidates, setCandidates] = useState([])
  const [nearbyEmpty, setNearbyEmpty] = useState(false)
  const [match, setMatch] = useState(null)
  const [chestOpen, setChestOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [lowMode, setLowMode] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  const canvasRef = useRef(null)
  const coordsRef = useRef(null)
  const landmarksRef = useRef([])
  const stageRef = useRef('idle')
  const lowModeRef = useRef(false)
  const visionEnabledRef = useRef(false)

  const { videoRef, streamRef, cameraReady, ensureCamera, stopTracks } = useCameraStream()
  const { startFpsMonitor, stopFpsMonitor } = useFpsMonitor()
  const geo = useGeolocation()

  const coordsGcj = useMemo(
    () => (geo.coords ? wgs84ToGcj02(geo.coords.lat, geo.coords.lng) : null),
    [geo.coords]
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
    onMatched: ({ treasure, score }) => {
      stopFpsMonitor()
      stageRef.current = 'matched'
      setStage('matched')
      setMatch({ treasure, score })
      setCandidates([])
      setChestOpen(false)
      setSaveError('')
      sfx.hit()
      vibrate([30, 40, 60])
      // 识别完成立即释放摄像头，答题阶段不再占用
      stopTracks()
    }
  })

  useEffect(() => {
    let alive = true
    setJourneyLoading(true)
    setJourneyError('')
    api.journey
      .get()
      .then((data) => {
        if (alive) setJourney(data)
      })
      .catch((err) => {
        if (alive) setJourneyError(err.message || '读取路线进度失败')
      })
      .finally(() => {
        if (alive) setJourneyLoading(false)
      })
    return () => {
      alive = false
    }
  }, [reloadKey])

  useEffect(() => {
    coordsRef.current = coordsGcj
  }, [coordsGcj])

  useEffect(() => {
    landmarksRef.current = station ? [stationLandmark(station)] : []
  }, [station])

  useEffect(() => {
    stageRef.current = stage
  }, [stage])

  useEffect(() => {
    lowModeRef.current = lowMode
  }, [lowMode])

  useEffect(
    () => () => {
      scanner.stopLoop()
      stopFpsMonitor()
      stopTracks()
      scanner.dispose()
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  )

  // 连续 25 秒没有稳定命中，进入明确的识别失败状态
  useEffect(() => {
    if (stage !== 'scanning') return undefined
    const timeout = window.setTimeout(() => {
      scanner.stopLoop()
      stopFpsMonitor()
      stageRef.current = 'timeout'
      setStage('timeout')
    }, 25000)
    return () => clearTimeout(timeout)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage])

  const stationState = journey && journey.stations
    ? journey.stations.find((item) => item.id === stationId)
    : null

  const distance =
    coordsGcj && station ? distanceMeters(coordsGcj, station.location) : null
  const tooFar =
    Boolean(station) && distance !== null && distance > (station.recognitionRadius || 150)

  function startScanLoop() {
    stopFpsMonitor()
    startFpsMonitor(() => {
      if (lowModeRef.current) return
      lowModeRef.current = true
      setLowMode(true)
      if (stageRef.current === 'scanning') {
        scanner.stopLoop()
        scanner.startLoop()
      }
    })
    scanner.startLoop()
  }

  function releaseCamera() {
    scanner.stopLoop()
    stopFpsMonitor()
    stopTracks()
  }

  function exitToRoute() {
    releaseCamera()
    navigate('/journey')
  }

  async function start() {
    if (!station) return
    setError('')
    setMatch(null)
    setCandidates([])
    setNearbyEmpty(false)
    setChestOpen(false)
    setSaveError('')
    scanner.resetHits()
    scanner.resetNearby()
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
      const result = await scanner.prepare([stationLandmark(station)], (info) => {
        setModelStatus(
          info.phase === 'model'
            ? { message: info.message }
            : {
                message: `准备本站参考图 ${info.done}/${info.total}`,
                progress: info.total ? Math.round((info.done / info.total) * 100) : 0
              }
        )
      })
      if (!result || result.ready === 0) {
        setStage('error')
        setError('当前站点缺少识别参考图，暂时无法现场识别。可先转到远程试玩。')
        return
      }
      stageRef.current = 'scanning'
      setStage('scanning')
      startScanLoop()
    } catch (err) {
      setStage('error')
      setError('识别模型加载失败，请检查网络后重试，或转到远程试玩。')
    }
  }

  function restartScan() {
    scanner.bumpToken()
    scanner.resetHits()
    scanner.resetNearby()
    setCandidates([])
    setMatch(null)
    setChestOpen(false)
    setSaveError('')
    setError('')
    if (!streamRef.current) {
      start()
      return
    }
    stageRef.current = 'scanning'
    setStage('scanning')
    startScanLoop()
  }

  async function openChest() {
    if (!station || saving || chestOpen) return
    setSaving(true)
    setSaveError('')
    try {
      const result = await api.journey.verifyLandmark(station.id, station.markerId)
      setJourney(result.journey)
      setChestOpen(true)
      sfx.open()
      vibrate([30, 40, 60])
    } catch (err) {
      setSaveError(err.message || '登记地标识别结果失败，请重试')
    } finally {
      setSaving(false)
    }
  }

  const statusText =
    stage === 'loading'
      ? '正在初始化…'
      : stage === 'scanning'
        ? nearbyEmpty || tooFar
          ? '距离过远，等待靠近'
          : '识别当前站点中'
        : stage === 'matched'
          ? chestOpen
            ? '宝箱已开启'
            : '已识别站点'
          : stage === 'timeout'
            ? '识别失败'
            : stage === 'error'
              ? '初始化失败'
              : '现场识别'

  if (!station) {
    return (
      <div className="page">
        <div className="fs-locked-screen">
          <div className="empty-icon">
            <Icon name="alert" size={26} />
          </div>
          <h2>没有找到这个站点</h2>
          <p className="muted">路线可能已更新，请返回路线页重新选择。</p>
          <Link className="btn btn-primary" to="/journey">
            返回路线
          </Link>
        </div>
      </div>
    )
  }

  if (journeyLoading) {
    return (
      <div className="page">
        <div className="fs-locked-screen">
          <div className="spinner" />
          <p className="muted">正在读取三站进度…</p>
        </div>
      </div>
    )
  }

  if (journeyError) {
    return (
      <div className="page">
        <div className="fs-locked-screen">
          <div className="empty-icon">
            <Icon name="alert" size={26} />
          </div>
          <h2>读取路线进度失败</h2>
          <p className="muted">{journeyError}</p>
          <div className="try-actions try-center-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setReloadKey((key) => key + 1)}
            >
              <Icon name="refresh" size={16} /> 重试
            </button>
            <Link className="btn btn-secondary" to="/try">
              转到远程试玩
            </Link>
          </div>
        </div>
      </div>
    )
  }

  if (stationState && stationState.status === 'locked') {
    return (
      <div className="page">
        <div className="fs-locked-screen">
          <div className="empty-icon">
            <Icon name="lock" size={26} />
          </div>
          <h2>请先完成上一站</h2>
          <p className="muted">三站路线需要按顺序推进，完成上一站任务后才能识别本站地标。</p>
          <Link className="btn btn-primary" to="/journey">
            返回路线
          </Link>
        </div>
      </div>
    )
  }

  const backgroundImage = ['matched', 'idle', 'timeout', 'error'].includes(stage)
    ? { backgroundImage: `url(${station.image})`, backgroundSize: 'cover', backgroundPosition: 'center' }
    : undefined

  return (
    <div className="page ar-page fs-live-page" style={{ paddingBottom: 0 }}>
      <div className={`ar-stage fs-live-stage ${stage}`} style={backgroundImage}>
        <video
          ref={videoRef}
          className={`ar-video ${cameraReady ? 'live' : ''}`}
          autoPlay
          playsInline
          muted
        />
        <canvas ref={canvasRef} className="ar-canvas" width={224} height={224} />
        <div className="ar-scrim" />

        <div className="fs-live-topbar">
          <button type="button" className="ar-retry" onClick={exitToRoute}>
            <Icon name="chevron" size={16} /> 路线
          </button>
          <div className="ar-status">
            <span className="ar-dot" /> {statusText}
          </div>
          <span className="fs-live-station">{station.badge}</span>
        </div>

        {stage === 'scanning' && (
          <>
            <div className="ar-reticle">
              <span className="ar-corner tl" />
              <span className="ar-corner tr" />
              <span className="ar-corner bl" />
              <span className="ar-corner br" />
              <span className="ar-scanline" />
            </div>

            {candidates.length > 0 && candidates[0].score >= MIN_VISIBLE_SCORE && (
              <div className="ar-candidates">
                {candidates.map((candidate, index) => {
                  const pct = Math.max(0, Math.min(100, Math.round(candidate.score * 100)))
                  return (
                    <div key={candidate.id || index} className={`candidate ${index === 0 ? 'top' : ''}`}>
                      <span className="candidate-name">{candidate.name}</span>
                      <span className="candidate-bar">
                        <i style={{ width: `${pct}%` }} />
                      </span>
                      <span className="candidate-score">{pct}%</span>
                    </div>
                  )
                })}
              </div>
            )}

            <div className="fs-live-hud">
              <span className="chip">
                <Icon name="target" size={13} /> {station.name}
              </span>
              {distance !== null ? (
                <span className={`chip ${tooFar ? 'fs-chip-warn' : ''}`}>
                  <Icon name="location" size={13} /> 距离 {formatDistance(distance)}
                </span>
              ) : (
                <span className="chip">
                  <Icon name="location" size={13} /> 未开启定位
                </span>
              )}
            </div>

            {(tooFar || nearbyEmpty) && (
              <div className="fs-far-panel">
                <h3>距离过远</h3>
                <p>
                  当前约 {formatDistance(distance)}，需要进入 {station.recognitionRadius} 米范围内才能识别。
                  请靠近「{station.name}」后重试。
                </p>
                <div className="try-actions try-center-actions">
                  <button type="button" className="btn btn-primary btn-sm" onClick={restartScan}>
                    <Icon name="refresh" size={15} /> 我已靠近，重试
                  </button>
                  <Link className="btn btn-secondary btn-sm" to="/try" onClick={releaseCamera}>
                    转到远程试玩
                  </Link>
                </div>
              </div>
            )}

            <div className="ar-bottom">
              <div className="ar-hint">
                将「{station.name}」完整放入取景框，保持稳定即可识别
              </div>
              <div className="ar-actions">
                <button type="button" className="btn btn-secondary" onClick={exitToRoute}>
                  停止
                </button>
                <button type="button" className="btn btn-primary" onClick={restartScan}>
                  <Icon name="refresh" size={17} /> 重新扫描
                </button>
              </div>
            </div>
          </>
        )}

        {(stage === 'idle' || stage === 'loading' || stage === 'error' || stage === 'timeout') && (
          <div className="ar-unavailable fs-live-unavailable">
            {stage === 'loading' ? (
              <div className="spinner" style={{ marginBottom: '18px' }} />
            ) : (
              <div className="empty-icon">
                <Icon
                  name={stage === 'error' ? 'alert' : stage === 'timeout' ? 'search' : 'scan'}
                  size={28}
                />
              </div>
            )}
            <span className="fs-live-eyebrow">{station.badge}</span>
            <h3>
              {stage === 'timeout'
                ? `未识别到「${station.name}」`
                : stage === 'error'
                  ? '暂时无法现场识别'
                  : stage === 'loading'
                    ? '正在准备现场 AR'
                    : station.name}
            </h3>
            <p>
              {stage === 'error'
                ? error
                : stage === 'timeout'
                  ? '识别失败：请把地标完整放入取景框并保持稳定，或靠近地标后重试。也可以先转到远程试玩。'
                  : stage === 'loading'
                    ? modelStatus.message || '加载识别模型中…'
                    : station.intro}
            </p>

            {stage === 'loading' && modelStatus.progress != null && (
              <div className="progress" style={{ width: '220px', marginTop: '16px' }}>
                <div className="progress-bar" style={{ width: `${modelStatus.progress}%` }} />
              </div>
            )}

            {stage === 'idle' && (
              <>
                <div className="fs-live-meta">
                  <span className="chip">
                    <Icon name="camera" size={13} /> 需要摄像头
                  </span>
                  <span className="chip">
                    <Icon name="location" size={13} /> 需要定位
                  </span>
                  {stationState && stationState.landmarkVerified && (
                    <span className="chip">
                      <Icon name="check" size={13} /> 本站地标已登记
                    </span>
                  )}
                </div>
                <button type="button" className="btn btn-primary mt-16" onClick={start}>
                  <Icon name="scan" size={18} /> 启动现场识别
                </button>
                <Link className="btn btn-secondary btn-sm mt-12" to="/try" onClick={releaseCamera}>
                  先远程试玩
                </Link>
              </>
            )}

            {stage === 'loading' && (
              <p className="fs-live-loading-hint">首次识别需要加载本地模型，请保持页面在前台。</p>
            )}

            {(stage === 'error' || stage === 'timeout') && (
              <div className="try-actions try-center-actions fs-live-actions">
                <button type="button" className="btn btn-primary btn-sm" onClick={start}>
                  <Icon name="refresh" size={16} /> 重试
                </button>
                <Link className="btn btn-secondary btn-sm" to="/try" onClick={releaseCamera}>
                  转到远程试玩
                </Link>
                <button type="button" className="btn btn-ghost btn-sm" onClick={exitToRoute}>
                  返回路线
                </button>
              </div>
            )}
          </div>
        )}

        {stage === 'matched' && (
          <>
            <Suspense fallback={null}>
              <ARModelViewer
                className="ar-model"
                modelUrl=""
                open={chestOpen}
                quality={lowMode ? 'low' : 'high'}
              />
            </Suspense>

            <div className="ar-info fs-live-info">
              <div className="ar-info-title">
                <h3>{station.name}</h3>
                {match && match.score != null && (
                  <span className="badge badge-success">
                    置信度 {Math.round(match.score * 100)}%
                  </span>
                )}
              </div>
              <div className="ar-info-desc">{station.intro}</div>
              <div className="ar-story">{station.story}</div>
              <div className="ar-info-meta">
                <span className="chip">
                  <Icon name="target" size={14} /> 第 {station.order} 站
                </span>
                {distance !== null && (
                  <span className="chip">
                    <Icon name="location" size={14} /> {formatDistance(distance)}
                  </span>
                )}
                <span className="chip">
                  <Icon name="star" size={14} /> {station.stamp.label}
                </span>
                {chestOpen && (
                  <span className="chip">
                    <Icon name="check" size={14} /> 地标已登记
                  </span>
                )}
              </div>

              {chestOpen ? (
                <>
                  <p className="fs-live-tip">
                    宝箱已开启，本站任务已解锁。进入答题后答对即可盖章。
                  </p>
                  <div className="try-actions">
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => navigate(`/journey/${station.id}`)}
                    >
                      进入答题 <Icon name="chevron" size={15} />
                    </button>
                    <Link className="btn btn-ghost" to="/try" onClick={releaseCamera}>
                      远程试玩
                    </Link>
                  </div>
                </>
              ) : (
                <>
                  {saveError && <div className="error try-answer-error">{saveError}</div>}
                  <p className="fs-live-tip">
                    识别已通过。打开宝箱会登记地标识别结果，并解锁本站答题。
                  </p>
                  <div className="try-actions">
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={saving}
                      onClick={openChest}
                    >
                      <Icon name="gift" size={18} /> {saving ? '正在登记识别…' : '打开宝箱'}
                    </button>
                    <button type="button" className="btn btn-secondary" onClick={restartScan}>
                      重新识别
                    </button>
                    <Link className="btn btn-ghost" to="/try" onClick={releaseCamera}>
                      远程试玩
                    </Link>
                  </div>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

// 换站时强制重新挂载，确保摄像头、识别器与宝箱状态全部重置
function JourneyAR() {
  const { stationId } = useParams()
  return <JourneyARScreen key={stationId} stationId={stationId} />
}

export default JourneyAR
