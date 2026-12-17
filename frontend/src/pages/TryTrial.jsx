import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Icon from '../components/Icon'
import StationGuide from '../components/StationGuide'
import JourneyCard from '../components/JourneyCard'
import { sfx, vibrate } from '../services/audio'
import { LandmarkMatcher, INPUT_SIZE } from '../services/landmarkRecognizer'
import { stationLandmark, canUseWebGL } from '../services/journeyTrial'
import { emptyTrialProgress, createTrialStore } from '../services/trialStore'
import { buildTrialRoute, isJxauSchool } from '../services/trialRoute'
import { useSchool } from '../context/SchoolContext'
import { api } from '../services/api'

const ARModelViewer = lazy(() => import('../components/ARModelViewer'))

const SLOW_HINT_MS = 5000

function fail(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(fail('sample', '这张样例照片没能加载出来'))
    img.src = src
  })
}

// 与实时识别保持一致的取景方式：居中裁切为正方形再送入模型
function drawSquare(img, canvas, size = INPUT_SIZE) {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw fail('model', '当前浏览器不支持画布，无法完成识别')
  canvas.width = size
  canvas.height = size
  const width = img.naturalWidth || img.width
  const height = img.naturalHeight || img.height
  const side = Math.min(width, height)
  const sx = (width - side) / 2
  const sy = (height - side) / 2
  ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size)
}

function ScoreBars({ top3, threshold }) {
  if (!top3 || top3.length === 0) return null
  return (
    <div className="try-scores">
      {top3.map((item) => {
        const pct = Math.max(0, Math.min(100, Math.round(item.score * 100)))
        const pass = item.score >= (item.treasure.threshold || threshold || 0)
        return (
          <div key={item.id} className={`try-score-row ${pass ? 'pass' : ''}`}>
            <span className="try-score-name">{item.treasure.name}</span>
            <span className="try-score-bar">
              <i style={{ width: `${pct}%` }} />
            </span>
            <span className="try-score-value">{pct}%</span>
          </div>
        )
      })}
    </div>
  )
}

function StampSeal({ station, size = 'lg' }) {
  return (
    <span
      className={`try-stamp-seal try-stamp-${size}`}
      style={{ '--seal': station.accent }}
      aria-label={station.stamp.label}
    >
      {station.stamp.glyph}
    </span>
  )
}

