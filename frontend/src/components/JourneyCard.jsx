import { useEffect, useRef, useState } from 'react'
import Icon from './Icon'
import {
  JOURNEY_CARD_WIDTH,
  JOURNEY_CARD_HEIGHT,
  normalizeJourneyCard
} from '../utils/journeyCard'

const SERIF = '"Songti SC","STSong","SimSun","Noto Serif SC",serif'
const SANS = '"PingFang SC","Microsoft YaHei","Helvetica Neue",sans-serif'

function wrapLines(ctx, text, maxWidth) {
  const chars = Array.from(String(text || ''))
  const lines = []
  let line = ''
  for (const char of chars) {
    const next = line + char
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line)
      line = char
    } else {
      line = next
    }
  }
  if (line) lines.push(line)
  return lines
}

function drawStamp(ctx, x, y, radius, stamp) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(-0.13)

  ctx.beginPath()
  ctx.arc(0, 0, radius, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(163, 58, 44, 0.08)'
  ctx.fill()
  ctx.lineWidth = 4
  ctx.strokeStyle = '#a33a2c'
  ctx.stroke()

  ctx.beginPath()
  ctx.arc(0, 0, radius - 10, 0, Math.PI * 2)
  ctx.lineWidth = 1.5
  ctx.strokeStyle = 'rgba(163, 58, 44, 0.55)'
  ctx.stroke()

  ctx.fillStyle = '#a33a2c'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `700 52px ${SERIF}`
  ctx.fillText(stamp.glyph, 0, -12)

  ctx.font = `600 16px ${SANS}`
  ctx.fillText(stamp.label, 0, 40)
  ctx.restore()
}

