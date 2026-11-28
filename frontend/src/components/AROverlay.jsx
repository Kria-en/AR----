import { formatDistance } from '../services/geo'

/**
 * AR 叠加层增强：暗角、命中锁定动画、方向指示与状态角标。
 * 纯展示组件，不触发任何逻辑，pointer-events 由样式关闭。
 */
function AROverlay({ stage, nearest, heading, lowMode, muted }) {
  if (stage !== 'scanning' && stage !== 'matched') return null

  const relative =
    nearest && typeof heading === 'number' ? ((nearest.bearing - heading + 540) % 360) - 180 : null

  return (
    <div className={`ar-overlay ${stage === 'matched' ? 'is-locked' : ''}`}>
      <div className="ar-overlay-vignette" />

      {stage === 'matched' && (
        <div className="ar-lock">
          <span className="ar-lock-ring" />
          <span className="ar-lock-text">已锁定</span>
        </div>
      )}

      {stage === 'scanning' && relative !== null && (
        <div className="ar-direction">
          <span className="ar-direction-arrow" style={{ transform: `rotate(${relative}deg)` }}>
            ▲
          </span>
          <span className="ar-direction-text">
            {nearest.name} · {formatDistance(nearest.distance)}
          </span>
        </div>
      )}

      <div className="ar-badges">
        {lowMode && <span className="ar-badge">流畅模式</span>}
        {muted && <span className="ar-badge">已静音</span>}
      </div>
    </div>
  )
}

export default AROverlay
