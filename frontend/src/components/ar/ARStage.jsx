import { lazy, Suspense, useEffect, useState } from 'react'
import Icon from '../../components/Icon'
import AROverlay from '../../components/AROverlay'
import { formatDistance } from '../../services/geo'
import { MIN_VISIBLE_SCORE } from '../../services/landmarkRecognizer'

const ARModelViewer = lazy(() => import('../../components/ARModelViewer'))
const ARXrStage = lazy(() => import('../../components/ARXrStage'))

// AR 舞台：摄像头画面、识别框、罗盘、状态与操作按钮（纯展示 + 回调）
function ARStage({
  videoRef,
  canvasRef,
  qrCanvasRef,
  stage,
  mode,
  cameraReady,
  xrActive,
  lowMode,
  muted,
  rewardVisible,
  showInfo,
  show3D,
  chestOpened,
  aiVerifying,
  nearbyEmpty,
  hasCoords,
  candidates,
  nearest,
  heading,
  arrowLeft,
  modelStatus,
  error,
  treasure,
  targetHint,
  matched,
  matchedDistance,
  alreadyClaimed,
  outOfRange,
  needsLocation,
  unlockError,
  xrSupported,
  onToggleMute,
  onSkipAnimation,
  onToggle3D,
  onResetScan,
  onStop,
  onSwitchMode,
  onStartLandmark,
  onStartQr,
  onModeChange,
  onUnlock,
  onOpenGuide,
  onEnterXR,
  onExitXR
}) {
  // 3D 初始化失败时退回简化开箱，识别结果与后续解锁流程都不受影响
  const [modelFailed, setModelFailed] = useState(false)
  const treasureKey = treasure ? treasure._id : ''

  // 围栏距离弧：靠近围栏时弧线变长，进入围栏后整段点亮
  const fenceRadius = (treasure && treasure.radius) || 80
  const hasDistance = matchedDistance !== null && matchedDistance !== undefined
  const fenceInside = hasDistance && matchedDistance <= fenceRadius
  const fenceRatio = !hasDistance
    ? 0
    : fenceInside
      ? 1
      : Math.max(0.06, Math.min(1, 1 - matchedDistance / fenceRadius))

  useEffect(() => {
    setModelFailed(false)
  }, [treasureKey, show3D])

  const statusText =
    stage === 'loading'
      ? '正在初始化…'
      : stage === 'scanning'
        ? mode === 'landmark'
          ? aiVerifying
            ? 'AI 复核中…'
            : nearbyEmpty
              ? '附近暂无可识别地标'
              : hasCoords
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
    <div className="ar-stage">
      {xrActive && (
        <Suspense fallback={null}>
          <ARXrStage
            modelUrl={treasure ? treasure.modelUrl : undefined}
            onExit={(message) => onExitXR(message)}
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
        <AROverlay stage={stage} nearest={nearest} heading={heading} lowMode={lowMode} muted={muted} />
      )}

      <div className="ar-topbar">
        <div className="ar-status">
          <span className="ar-dot" />
          {statusText}
        </div>
        <div className="ar-top-actions">
          <button className="ar-retry" onClick={onToggleMute}>
            {muted ? '开启音效' : '静音'}
          </button>
          {stage === 'unlocked' && !rewardVisible && (
            <button className="ar-retry" onClick={onSkipAnimation}>
              跳过动画
            </button>
          )}
          {showInfo && (
            <button className="ar-retry" onClick={onToggle3D}>
              {show3D ? '隐藏 3D' : '显示 3D'}
            </button>
          )}
          {(stage === 'scanning' || stage === 'matched') && (
            <button className="ar-retry" onClick={onResetScan}>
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
          <span className="ar-reticle-scale top" />
          <span className="ar-reticle-scale left" />
          <span className="ar-crosshair" />
          <span className="ar-scanline" />
        </div>
      )}

      {/* 围栏距离弧：只在锁定目标后出现，把「还差多远」变成可读的一小段弧线 */}
      {stage === 'matched' && hasDistance && (
        <div className={`ar-fence ${fenceInside ? 'in' : 'out'}`}>
          <svg className="ar-fence-arc" viewBox="0 0 64 34" aria-hidden="true">
            <path className="ar-fence-track" d="M4 30 A 28 28 0 0 1 60 30" />
            <path
              className="ar-fence-fill"
              d="M4 30 A 28 28 0 0 1 60 30"
              style={{ strokeDasharray: `${87.96 * fenceRatio} 87.96` }}
            />
          </svg>
          <span className="ar-fence-label">
            {fenceInside ? '已在围栏内' : `距围栏 ${formatDistance(matchedDistance - fenceRadius)}`}
          </span>
        </div>
      )}

      {/* 识别成功的一次盖印：纯 CSS 动画，结束即淡出，不占识别帧 */}
      {stage === 'matched' && <span className="ar-seal">已识别</span>}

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
          {targetHint && <div className="ar-hint">{targetHint}</div>}
          <div className="ar-hint">
            {mode === 'landmark' ? '将校园地标准确放入取景框，保持稳定即可识别' : '将二维码放入取景框内'}
          </div>
          <div className="ar-actions">
            <button className="btn btn-secondary" onClick={onStop}>
              <Icon name="stop" size={16} />
              停止
            </button>
            <button className="btn btn-primary" onClick={onSwitchMode}>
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

          {stage === 'loading' && modelStatus.slow && (
            <button
              className="btn btn-secondary mt-16"
              style={{ maxWidth: '260px' }}
              onClick={mode === 'landmark' ? onStartLandmark : onStartQr}
            >
              <Icon name="refresh" size={18} /> 重试
            </button>
          )}

          {stage === 'loading' && !modelStatus.slow && (
            <p className="muted" style={{ fontSize: '12px', marginTop: '10px' }}>
              首次进入需要下载识别模型，请稍候…
            </p>
          )}

          {stage !== 'loading' && (
            <>
              <div className="ar-mode-switch">
                <button className={mode === 'landmark' ? 'active' : ''} onClick={() => onModeChange('landmark')}>
                  AI 地标识别
                </button>
                <button className={mode === 'qr' ? 'active' : ''} onClick={() => onModeChange('qr')}>
                  扫码模式
                </button>
              </div>
              <button
                className="btn btn-primary mt-16"
                style={{ maxWidth: '260px' }}
                onClick={mode === 'landmark' ? onStartLandmark : onStartQr}
              >
                <Icon name={stage === 'error' ? 'refresh' : mode === 'landmark' ? 'scan' : 'qr'} size={18} />
                {stage === 'error'
                  ? '重试'
                  : mode === 'landmark'
                    ? '启动 AR 识别'
                    : '启动扫码'}
              </button>
            </>
          )}
        </div>
      )}

      {showInfo && show3D && treasure && (
        modelFailed ? (
          <div className={`ar-model-fallback ${chestOpened ? 'open' : ''}`} aria-hidden="true">
            <span className="ar-chest-lid" />
            <span className="ar-chest-body" />
            <span className="ar-chest-tag">简化开箱 · 3D 不可用</span>
          </div>
        ) : (
          <Suspense
            fallback={
              <div className="ar-model-loading muted">
                <span className="spinner" />
                正在加载宝藏模型…
              </div>
            }
          >
            <ARModelViewer
              className="ar-model"
              modelUrl={treasure.modelUrl}
              open={chestOpened}
              quality={lowMode ? 'low' : 'high'}
              onError={() => setModelFailed(true)}
            />
          </Suspense>
        )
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

          <button className="ai-guide-entry mb-12" onClick={onOpenGuide}>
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
              <button className="btn btn-secondary mt-12" onClick={onResetScan}>
                继续寻宝
              </button>
              {xrSupported && (
                <button className="btn btn-primary mt-12" onClick={onEnterXR}>
                  <Icon name="scan" size={18} /> 进入真 AR
                </button>
              )}
            </>
          ) : (
            <div className="ar-actions">
              <button className="btn btn-secondary" onClick={onResetScan} disabled={stage === 'unlocking'}>
                重新扫描
              </button>
              <button
                className="btn btn-success"
                onClick={onUnlock}
                disabled={stage === 'unlocking' || (!alreadyClaimed && (outOfRange || needsLocation))}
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
  )
}

export default ARStage
