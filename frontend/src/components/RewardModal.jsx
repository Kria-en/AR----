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
      <div className="modal text-center" onClick={(e) => e.stopPropagation()} style={{ overflow: 'hidden' }}>
        <Confetti />
        <div
          style={{
            width: '72px',
            height: '72px',
            borderRadius: '50%',
            margin: '0 auto 16px',
            display: 'grid',
            placeItems: 'center',
            color: '#04231f',
            background: 'linear-gradient(135deg, #2dd4bf, #34d399)',
            boxShadow: '0 16px 40px rgba(45,212,191,.4)'
          }}
        >
          <Icon name="gift" size={34} />
        </div>
        <h3 style={{ fontSize: '20px', marginBottom: '6px' }}>{title}</h3>
        {treasureName && <p className="muted" style={{ fontSize: '13px', marginBottom: '14px' }}>{treasureName}</p>}
        <div style={{ fontSize: '38px', fontWeight: 800, color: 'var(--warning)', lineHeight: 1.1 }}>
          +{display}
        </div>
        <div className="muted" style={{ fontSize: '13px', marginBottom: '18px' }}>
          积分已到账
        </div>

        {achievements.length > 0 && (
          <div style={{ textAlign: 'left', marginBottom: '16px' }}>
            <div className="muted" style={{ fontSize: '12px', marginBottom: '8px' }}>
              解锁新成就
            </div>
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
            <span className="reward-sponsor-logo">
              {sponsor.logo ? <img src={sponsor.logo} alt="" /> : sponsor.name.slice(0, 1)}
            </span>
            <span className="grow" style={{ textAlign: 'left' }}>
              <span className="reward-sponsor-label">本点位由</span>
              <strong style={{ display: 'block', fontSize: '13.5px' }}>{sponsor.name}</strong>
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