function drawCard(canvas, card) {
  const ctx = canvas.getContext('2d')
  canvas.width = JOURNEY_CARD_WIDTH
  canvas.height = JOURNEY_CARD_HEIGHT

  ctx.fillStyle = '#f1e6cd'
  ctx.fillRect(0, 0, JOURNEY_CARD_WIDTH, JOURNEY_CARD_HEIGHT)

  const glow = ctx.createRadialGradient(450, 180, 40, 450, 180, 760)
  glow.addColorStop(0, 'rgba(255, 255, 255, 0.55)')
  glow.addColorStop(1, 'rgba(255, 255, 255, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, JOURNEY_CARD_WIDTH, 720)

  // 横线纸纹
  ctx.strokeStyle = 'rgba(43, 36, 28, 0.055)'
  ctx.lineWidth = 1
  for (let y = 72; y < JOURNEY_CARD_HEIGHT - 40; y += 40) {
    ctx.beginPath()
    ctx.moveTo(40, y)
    ctx.lineTo(JOURNEY_CARD_WIDTH - 40, y)
    ctx.stroke()
  }

  // 双线边框与角标
  ctx.strokeStyle = '#c4ae86'
  ctx.lineWidth = 3
  ctx.strokeRect(28, 28, JOURNEY_CARD_WIDTH - 56, JOURNEY_CARD_HEIGHT - 56)
  ctx.strokeStyle = 'rgba(163, 58, 44, 0.45)'
  ctx.lineWidth = 1.5
  ctx.strokeRect(42, 42, JOURNEY_CARD_WIDTH - 84, JOURNEY_CARD_HEIGHT - 84)
  ctx.strokeStyle = 'rgba(163, 58, 44, 0.35)'
  ctx.lineWidth = 2
  const corners = [
    [42, 42, 1, 1],
    [JOURNEY_CARD_WIDTH - 42, 42, -1, 1],
    [42, JOURNEY_CARD_HEIGHT - 42, 1, -1],
    [JOURNEY_CARD_WIDTH - 42, JOURNEY_CARD_HEIGHT - 42, -1, -1]
  ]
  corners.forEach(([x, y, sx, sy]) => {
    ctx.beginPath()
    ctx.moveTo(x + sx * 42, y)
    ctx.lineTo(x, y)
    ctx.lineTo(x, y + sy * 42)
    ctx.stroke()
  })

  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'

  ctx.fillStyle = '#6d5f4c'
  ctx.font = `600 15px ${SANS}`
  if (card.kicker) ctx.fillText(card.kicker, 450, 96)

  ctx.fillStyle = '#2b241c'
  ctx.font = `700 62px ${SERIF}`
  ctx.fillText(card.routeName, 450, 190)

  ctx.fillStyle = '#a33a2c'
  ctx.font = `600 24px ${SANS}`
  ctx.fillText('校园探索纪念卡', 450, 236)

  ctx.fillStyle = '#6d5f4c'
  ctx.font = `500 20px ${SANS}`
  ctx.fillText(card.subtitle, 450, 278)

  ctx.fillStyle = '#6d5f4c'
  ctx.font = `500 22px ${SANS}`
  ctx.fillText('授予', 450, 350)

  ctx.fillStyle = '#2b241c'
  ctx.font = `700 46px ${SERIF}`
  ctx.fillText(card.nickname, 450, 410)

  ctx.strokeStyle = 'rgba(43, 36, 28, 0.22)'
  ctx.lineWidth = 1.5
  ctx.setLineDash([7, 7])
  ctx.beginPath()
  ctx.moveTo(150, 450)
  ctx.lineTo(JOURNEY_CARD_WIDTH - 150, 450)
  ctx.stroke()
  ctx.setLineDash([])

  const stampY = 570
  ;[190, 450, 710].forEach((x, index) => {
    drawStamp(ctx, x, stampY, 78, card.stamps[index])
  })

  ctx.textAlign = 'left'
  ctx.fillStyle = '#2b241c'
  ctx.font = `700 27px ${SERIF}`
  ctx.fillText('三条校园提示', 92, 740)

  ctx.fillStyle = '#6d5f4c'
  ctx.font = `500 18px ${SANS}`
  ctx.fillText('带走这张卡，也带走三条下次还能用上的校园经验。', 92, 776)

  let tipY = 840
  card.tips.forEach((tip, index) => {
    ctx.fillStyle = '#a33a2c'
    ctx.font = `700 22px ${SERIF}`
    ctx.fillText(String(index + 1).padStart(2, '0'), 92, tipY)

    ctx.fillStyle = '#2b241c'
    ctx.font = `500 22px ${SANS}`
    const lines = wrapLines(ctx, tip, 650)
    lines.forEach((line, lineIndex) => {
      ctx.fillText(line, 142, tipY + lineIndex * 34)
    })
    tipY += Math.max(1, lines.length) * 34 + 26
  })

  ctx.strokeStyle = 'rgba(43, 36, 28, 0.2)'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(92, 1108)
  ctx.lineTo(JOURNEY_CARD_WIDTH - 92, 1108)
  ctx.stroke()

  ctx.fillStyle = '#6d5f4c'
  ctx.font = `500 19px ${SANS}`
  ctx.fillText(card.dateText, 92, 1152)
  ctx.textAlign = 'right'
  ctx.fillText(card.schoolName, JOURNEY_CARD_WIDTH - 92, 1152)

  ctx.textAlign = 'center'
  ctx.fillStyle = 'rgba(109, 95, 76, 0.8)'
  ctx.font = `500 17px ${SANS}`
  ctx.fillText(card.footerText, 450, 1204)

  // 右下角小印章
  ctx.save()
  ctx.translate(748, 1044)
  ctx.rotate(-0.16)
  ctx.strokeStyle = 'rgba(163, 58, 44, 0.55)'
  ctx.lineWidth = 3
  ctx.strokeRect(-44, -44, 88, 88)
  ctx.fillStyle = 'rgba(163, 58, 44, 0.75)'
  ctx.font = `700 22px ${SERIF}`
  ctx.textAlign = 'center'
  ctx.fillText(card.sealTop, 0, -8)
  ctx.fillText(card.sealBottom, 0, 24)
  ctx.restore()
}

function JourneyCard({ open, onClose, data }) {
  const canvasRef = useRef(null)
  const [poster, setPoster] = useState('')
  const [error, setError] = useState('')
  const [retryKey, setRetryKey] = useState(0)
  const card = normalizeJourneyCard(data || {})
  const cardKey = JSON.stringify(card)

  useEffect(() => {
    if (!open) {
      setPoster('')
      setError('')
      return undefined
    }
    let raf = 0
    raf = requestAnimationFrame(() => {
      try {
        const canvas = canvasRef.current || document.createElement('canvas')
        drawCard(canvas, card)
        setPoster(canvas.toDataURL('image/png'))
        setError('')
      } catch (err) {
        setError('纪念卡生成失败，可以重试一次')
      }
    })
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, cardKey, retryKey])

  if (!open) return null

  const download = () => {
    if (!poster) return
    const link = document.createElement('a')
    link.href = poster
    link.download = `${card.filePrefix}-${card.nickname}.png`
    document.body.appendChild(link)
    link.click()
    link.remove()
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal journey-card-modal"
        onClick={(event) => event.stopPropagation()}
        style={{ maxWidth: '430px' }}
      >
        <div className="journey-card-modal-head">
          <div>
            <h3>{card.routeName} · 探索纪念卡</h3>
            <p>路线名、三枚印章与三条校园提示都在卡上。</p>
          </div>
          <button type="button" className="modal-close" onClick={onClose} aria-label="关闭">
            <Icon name="close" size={18} />
          </button>
        </div>

        {poster ? (
          <img className="journey-card-preview" src={poster} alt={`${card.routeName}探索纪念卡`} />
        ) : (
          <div className="journey-card-preview journey-card-loading">
            {error || '纪念卡生成中…'}
            {error && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ marginTop: '10px' }}
                onClick={() => setRetryKey((value) => value + 1)}
              >
                重新生成
              </button>
            )}
          </div>
        )}

        <div className="grid-2" style={{ marginTop: '14px' }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            关闭
          </button>
          <button type="button" className="btn btn-primary" disabled={!poster} onClick={download}>
            <Icon name="download" size={16} /> 保存纪念卡
          </button>
        </div>
        <p className="muted text-center" style={{ fontSize: '12px', marginTop: '10px' }}>
          手机端可长按图片保存到相册；桌面端点击「保存纪念卡」下载 PNG。
        </p>

        <canvas ref={canvasRef} style={{ display: 'none' }} />
      </div>
    </div>
  )
}

export default JourneyCard
