import { useEffect, useState } from 'react'
import Icon from './Icon'

// 新用户三步引导：地图定位 → AR 识别 → 开箱攒积分
const STEPS = [
  {
    icon: 'map',
    title: '在地图找到宝藏点',
    desc: '打开校园地图，查看身边标记的宝藏地标，挑一个最近的出发。'
  },
  {
    icon: 'scan',
    title: '靠近地标，用 AR 识别解锁',
    desc: '走到宝藏点附近，用 AR 扫描地标，识别成功即可解锁宝箱。'
  },
  {
    icon: 'gift',
    title: '开宝箱、答题、攒积分上榜',
    desc: '解锁后开宝箱拿积分，完成任务还有额外奖励，冲上校园排行榜。'
  }
]

function OnboardingGuide({ open, onClose }) {
  const [step, setStep] = useState(0)

  // 每次重新打开都从第一步开始
  useEffect(() => {
    if (open) setStep(0)
  }, [open])

  if (!open) return null

  const current = STEPS[step]
  const isLast = step === STEPS.length - 1

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal text-center" onClick={(event) => event.stopPropagation()}>
        <div
          style={{
            width: '66px',
            height: '66px',
            borderRadius: '50%',
            margin: '0 auto 14px',
            display: 'grid',
            placeItems: 'center',
            color: '#04231f',
            background: 'linear-gradient(135deg, #2dd4bf, #34d399)',
            boxShadow: '0 14px 34px rgba(45,212,191,.35)'
          }}
        >
          <Icon name={current.icon} size={30} />
        </div>
        <p className="muted" style={{ fontSize: '12px', marginBottom: '6px' }}>
          第 {step + 1} / {STEPS.length} 步
        </p>
        <h3 style={{ fontSize: '19px', marginBottom: '8px' }}>{current.title}</h3>
        <p className="muted" style={{ fontSize: '13px', lineHeight: 1.65, marginBottom: '18px' }}>
          {current.desc}
        </p>

        <div className="row" style={{ justifyContent: 'center', gap: '6px', marginBottom: '16px' }}>
          {STEPS.map((item, index) => (
            <span
              key={item.title}
              style={{
                width: index === step ? '18px' : '6px',
                height: '6px',
                borderRadius: '99px',
                background: index === step ? 'var(--primary)' : 'var(--border)',
                transition: 'width .2s ease'
              }}
            />
          ))}
        </div>

        <button type="button" className="btn btn-primary" onClick={() => (isLast ? onClose() : setStep(step + 1))}>
          {isLast ? '开始寻宝' : '下一步'}
        </button>
        <button type="button" className="btn btn-ghost" style={{ marginTop: '8px' }} onClick={onClose}>
          跳过
        </button>
      </div>
    </div>
  )
}

export default OnboardingGuide
