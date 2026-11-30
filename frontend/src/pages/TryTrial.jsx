import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../components/Icon'
import StationGuide from '../components/StationGuide'
import JourneyCard from '../components/JourneyCard'
import { sfx, vibrate } from '../services/audio'
import { LandmarkMatcher, INPUT_SIZE } from '../services/landmarkRecognizer'
import {
  ROUTE_STATIONS,
  TRY_STORAGE_KEY,
  TRY_CAMPUS_TIPS,
  samplesForStation,
  stationLandmark,
  readTrialProgress,
  stampTrialProgress,
  clearTrialProgress,
  canUseWebGL
} from '../services/journeyTrial'

const ARModelViewer = lazy(() => import('../components/ARModelViewer'))

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('样例照片加载失败'))
    img.src = src
  })
}

// 与实时识别保持一致的取景方式：居中裁切为正方形再送入模型
function drawSquare(img, canvas, size = INPUT_SIZE) {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('浏览器不支持画布')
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

// 公开试玩：无需登录、相机或定位；识别、开箱、答题全部在本机完成
function TryTrial() {
  const [initialProgress] = useState(() => readTrialProgress())
  const [progress, setProgress] = useState(initialProgress)
  const [phase, setPhase] = useState(
    initialProgress.current >= ROUTE_STATIONS.length ? 'complete' : 'pick'
  )
  const [stepIndex, setStepIndex] = useState(0)
  const [selectedId, setSelectedId] = useState('')
  const [result, setResult] = useState(null)
  const [prepareInfo, setPrepareInfo] = useState(null)
  const [modelError, setModelError] = useState('')
  const [chestOpen, setChestOpen] = useState(false)
  const [answerIndex, setAnswerIndex] = useState(null)
  const [answerError, setAnswerError] = useState('')
  const [lastStamp, setLastStamp] = useState(null)
  const [confirmRestart, setConfirmRestart] = useState(false)
  const [cardOpen, setCardOpen] = useState(false)
  const [showResume, setShowResume] = useState(
    Object.keys(initialProgress.stamps || {}).length > 0 &&
      initialProgress.current < ROUTE_STATIONS.length
  )
  const [webglOk] = useState(() => canUseWebGL())

  const matcherRef = useRef(null)
  const preparingRef = useRef(null)
  const canvasRef = useRef(null)
  const timerRef = useRef(null)

  const current = ROUTE_STATIONS[progress.current] || null
  const step = current ? current.steps[stepIndex] || current.steps[0] : null
  const samples = current ? samplesForStation(current.id) : []
  const selectedSample = samples.find((sample) => sample.id === selectedId) || null

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  useEffect(
    () => () => {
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
    setPrepareInfo({ phase: 'model', message: '加载本地识别模型…' })
    const matcher = new LandmarkMatcher(ROUTE_STATIONS.map(stationLandmark))
    const task = (async () => {
      try {
        const ready = await matcher.prepare((info) => setPrepareInfo(info))
        if (!ready || ready.ready === 0) throw new Error('没有可用的地标参考图')
        matcherRef.current = matcher
        return matcher
      } catch (err) {
        try {
          matcher.dispose()
        } catch (disposeErr) {
          // 忽略释放失败
        }
        throw err
      } finally {
        preparingRef.current = null
      }
    })()
    preparingRef.current = task
    return task
  }, [])

  const resetRound = () => {
    clearTimer()
    setSelectedId('')
    setResult(null)
    setModelError('')
    setPrepareInfo(null)
    setChestOpen(false)
    setAnswerIndex(null)
    setAnswerError('')
    setStepIndex(0)
  }

  const startRecognition = async () => {
    if (!current || !selectedSample) return
    setShowResume(false)
    setPhase('preparing')
    setResult(null)
    setModelError('')
    setAnswerError('')
    try {
      const matcher = await ensureMatcher()
      const img = await loadImage(selectedSample.image)
      const canvas = canvasRef.current || document.createElement('canvas')
      drawSquare(img, canvas)
      const matched = await matcher.matchCanvas(canvas)
      const top3 = matched ? matched.top3 || [] : []
      const best = matched ? matched.best : null
      const score = best ? best.score : 0
      const ok = Boolean(best && best.id === current.id && score >= current.threshold)
      const matchedOther = Boolean(
        best && best.id !== current.id && score >= (best.treasure.threshold || current.threshold)
      )
      const info = {
        ok,
        top3,
        score,
        bestName: best ? best.name : '',
        matchedOther,
        threshold: current.threshold,
        simulated: false
      }
      setResult(info)
      if (ok) {
        setPhase('chest')
        sfx.hit()
        vibrate([20, 30, 40])
      } else {
        setPhase('negative')
      }
    } catch (err) {
      setModelError(err.message || '识别失败，请重试')
      setPhase('error')
    }
  }

  const simulateRecognition = () => {
    if (!current) return
    setResult({
      ok: true,
      top3: [],
      score: null,
      bestName: current.name,
      matchedOther: false,
      threshold: current.threshold,
      simulated: true
    })
    setModelError('')
    setPhase('chest')
  }

  const openChest = () => {
    if (chestOpen) return
    setChestOpen(true)
    sfx.open()
    vibrate([30, 40, 60])
    clearTimer()
    timerRef.current = setTimeout(() => setPhase('quiz'), 1400)
  }

  const submitAnswer = () => {
    if (!current || !step || answerIndex === null) return
    if (answerIndex !== step.answer) {
      setAnswerError('答案不对，再看看提示后重试。')
      return
    }
    if (stepIndex < current.steps.length - 1) {
      setAnswerError('')
      setPhase('correct')
      sfx.hit()
      vibrate([20, 30, 40])
      return
    }
    const nextProgress = stampTrialProgress(progress, current.id, {
      score: result ? result.score : null,
      simulated: Boolean(result && result.simulated)
    })
    setProgress(nextProgress)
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

  const goNext = () => {
    resetRound()
    if (progress.current >= ROUTE_STATIONS.length) {
      setPhase('complete')
    } else {
      setPhase('pick')
    }
  }

  const restart = () => {
    const empty = clearTrialProgress()
    setProgress(empty)
    setLastStamp(null)
    setConfirmRestart(false)
    setShowResume(false)
    resetRound()
    setPhase('pick')
  }

  const chooseSample = (sampleId) => {
    setSelectedId(sampleId)
    setResult(null)
    setAnswerError('')
    setStepIndex(0)
    if (phase !== 'pick') setPhase('pick')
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
      {ROUTE_STATIONS.map((station) => {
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
          <span className="try-threshold">识别阈值 {Math.round(current.threshold * 100)}%</span>
        </div>
        <p className="try-intro">{current.intro}</p>
        <p className="try-story">{current.story}</p>

        <div className="try-panel-head">
          <h3>选一张样例照片</h3>
          <span className="muted">照片只在本机参与识别，不会上传</span>
        </div>
        <div className="try-sample-grid">
          {samples.map((sample) => {
            const active = sample.id === selectedId
            const tag =
              sample.kind === 'reference'
                ? '参考视角'
                : sample.kind === 'positive'
                  ? '模拟实拍'
                  : sample.kind === 'wrong'
                    ? '错误站点'
                    : '干扰图'
            return (
              <button
                key={sample.id}
                type="button"
                className={`try-sample ${active ? 'selected' : ''}`}
                onClick={() => chooseSample(sample.id)}
                aria-pressed={active}
              >
                <img src={sample.image} alt={sample.label} loading="lazy" />
                <span className={`try-sample-tag ${sample.kind}`}>{tag}</span>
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
            已选择「{selectedSample.label}」
            {selectedSample.pendingRealShot ? ' · 实拍样张待补，当前为参考图裁切' : ''}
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
          <Link className="btn btn-secondary" to="/journey">
            去现场模式
          </Link>
        </div>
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
      <h3>正在识别当前站点…</h3>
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
      <button type="button" className="btn btn-secondary mt-16" onClick={() => setPhase('pick')}>
        取消
      </button>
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
            <h3>没有识别为当前站点</h3>
            <p className="muted">
              {result.matchedOther
                ? `更接近「${result.bestName}」，不是第 ${current.order} 站 ${current.name}。`
                : `最高相似度 ${Math.round(result.score * 100)}%，低于本站阈值 ${Math.round(
                    current.threshold * 100
                  )}%。`}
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
        <ScoreBars top3={result.top3} threshold={current.threshold} />
        <div className="try-tip">
          <Icon name="info" size={15} />
          反例验证通过：错误站点或干扰图不会进入开箱。换一张当前站点的样例再试。
        </div>
        <div className="try-actions">
          <button type="button" className="btn btn-primary" onClick={() => setPhase('pick')}>
            <Icon name="refresh" size={17} /> 换一张照片
          </button>
          <Link className="btn btn-secondary" to="/journey">
            去现场识别
          </Link>
        </div>
      </section>
    )
  }

  const renderError = () => (
    <section className="try-panel try-center">
      <div className="try-result-icon try-result-icon-bad">
        <Icon name="alert" size={24} />
      </div>
      <h3>识别模型加载失败</h3>
      <p className="muted">
        {modelError || '可能是网络或浏览器性能限制。可重试加载，或使用明确标记的模拟开箱继续体验。'}
      </p>
      <div className="try-actions try-center-actions">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            setModelError('')
            startRecognition()
          }}
        >
          <Icon name="refresh" size={17} /> 重试加载
        </button>
        <button type="button" className="btn btn-secondary" onClick={simulateRecognition}>
          模拟开箱（标记）
        </button>
      </div>
      <p className="try-small-note">
        模拟开箱会明确标注为“模拟识别”，只用于体验流程，不代表真实识别结果。
      </p>
    </section>
  )

  const renderChest = () => {
    if (!current) return null
    return (
      <section className="try-panel">
        <div className="try-result-head try-result-good">
          <span className="try-result-icon">
            <Icon name="check" size={22} />
          </span>
          <div>
            <h3>识别成功 · {current.name}</h3>
            <p className="muted">
              {result && result.simulated
                ? '模拟识别结果，已明确标记；真实识别模型不可用。'
                : `置信度 ${Math.round((result ? result.score : 0) * 100)}%，已达到本站阈值。`}
            </p>
          </div>
        </div>
        {result && result.simulated && <span className="try-badge warning">模拟识别</span>}

        <div className="try-chest-stage">
          {webglOk ? (
            <Suspense
              fallback={
                <div className="try-chest-loading">
                  <div className="spinner" />
                  <span>加载 3D 宝箱…</span>
                </div>
              }
            >
              <ARModelViewer modelUrl="" open={chestOpen} className="try-chest-viewer" />
            </Suspense>
          ) : (
            <div className={`try-chest-fallback ${chestOpen ? 'open' : ''}`}>
              <span className="try-chest-lid" />
              <span className="try-chest-body" />
              <span className="try-chest-tag">模拟开箱 · 3D 不可用</span>
            </div>
          )}
        </div>

        <p className="try-chest-tip">
          {chestOpen ? '宝箱已开启，正在进入答题…' : '识别已通过，打开宝箱领取本站的题目。'}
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

  const renderCorrect = () => {
    if (!current || !step) return null
    return (
      <section className="try-panel try-center">
        <span className="try-result-icon try-result-good">
          <Icon name="check" size={24} />
        </span>
        <h3>{step.title} · 回答正确</h3>
        <p className="try-story try-story-center">{step.explanation}</p>
        <p className="muted">
          第 {stepIndex + 1} / {current.steps.length} 题已完成
        </p>
        <div className="try-actions try-center-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setStepIndex(stepIndex + 1)
              setAnswerIndex(null)
              setPhase('quiz')
            }}
          >
            继续答题
          </button>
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
        <StationGuide station={current} question={question} mode="remote" />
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
          <Link className="btn btn-secondary" to="/journey">
            返回路线
          </Link>
        </div>
      </section>
    )
  }

  const renderStamped = () => {
    if (!lastStamp) return null
    const station = lastStamp.station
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
        {lastStamp.simulated && (
          <span className="try-badge warning">模拟识别 · 模拟开箱 · 仅体验流程</span>
        )}
        <div className="try-actions try-center-actions">
          <button type="button" className="btn btn-primary" onClick={goNext}>
            {progress.current >= ROUTE_STATIONS.length ? '查看通关' : '前往下一站'}
          </button>
          <Link className="btn btn-secondary" to="/journey">
            返回路线
          </Link>
        </div>
      </section>
    )
  }

  const renderComplete = () => (
    <section className="try-panel try-center">
      <span className="try-complete-mark">三站通关</span>
      <h2>你已经走完江农第一站</h2>
      <p className="muted">先贤雕像、东区图书馆、东区综合楼，三枚印章都已盖好。</p>
      <div className="try-stamp-row">
        {ROUTE_STATIONS.map((station) => (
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
          <Link className="btn btn-secondary" to="/journey">
            去现场模式
          </Link>
        </div>
      )}

      <JourneyCard
        open={cardOpen}
        onClose={() => setCardOpen(false)}
        data={{
          routeName: '江农第一站',
          subtitle: '新生校园探索手册 · 远程试玩',
          nickname: '远程试玩体验官',
          schoolName: '江西农业大学 · 东区',
          stamps: ROUTE_STATIONS.map((station) => ({
            glyph: station.stamp.glyph,
            label: station.stamp.label
          })),
          tips: TRY_CAMPUS_TIPS
        }}
      />
    </section>
  )

  return (
    <div className="try-page">
      <canvas ref={canvasRef} className="try-hidden-canvas" width={INPUT_SIZE} height={INPUT_SIZE} aria-hidden="true" />
      <div className="try-shell">
        <header className="try-hero">
          <div className="try-hero-top">
            <span className="try-eyebrow">江农第一站 · 远程试玩</span>
            <Link className="try-hero-link" to="/journey">
              现场模式 <Icon name="chevron" size={13} />
            </Link>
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
        </header>

        {renderRail()}
        {renderResume()}

        {phase === 'pick' && renderPick()}
        {phase === 'preparing' && renderPreparing()}
        {phase === 'negative' && renderNegative()}
        {phase === 'error' && renderError()}
        {phase === 'chest' && renderChest()}
        {phase === 'quiz' && renderQuiz()}
        {phase === 'correct' && renderCorrect()}
        {phase === 'stamped' && renderStamped()}
        {phase === 'complete' && renderComplete()}

        <div className="try-pending">
          <strong>素材待补</strong>
          当前正例中的“模拟实拍”由参考图裁切、旋转生成，仅用于验证识别链路；正式实拍样张与更多干扰图待补。
          现场手机实景识别尚未在真机验收。
        </div>

        <footer className="try-footer">
          <span>试玩不调用正式解锁、答题计分或排行榜写入接口。</span>
          <span>进度保存在 localStorage，可刷新续玩或重新开始。</span>
        </footer>
      </div>
    </div>
  )
}

export default TryTrial