// 答题时原地查看原始材料：校史线索卡 / 模拟馆藏卡 / 楼层索引
function StationMaterial({ content }) {
  if (!content) return null
  return (
    <details className="try-material">
      <summary>查看依据 · {content.title}</summary>
      <div className="try-material-body">
        <div className="try-material-head">
          <span className="try-material-badge">{content.badge}</span>
          {content.note && <p className="try-material-note">{content.note}</p>}
        </div>

        {content.type === 'clue' && (
          <ol className="try-material-facts">
            {content.facts.map((fact) => (
              <li key={fact.text}>
                <p>{fact.text}</p>
                <span className="try-material-source">出处：{fact.source}</span>
              </li>
            ))}
          </ol>
        )}

        {content.type === 'brief' && (
          <p className="try-material-text">{content.text}</p>
        )}

        {content.type === 'catalog' && (
          <>
            <dl className="try-material-fields">
              {content.fields.map((field) => (
                <div key={field.label}>
                  <dt>{field.label}</dt>
                  <dd className={field.label === '索书号' ? 'is-callno' : ''}>{field.value}</dd>
                </div>
              ))}
            </dl>
            <ul className="try-material-shelves">
              {content.shelves.map((shelf) => (
                <li key={shelf.range}>
                  <strong>{shelf.range}</strong>
                  <span>{shelf.name}</span>
                  <em>{shelf.note}</em>
                </li>
              ))}
            </ul>
          </>
        )}

        {content.type === 'floorIndex' && (
          <ul className="try-material-floors">
            {content.rows.map((row) => (
              <li key={row.floor}>
                <span className="try-material-floor">{row.floor}</span>
                <strong>{row.range}</strong>
                <span>{row.label}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  )
}

// 公开试玩：无需登录、相机或定位；识别、开箱、答题全部在本机完成
function TryTrial() {
  const navigate = useNavigate()
  const { currentSchool, loading: schoolLoading } = useSchool()
  const [route, setRoute] = useState(null)
  const [progress, setProgress] = useState(() => emptyTrialProgress())
  const [phase, setPhase] = useState('loading')
  const [stepIndex, setStepIndex] = useState(0)
  const [selectedId, setSelectedId] = useState('')
  const [result, setResult] = useState(null)
  const [prepareInfo, setPrepareInfo] = useState(null)
  const [slow, setSlow] = useState(false)
  const [recognizeError, setRecognizeError] = useState(null)
  const [chestOpen, setChestOpen] = useState(false)
  const [viewerFailed, setViewerFailed] = useState(false)
  const [answerIndex, setAnswerIndex] = useState(null)
  const [answerError, setAnswerError] = useState('')
  const [lastStamp, setLastStamp] = useState(null)
  const [confirmRestart, setConfirmRestart] = useState(false)
  const [cardOpen, setCardOpen] = useState(false)
  const [overviewOpen, setOverviewOpen] = useState(false)
  const [storageWarning, setStorageWarning] = useState('')
  const [showResume, setShowResume] = useState(false)
  const [tourOpen, setTourOpen] = useState(false)
  const [webglOk] = useState(() => canUseWebGL())

  const stations = route && Array.isArray(route.stations) ? route.stations : []
  const store = useMemo(
    () =>
      route && route.kind !== 'insufficient'
        ? createTrialStore({
            storageKey: route.storageKey,
            stationIds: route.stations.map((station) => station.id)
          })
        : null,
    [route]
  )

  // 按当前校区生成试玩路线：江农沿用官方三站，其他校区用本校宝藏点生成
  useEffect(() => {
    if (schoolLoading) return undefined
    let active = true
    setPhase('loading')

    const load = async () => {
      let landmarks = []
      if (currentSchool && !isJxauSchool(currentSchool)) {
        try {
          const list = await api.treasures.landmarks()
          landmarks = Array.isArray(list) ? list : []
        } catch (err) {
          landmarks = []
        }
      }
      if (!active) return
      const built = buildTrialRoute({ school: currentSchool, landmarks })
      if (!built || built.kind === 'insufficient') {
        setRoute(built)
        setPhase('unavailable')
        return
      }
      const initial = createTrialStore({
        storageKey: built.storageKey,
        stationIds: built.stations.map((station) => station.id)
      }).read()
      setRoute(built)
      setProgress(initial)
      setShowResume(
        Object.keys(initial.stamps || {}).length > 0 &&
          initial.current < built.stations.length
      )
      setPhase(initial.current >= built.stations.length ? 'complete' : 'pick')
    }

    load()
    return () => {
      active = false
    }
  }, [schoolLoading, currentSchool])

  const matcherRef = useRef(null)
  const preparingRef = useRef(null)
  const canvasRef = useRef(null)
  const timerRef = useRef(null)
  // 识别轮次：取消、换图、切站、重开、退出后旧结果一律失效
  const roundRef = useRef(0)
  const slowTimerRef = useRef(null)
  // 连点保护：同一时刻只允许一个有效动作
  const chestOpeningRef = useRef(false)
  const submittingRef = useRef(false)
  const navigatingRef = useRef(false)

  // 切换校区（试玩路线变化）后，旧的参考向量库立即作废
  useEffect(() => {
    if (!matcherRef.current) return
    try {
      matcherRef.current.dispose()
    } catch (err) {
      // 忽略释放失败
    }
    matcherRef.current = null
  }, [route && route.storageKey])

  const current = stations[progress.current] || null
  const step = current ? current.steps[stepIndex] || current.steps[0] : null
  const samples = current && route ? route.samplesFor(current.id) : []
  const selectedSample = samples.find((sample) => sample.id === selectedId) || null

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    if (slowTimerRef.current) {
      clearTimeout(slowTimerRef.current)
      slowTimerRef.current = null
    }
  }, [])

  // 取消当前识别轮次：即使底层请求无法中止，也忽略其后续回调
  const cancelRound = useCallback(() => {
    roundRef.current += 1
    clearTimer()
    setSlow(false)
    setPrepareInfo(null)
  }, [clearTimer])

  useEffect(
    () => () => {
      roundRef.current += 1
      clearTimer()
      if (matcherRef.current) {
        try {
          matcherRef.current.dispose()
        } catch (err) {
          // 忽略释放失败
        }
      }
    },
    [clearTimer]
  )

  const ensureMatcher = useCallback(async () => {
    if (matcherRef.current) return matcherRef.current
    if (preparingRef.current) return preparingRef.current
    setPrepareInfo({ phase: 'model', message: '正在准备本地识别模型…' })
    const matcher = new LandmarkMatcher(stations.map(stationLandmark))
    const task = (async () => {
      try {
        const ready = await matcher.prepare((info) => setPrepareInfo(info))
        if (!ready || ready.ready === 0) throw fail('reference', '没有可用的地标参考图')
        matcherRef.current = matcher
        return matcher
      } catch (err) {
        try {
          matcher.dispose()
        } catch (disposeErr) {
          // 忽略释放失败
        }
        throw err.code ? err : fail('model', '识别模型没能加载成功')
      } finally {
        preparingRef.current = null
      }
    })()
    preparingRef.current = task
    return task
  }, [stations])

  const resetRound = () => {
    cancelRound()
    submittingRef.current = false
    chestOpeningRef.current = false
    setSelectedId('')
    setResult(null)
    setRecognizeError(null)
    setChestOpen(false)
    setViewerFailed(false)
    setAnswerIndex(null)
    setAnswerError('')
    setStepIndex(0)
  }

  const startRecognition = async () => {
    if (!current || !selectedSample) return
    const round = roundRef.current + 1
    roundRef.current = round
    clearTimer()
    setShowResume(false)
    setPhase('preparing')
    setResult(null)
    setRecognizeError(null)
    setSlow(false)
    setAnswerError('')
    setViewerFailed(false)
    setPrepareInfo({ phase: 'model', message: '正在准备本地识别模型…' })

    // 约 5 秒仍未出结果时给出继续等待、取消或重试的入口，不自动判定通过
    slowTimerRef.current = setTimeout(() => {
      if (roundRef.current === round) setSlow(true)
    }, SLOW_HINT_MS)

    try {
      const matcher = await ensureMatcher()
      if (roundRef.current !== round) return
      const hasStationReference = (matcher.vectors || []).some(
        (item) => String(item._id) === String(current.id)
      )
      if (!hasStationReference) {
        throw fail('reference', `本站（${current.name}）缺少可用的识别参考图`)
      }

      setPrepareInfo({ phase: 'compare', message: '正在比对当前站点地标…' })
      const img = await loadImage(selectedSample.image)
      if (roundRef.current !== round) return

      const canvas = canvasRef.current || document.createElement('canvas')
      drawSquare(img, canvas)
      const matched = await matcher.matchCanvas(canvas)
      if (roundRef.current !== round) return
      clearTimer()

      const top3 = matched ? matched.top3 || [] : []
      const best = matched ? matched.best : null
      const score = best ? best.score : 0
      const ok = Boolean(best && best.id === current.id && score >= current.threshold)
      const matchedOther = Boolean(
        best && best.id !== current.id && score >= (best.treasure.threshold || current.threshold)
      )
      setResult({
        ok,
        top3,
        score,
        bestName: best ? best.name : '',
        matchedOther,
        threshold: current.threshold,
        simulated: false
      })
      if (ok) {
        setPhase('chest')
        sfx.hit()
        vibrate([20, 30, 40])
      } else {
        setPhase('negative')
      }
    } catch (err) {
      if (roundRef.current !== round) return
      clearTimer()
      setRecognizeError({
        code: err.code || 'model',
        message: err.message || '识别没能完成，请重试'
      })
      setPhase('error')
    }
  }

  // 仅当识别服务不可用时，允许用户主动选择明确标记的模拟流程
  const simulateRecognition = () => {
    if (!current) return
    roundRef.current += 1
    clearTimer()
    setRecognizeError(null)
    setSlow(false)
    setResult({
      ok: true,
      top3: [],
      score: null,
      bestName: current.name,
      matchedOther: false,
      threshold: current.threshold,
      simulated: true
    })
    setPhase('chest')
  }

  const openChest = () => {
    if (chestOpen || chestOpeningRef.current) return
    chestOpeningRef.current = true
    setChestOpen(true)
    sfx.open()
    vibrate([30, 40, 60])
    if (timerRef.current) clearTimeout(timerRef.current)
    const round = roundRef.current
    timerRef.current = setTimeout(() => {
      if (roundRef.current !== round) return
      setPhase('quiz')
    }, 1400)
  }

  const submitAnswer = () => {
    if (!current || !step || answerIndex === null || !store) return
    if (submittingRef.current) return
    if (answerIndex !== step.answer) {
      setAnswerError(`答案不对。${step.wrongFeedback || '再看看下面的线索后重试。'}`)
      return
    }
    submittingRef.current = true
    try {
      if (stepIndex < current.steps.length - 1) {
        setAnswerError('')
        setAnswerIndex(null)
        setStepIndex(stepIndex + 1)
        sfx.hit()
        vibrate([20, 30, 40])
      } else {
        const nextProgress = store.stamp(progress, current.id, {
          score: result ? result.score : null,
          simulated: Boolean(result && result.simulated)
        })
        setProgress(nextProgress)
        setStorageWarning(
          nextProgress.persisted === false
            ? '当前浏览器没能保存进度（可能是隐私模式或存储空间不足），刷新后可能丢失，但仍可继续体验。'
            : ''
        )
        setLastStamp({
          station: current,
          score: result ? result.score : null,
          simulated: Boolean(result && result.simulated)
        })
        setAnswerError('')
        setPhase('stamped')
        sfx.achievement()
        vibrate([30, 40, 60])
      }
    } finally {
      submittingRef.current = false
    }
  }

  const goNext = () => {
    if (navigatingRef.current) return
    navigatingRef.current = true
    resetRound()
    setPhase(progress.current >= stations.length ? 'complete' : 'pick')
    navigatingRef.current = false
  }

  const restart = () => {
    if (navigatingRef.current) return
    navigatingRef.current = true
    const empty = store ? store.clear() : emptyTrialProgress()
    setProgress(empty)
    setLastStamp(null)
    setConfirmRestart(false)
    setShowResume(false)
    setStorageWarning('')
    resetRound()
    setPhase('pick')
    navigatingRef.current = false
  }

  const chooseSample = (sampleId) => {
    // 换图时立即作废旧请求，避免旧结果把用户拉回开箱
    cancelRound()
    setSelectedId(sampleId)
    setResult(null)
    setRecognizeError(null)
    setSlow(false)
    setAnswerError('')
    setStepIndex(0)
    if (phase !== 'pick') setPhase('pick')
  }

  const openOverview = () => {
    setConfirmRestart(false)
    setOverviewOpen(true)
  }

  const closeOverview = () => {
    setConfirmRestart(false)
    setOverviewOpen(false)
  }

  // 试玩页隐藏了底部导航，必须有明确的返回入口：有站内历史回上一页，直接进来则回首页
  const goBack = () => {
    if (window.history.state && window.history.state.idx > 0) navigate(-1)
    else navigate('/')
  }

  const renderResume = () => {
    if (!showResume) return null
    return (
      <div className="try-resume">
        <Icon name="refresh" size={15} />
        已恢复本机试玩进度：第 {progress.current + 1} 站
        <span className="try-resume-sep">·</span>
        刷新或关闭页面后可继续
      </div>
    )
  }

  const renderRail = () => (
    <div className="try-rail" aria-label="三站试玩进度">
      {stations.map((station) => {
        const done = Boolean(progress.stamps[station.id])
        const active = current && station.id === current.id
        return (
          <div
            key={station.id}
            className={`try-rail-step ${done ? 'done' : ''} ${active ? 'active' : ''}`}
          >
            <span className="try-rail-dot">{done ? station.stamp.glyph : station.order}</span>
            <span className="try-rail-name">{station.shortName}</span>
            <span className="try-rail-state">
              {done ? '已盖章' : active ? '进行中' : '待解锁'}
            </span>
          </div>
        )
      })}
    </div>
  )

  const renderPick = () => {
    if (!current) return null
    return (
      <section className="try-panel">
        <div className="try-station-head">
          <div>
            <span className="try-eyebrow">{current.badge}</span>
            <h2>{current.name}</h2>
          </div>
        </div>
        <p className="try-intro">{current.intro}</p>
        <p className="try-story">{current.story}</p>

        <StationMaterial content={current.content} />

        <div className="try-panel-head">
          <h3>选一张样例照片</h3>
          <span className="muted">照片只在本机参与识别，不会上传</span>
        </div>
        <div className="try-sample-grid">
          {samples.map((sample) => {
            const active = sample.id === selectedId
            return (
              <button
                key={sample.id}
                type="button"
                className={`try-sample ${active ? 'selected' : ''}`}
                onClick={() => chooseSample(sample.id)}
                aria-pressed={active}
              >
                <img src={sample.image} alt={sample.label} loading="lazy" />
                <span className="try-sample-meta">
                  <span className="try-sample-label">{sample.label}</span>
                  <span className="try-sample-note">{sample.note}</span>
                </span>
              </button>
            )
          })}
        </div>

        {selectedSample && (
          <div className="try-selected-note">
            <Icon name="info" size={15} />
            已选择「{selectedSample.label}」· 来源：{selectedSample.source}
          </div>
        )}

        <div className="try-actions">
          <button
            type="button"
            className="btn btn-primary"
            disabled={!selectedSample}
            onClick={startRecognition}
          >
            <Icon name="scan" size={18} /> 送入识别
          </button>
          <button type="button" className="btn btn-secondary" onClick={openOverview}>
            试玩路线概览
          </button>
        </div>

        <details className="try-tech">
          <summary>技术详情</summary>
          <p>
            识别方式：本站参考图特征比对；本站相似度阈值 {Math.round(current.threshold * 100)}%。
            阈值与候选分数只用于说明识别机制，不参与答题判定。
          </p>
        </details>
      </section>
    )
  }

  const renderPreparing = () => (
    <section className="try-panel try-center">
      <div className="try-scan-preview">
        {selectedSample && <img src={selectedSample.image} alt={selectedSample.label} />}
        <div className="try-scan-overlay">
          <span className="try-scanline" />
          <span className="try-scan-corner tl" />
          <span className="try-scan-corner tr" />
          <span className="try-scan-corner bl" />
          <span className="try-scan-corner br" />
        </div>
      </div>
      <h3>{prepareInfo && prepareInfo.phase === 'compare' ? '正在比对地标特征…' : '正在准备识别…'}</h3>
      <p className="muted">
        {prepareInfo && prepareInfo.message
          ? prepareInfo.message
          : '正在比对地标特征，首次识别需加载本地模型'}
      </p>
      {prepareInfo && prepareInfo.phase === 'references' && prepareInfo.total > 0 && (
        <>
          <div className="progress try-progress">
            <div
              className="progress-bar"
              style={{ width: `${Math.round((prepareInfo.done / prepareInfo.total) * 100)}%` }}
            />
          </div>
          <span className="muted try-progress-text">
            参考图 {prepareInfo.done}/{prepareInfo.total}
          </span>
        </>
      )}
      {slow && (
        <p className="try-slow-note">
          识别时间比平时长（约 5 秒以上）。可以继续等待，也可以取消后换一张照片或重试。
        </p>
      )}
      <div className="try-actions try-center-actions">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            cancelRound()
            setPhase('pick')
          }}
        >
          取消
        </button>
        {slow && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              cancelRound()
              startRecognition()
            }}
          >
            <Icon name="refresh" size={17} /> 重试
          </button>
        )}
      </div>
    </section>
  )

  const renderNegative = () => {
    if (!current || !result) return null
    return (
      <section className="try-panel">
        <div className="try-result-head try-result-bad">
          <span className="try-result-icon">
            <Icon name="alert" size={22} />
          </span>
          <div>
            <h3>这张图没能识别为本站地标</h3>
            <p className="muted">
              {result.matchedOther
                ? `画面里更像是另一处地标，不是第 ${current.order} 站「${current.name}」。`
                : `本次相似度 ${Math.round(result.score * 100)}%，没有达到本站要求，所以不会开箱。`}
            </p>
          </div>
        </div>
        {selectedSample && (
          <div className="try-negative-preview">
            <img src={selectedSample.image} alt={selectedSample.label} />
            <div>
              <strong>{selectedSample.label}</strong>
              <p className="muted">{selectedSample.note}</p>
            </div>
          </div>
        )}
        <div className="try-tip">
          <Icon name="info" size={15} />
          可以换一张当前站点的样例照片，或换一个角度再试；识别通过后才会开箱。
        </div>
        <details className="try-tech">
          <summary>技术详情</summary>
          <ScoreBars top3={result.top3} threshold={current.threshold} />
          <p>本站相似度阈值 {Math.round(current.threshold * 100)}%，低于阈值不开箱。</p>
        </details>
        <div className="try-actions">
          <button type="button" className="btn btn-primary" onClick={() => setPhase('pick')}>
            <Icon name="refresh" size={17} /> 换一张照片
          </button>
          {result.top3 && result.top3.length > 0 && (
            <button type="button" className="btn btn-secondary" onClick={startRecognition}>
              重新识别这张
            </button>
          )}
          <button type="button" className="btn btn-secondary" onClick={openOverview}>
            试玩路线概览
          </button>
        </div>
      </section>
    )
  }

  // 本校宝藏点不足 3 处时给出明确说明，避免误以为还是江农示例
  const renderUnavailable = () => {
    const label =
      (route && route.schoolLabel) || (currentSchool && currentSchool.name) || '本校区'
    const count = route && typeof route.count === 'number' ? route.count : 0
    return (
      <section className="try-panel try-center">
        <div className="try-result-icon try-result-icon-bad">
          <Icon name="lock" size={24} />
        </div>
        <h3>{label}暂未开放三站试玩</h3>
        <p className="muted">
          试玩按当前校区的宝藏点生成，需要至少 3 处带地标参考图的宝藏点（当前可用 {count} 处）。
          可以先在地图上浏览本校区，或切换到已开放的校区再体验。
        </p>
        <div className="try-actions try-center-actions">
          <Link to="/" className="btn btn-primary">
            返回首页
          </Link>
          <Link to="/map" className="btn btn-secondary">
            看看校园地图
          </Link>
        </div>
      </section>
    )
  }

  const renderError = () => {
    const errorInfo = recognizeError || { code: 'model', message: '' }
    const titles = {
      model: '识别模型没能加载',
      reference: '本站参考图不可用',
      sample: '样张没能加载'
    }
    const tips = {
      model: '可能是网络或浏览器性能限制。可以重试加载，或使用明确标记的模拟开箱继续体验流程。',
      reference: '这是素材配置问题，不是你的照片选错了。可以先用其他站点体验，或使用明确标记的模拟开箱。',
      sample: '样例照片没能读取，可以换一张样例再试，或使用明确标记的模拟开箱。'
    }
    return (
      <section className="try-panel try-center">
        <div className="try-result-icon try-result-icon-bad">
          <Icon name="alert" size={24} />
        </div>
        <h3>{titles[errorInfo.code] || '识别没能完成'}</h3>
        <p className="muted">{errorInfo.message || tips[errorInfo.code] || tips.model}</p>
        <div className="try-actions try-center-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setRecognizeError(null)
              startRecognition()
            }}
          >
            <Icon name="refresh" size={17} /> 重试
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => setPhase('pick')}>
            换一张照片
          </button>
          <button type="button" className="btn btn-secondary" onClick={simulateRecognition}>
            模拟开箱（明确标记）
          </button>
        </div>
        <p className="try-small-note">
          模拟开箱只在识别服务不可用时提供，会在开箱、答题与盖章中标注「模拟」，不代表真实识别结果。
        </p>
      </section>
    )
  }

  const renderChest = () => {
    if (!current) return null
    const simulated = Boolean(result && result.simulated)
    const simpleChest = !webglOk || viewerFailed
    return (
      <section className="try-panel">
        <div className="try-result-head try-result-good">
          <span className="try-result-icon">
            <Icon name="check" size={22} />
          </span>
          <div>
            <h3>
              {simulated ? `模拟开箱 · ${current.name}` : `识别通过 · ${current.name}`}
            </h3>
            <p className="muted">
              {simulated
                ? '这是标注过的模拟识别结果：识别服务不可用，仅用于体验开箱与答题流程。'
                : `本次相似度 ${Math.round((result ? result.score : 0) * 100)}%，已达到本站要求。`}
            </p>
          </div>
        </div>
        {simulated && <span className="try-badge warning">模拟识别</span>}

        <div className="try-chest-stage">
          {simpleChest ? (
            <div className={`try-chest-fallback ${chestOpen ? 'open' : ''}`}>
              <span className="try-chest-lid" />
              <span className="try-chest-body" />
              <span className="try-chest-tag">
                {simulated ? '模拟开箱 · 标记' : '简化开箱 · 3D 不可用'}
              </span>
            </div>
          ) : (
            <Suspense
              fallback={
                <div className="try-chest-loading">
                  <div className="spinner" />
                  <span>加载 3D 宝箱…</span>
                </div>
              }
            >
              <ARModelViewer
                modelUrl=""
                open={chestOpen}
                className="try-chest-viewer"
                onError={() => setViewerFailed(true)}
              />
            </Suspense>
          )}
        </div>

        <p className="try-chest-tip">
          {chestOpen
            ? '宝箱已开启，正在进入答题…'
            : simpleChest
              ? '3D 暂时不可用，已改用简化开箱；识别结果仍然有效，可以继续答题。'
              : '识别已通过，打开宝箱领取本站的题目。'}
        </p>
        <div className="try-actions">
          <button type="button" className="btn btn-primary" disabled={chestOpen} onClick={openChest}>
            <Icon name="gift" size={18} /> {chestOpen ? '正在开箱…' : '打开宝箱'}
          </button>
          {!chestOpen && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setStepIndex(0)
                setPhase('pick')
              }}
            >
              换一张照片
            </button>
          )}
        </div>
      </section>
    )
  }

  const renderQuiz = () => {
    if (!current || !step) return null
    const question = step
    return (
      <section className="try-panel">
        <div className="try-station-head">
          <div>
            <span className="try-eyebrow">{current.badge} · 答题</span>
            <h2>{question.title || '回答正确即可盖章'}</h2>
          </div>
          <StampSeal station={current} size="sm" />
        </div>
        {current.steps.length > 1 && (
          <div className="try-step-indicator">
            第 {stepIndex + 1} / {current.steps.length} 题
          </div>
        )}
        <p className="try-question">{question.question}</p>
        <div className="try-options">
          {question.options.map((option, index) => (
            <button
              key={option}
              type="button"
              className={`try-option ${answerIndex === index ? 'selected' : ''}`}
              onClick={() => {
                setAnswerIndex(index)
                setAnswerError('')
              }}
            >
              <span className="try-option-key">{String.fromCharCode(65 + index)}</span>
              {option}
            </button>
          ))}
        </div>

        <StationMaterial content={current.content} />

        <StationGuide
          station={current}
          question={question}
          questionKey={`${current.id}:${step.id}`}
          mode="remote"
        />
        {answerError && <div className="error try-answer-error">{answerError}</div>}
        <div className="try-actions">
          <button
            type="button"
            className="btn btn-primary"
            disabled={answerIndex === null}
            onClick={submitAnswer}
          >
            提交答案
          </button>
          <button type="button" className="btn btn-secondary" onClick={openOverview}>
            试玩路线概览
          </button>
        </div>
      </section>
    )
  }

  const renderStamped = () => {
    if (!lastStamp) return null
    const station = lastStamp.station
    const isLast = progress.current >= stations.length
    const nextStation = stations[progress.current] || null
    return (
      <section className="try-panel try-center">
        <StampSeal station={station} />
        <h2 className="try-stamp-title">
          {station.stamp.label} · 第 {station.order} 站完成
        </h2>
        <p className="try-stamp-station">{station.name}</p>
        <p className="try-story try-story-center">
          {station.steps[station.steps.length - 1].explanation}
        </p>
        {station.tip && (
          <div className="try-tip try-tip-center">
            <Icon name="sparkles" size={15} />
            带走一条校园技巧：{station.tip}
          </div>
        )}
        {lastStamp.simulated && (
          <span className="try-badge warning">模拟识别 · 模拟开箱 · 仅体验流程</span>
        )}
        {storageWarning && <p className="try-small-note try-warn">{storageWarning}</p>}
        <div className="try-actions try-center-actions">
          <button type="button" className="btn btn-primary" onClick={goNext}>
            {isLast ? '查看通关与纪念卡' : `下一步：${nextStation ? nextStation.shortName : '继续'}`}
          </button>
          <button type="button" className="btn btn-secondary" onClick={openOverview}>
            试玩路线概览
          </button>
        </div>
      </section>
    )
  }

  const renderComplete = () => (
    <section className="try-panel try-center">
      <span className="try-complete-mark">三站通关</span>
      <h2>你已经走完{route ? route.routeName : '这条试玩路线'}</h2>
      <p className="muted">
        {stations.map((station) => station.shortName).join('、')}，三枚印章都已盖好。
      </p>
      <div className="try-stamp-row">
        {stations.map((station) => (
          <div key={station.id} className="try-stamp-item">
            <StampSeal station={station} size="sm" />
            <span>{station.shortName}</span>
            <span className="try-stamp-item-state">
              {progress.stamps[station.id]?.simulated ? '模拟' : '已盖章'}
            </span>
          </div>
        ))}
      </div>
      <div className="try-tip try-tip-center">
        <Icon name="shield" size={15} />
        试玩进度只保存在当前浏览器，不会写入正式解锁、答题计分或排行榜。
      </div>
      {confirmRestart ? (
        <div className="try-confirm">
          <span>确定清空本机试玩进度并重新开始？</span>
          <div className="try-actions try-center-actions">
            <button type="button" className="btn btn-danger btn-sm" onClick={restart}>
              确认重新开始
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setConfirmRestart(false)}
            >
              取消
            </button>
          </div>
        </div>
      ) : (
        <div className="try-actions try-center-actions">
          <button type="button" className="btn btn-primary" onClick={() => setCardOpen(true)}>
            <Icon name="download" size={17} /> 生成纪念卡
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => setConfirmRestart(true)}>
            <Icon name="refresh" size={17} /> 重新开始
          </button>
          <button type="button" className="btn btn-secondary" onClick={openOverview}>
            试玩路线概览
          </button>
          <Link to="/" className="btn btn-secondary">
            返回首页
          </Link>
        </div>
      )}

      <JourneyCard
        open={cardOpen}
        onClose={() => setCardOpen(false)}
        data={{
          routeName: route ? route.routeName : '三站试玩',
          subtitle: '新生校园探索手册 · 远程试玩',
          nickname: '远程试玩体验官',
          schoolName: route ? route.schoolName : '',
          stamps: stations.map((station) => ({
            glyph: station.stamp.glyph,
            label: station.stamp.label
          })),
          tips: route ? route.tips : [],
          kicker: route && route.cardMeta ? route.cardMeta.kicker : '',
          footerText: route && route.cardMeta ? route.cardMeta.footerText : '',
          sealTop: route && route.cardMeta ? route.cardMeta.sealTop : '',
          sealBottom: route && route.cardMeta ? route.cardMeta.sealBottom : '',
          filePrefix: route && route.cardMeta ? route.cardMeta.filePrefix : '',
          // 使用首次通关时间，隔天重新打开不会变成当天
          completedAt: progress.completedAt || undefined
        }}
      />
    </section>
  )

  // 试玩路线概览：所有返回入口统一打开它，避免跳到需要登录的正式路线
  const renderOverview = () => {
    if (!overviewOpen) return null
    return (
      <div className="modal-backdrop" onClick={closeOverview}>
        <div className="modal try-overview" onClick={(event) => event.stopPropagation()}>
          <div className="modal-head">
            <h3 style={{ fontSize: '17px' }}>试玩路线概览</h3>
            <button className="modal-close" onClick={closeOverview} aria-label="关闭">
              <Icon name="close" size={18} />
            </button>
          </div>
          <p className="muted try-overview-note">
            这是免登录的试玩路线「{route ? route.routeName : '三站试玩'}
            」，进度只保存在当前浏览器。
          </p>
          <ol className="try-overview-list">
            {stations.map((station) => {
              const done = Boolean(progress.stamps[station.id])
              const active = current && station.id === current.id && !done
              const state = done ? '已完成' : active ? '当前' : '待解锁'
              return (
                <li key={station.id} className={`try-overview-item ${done ? 'done' : ''} ${active ? 'active' : ''}`}>
                  <span className="try-overview-seal" style={{ '--seal': station.accent }}>
                    {done ? station.stamp.glyph : station.order}
                  </span>
                  <div className="grow">
                    <strong>{station.name}</strong>
                    <span className="muted">
                      {station.badge} · {station.stamp.label} · {state}
                    </span>
                  </div>
                </li>
              )
            })}
          </ol>

          {confirmRestart ? (
            <div className="try-confirm">
              <span>重新开始只会清空本路线的试玩进度，确定吗？</span>
              <div className="try-actions try-center-actions">
                <button type="button" className="btn btn-danger btn-sm" onClick={restart}>
                  确认重新开始
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setConfirmRestart(false)}
                >
                  取消
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="try-actions try-center-actions">
                <button type="button" className="btn btn-primary" onClick={closeOverview}>
                  关闭，继续当前步骤
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setConfirmRestart(true)}
                >
                  重新开始
                </button>
              </div>
              <Link className="btn btn-secondary try-overview-home" to="/">
                返回首页
              </Link>
            </>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="try-page">
      <canvas ref={canvasRef} className="try-hidden-canvas" width={INPUT_SIZE} height={INPUT_SIZE} aria-hidden="true" />
      <div className="try-shell">
        <header className="try-hero">
          <div className="try-hero-top">
            <div className="try-hero-left">
              <button type="button" className="try-hero-back" onClick={goBack} aria-label="返回">
                <Icon name="chevron" size={14} />
                <span>返回</span>
              </button>
              <span className="try-eyebrow">
                {route ? `${route.routeName} · 远程试玩` : '三站试玩 · 远程体验'}
              </span>
            </div>
            <button type="button" className="try-hero-link" onClick={openOverview}>
              试玩路线概览 <Icon name="chevron" size={13} />
            </button>
          </div>
          <h1>不用到校，也能走完三站</h1>
          <p>
            选一张内置样例照片，真实送入地标识别，再体验开箱、答题与盖章。无需登录、相机或定位。
          </p>
          <div className="try-badges">
            <span className="try-badge">
              <Icon name="shield" size={13} /> 无需登录
            </span>
            <span className="try-badge">
              <Icon name="camera" size={13} /> 无需相机
            </span>
            <span className="try-badge">
              <Icon name="location" size={13} /> 无需定位
            </span>
            <span className="try-badge">
              <Icon name="refresh" size={13} /> 本机存档
            </span>
          </div>

          {/* 给评委/评审一条 30 秒看完的动线：只展开步骤说明，不跳转、不改变当前进度 */}
          <div className="try-tour">
            <button
              type="button"
              className="try-tour-capsule"
              aria-expanded={tourOpen}
              onClick={() => setTourOpen((open) => !open)}
            >
              <Icon name="zap" size={13} />
              30 秒看完整个流程
              <span className="try-tour-caret" aria-hidden="true">
                {tourOpen ? '收起' : '展开'}
              </span>
            </button>
            {tourOpen && (
              <ol className="try-tour-steps">
                <li>
                  <b>01</b>
                  <span>选一张样例照片</span>
                  <em>内置地标参考图，不上传</em>
                </li>
                <li>
                  <b>02</b>
                  <span>送入地标识别</span>
                  <em>本机比对特征，给出相似度</em>
                </li>
                <li>
                  <b>03</b>
                  <span>宝箱开启</span>
                  <em>识别通过即开箱</em>
                </li>
                <li>
                  <b>04</b>
                  <span>答一道题</span>
                  <em>答对才可继续</em>
                </li>
                <li>
                  <b>05</b>
                  <span>盖章与纪念卡</span>
                  <em>三站完成生成纪念卡</em>
                </li>
              </ol>
            )}
          </div>
        </header>

        {renderRail()}
        {renderResume()}
        {storageWarning && <p className="try-small-note try-warn">{storageWarning}</p>}

        {phase === 'loading' && (
          <section className="try-panel try-center">
            <div className="spinner" />
            <p className="muted" style={{ marginTop: '12px' }}>
              正在读取{currentSchool ? currentSchool.name : '当前校区'}的试玩路线…
            </p>
          </section>
        )}
        {phase === 'unavailable' && renderUnavailable()}
        {phase === 'pick' && renderPick()}
        {phase === 'preparing' && renderPreparing()}
        {phase === 'negative' && renderNegative()}
        {phase === 'error' && renderError()}
        {phase === 'chest' && renderChest()}
        {phase === 'quiz' && renderQuiz()}
        {phase === 'stamped' && renderStamped()}
        {phase === 'complete' && renderComplete()}

        <footer className="try-footer">
          <span>试玩不调用正式解锁、答题计分或排行榜写入接口。</span>
          <span>现场 AR 识别请在正式路线中使用；这里的样例照片仅用于体验流程。</span>
        </footer>

        {renderOverview()}
      </div>
    </div>
  )
}

export default TryTrial
