import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Icon from './Icon'
import Confetti from './Confetti'
import SharePoster from './SharePoster'

function RewardModal({
  open,
  title = '解锁成功',
  treasureName,
  points = 0,
  pointsUnit = '积分',
  pointsHint = '积分已到账',
  achievements = [],
  sponsor = null,
  shareData,
  nextTreasure = null,
  onClose
}) {
  const [display, setDisplay] = useState(0)
  const [shareOpen, setShareOpen] = useState(false)
  const navigate = useNavigate()

  useEffect(() => {
    if (!open) {
      setDisplay(0)
      setShareOpen(false)
      return undefined
    }
    let raf = 0
    const start = performance.now()
    const duration = 700
    const tick = (now) => {
      const p = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - p, 3)
      setDisplay(Math.round(points * eased))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [open, points])

  if (!open) return null

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal reward-modal text-center" onClick={(e) => e.stopPropagation()}>
        <Confetti />
        <div className="reward-seal" aria-hidden="true">
          <Icon name="gift" size={32} />
        </div>
        <h3 className="reward-title">{title}</h3>
        {treasureName && <p className="reward-sub">{treasureName}</p>}
        <div className="reward-points">
          +{display}
          {display > 0 && <span className="reward-points-unit">{pointsUnit}</span>}
        </div>
        <div className="reward-points-hint">{pointsHint}</div>

        {achievements.length > 0 && (
          <div className="reward-achievements">
            <div className="reward-achievements-label">解锁新成就</div>
            {achievements.map((a) => (
              <div key={a.id} className="achievement" style={{ marginBottom: '8px' }}>
                <div className="achievement-icon">
                  <Icon name="award" size={20} />
                </div>
                <div>
                  <div className="achievement-name">{a.name}</div>
                  <div className="achievement-desc">{a.description}</div>
                </div>
              </div>
            ))}
          </div>
        )}

        {sponsor && (
          <Link to={`/merchants/${sponsor._id}`} className="reward-sponsor" onClick={onClose}>
            <span className="reward-sponsor-seal" aria-hidden="true">
              赞助
            </span>
            <span className="grow reward-sponsor-main">
              <span className="reward-sponsor-label">本册赞助</span>
              <strong className="reward-sponsor-name">{sponsor.name}</strong>
            </span>
            <span className="reward-sponsor-cta">去看看 ›</span>
          </Link>
        )}

        <button className="btn btn-primary" onClick={onClose}>
          太棒了
        </button>
        {nextTreasure && (
          <button
            type="button"
            className="btn btn-secondary"
            style={{ marginTop: '8px' }}
            onClick={() => {
              onClose()
              navigate('/map')
            }}
          >
            继续寻宝：{nextTreasure.name} →
          </button>
        )}
        {shareData && (
          <button
            type="button"
            className="btn btn-secondary"
            style={{ marginTop: '8px' }}
            onClick={() => setShareOpen(true)}
          >
            <Icon name="download" size={16} /> 分享战绩海报
          </button>
        )}

        <SharePoster open={shareOpen} onClose={() => setShareOpen(false)} data={shareData} />
      </div>
    </div>
  )
}

export default RewardModal
