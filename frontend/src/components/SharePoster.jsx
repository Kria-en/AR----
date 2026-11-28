import { useEffect, useRef, useState } from 'react'
import { QRCodeCanvas } from 'qrcode.react'
import Icon from './Icon'
import { POSTER_WIDTH, POSTER_HEIGHT, normalizePosterData } from '../utils/poster'

const FONT = '"PingFang SC", "Microsoft YaHei", "Helvetica Neue", sans-serif'

function roundRect(ctx, x, y, w, h, r, fill) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
  if (fill) {
    ctx.fillStyle = fill
    ctx.fill()
  }
}

function drawPoster(canvas, info, qrCanvas) {
  const ctx = canvas.getContext('2d')
  canvas.width = POSTER_WIDTH
  canvas.height = POSTER_HEIGHT

  const bg = ctx.createLinearGradient(0, 0, POSTER_WIDTH, POSTER_HEIGHT)
  bg.addColorStop(0, '#0d1626')
  bg.addColorStop(0.55, '#14243d')
  bg.addColorStop(1, '#0a1120')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, POSTER_WIDTH, POSTER_HEIGHT)

  // 装饰光斑
  const glow = ctx.createRadialGradient(880, 180, 10, 880, 180, 420)
  glow.addColorStop(0, 'rgba(124,92,255,0.45)')
  glow.addColorStop(1, 'rgba(124,92,255,0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, POSTER_WIDTH, 700)
  const glow2 = ctx.createRadialGradient(140, 1080, 10, 140, 1080, 380)
  glow2.addColorStop(0, 'rgba(34,211,238,0.32)')
  glow2.addColorStop(1, 'rgba(34,211,238,0)')
  ctx.fillStyle = glow2
  ctx.fillRect(0, 680, POSTER_WIDTH, 760)

  ctx.textAlign = 'left'
  ctx.fillStyle = 'rgba(255,255,255,0.55)'
  ctx.font = `600 28px ${FONT}`
  ctx.fillText('CAMPUS TREASURE HUNT', 80, 120)
  ctx.fillStyle = 'rgba(255,255,255,0.9)'
  ctx.font = `600 40px ${FONT}`
  ctx.fillText(info.schoolName, 80, 186)
  ctx.strokeStyle = 'rgba(255,255,255,0.16)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(80, 226)
  ctx.lineTo(POSTER_WIDTH - 80, 226)
  ctx.stroke()

  // 昵称自适应字号
  let nameSize = 84
  ctx.fillStyle = '#ffffff'
  ctx.font = `700 ${nameSize}px ${FONT}`
  while (ctx.measureText(info.nickname).width > POSTER_WIDTH - 160 && nameSize > 44) {
    nameSize -= 4
    ctx.font = `700 ${nameSize}px ${FONT}`
  }
  ctx.fillText(info.nickname, 80, 340)

  ctx.fillStyle = 'rgba(255,255,255,0.62)'
  ctx.font = `400 32px ${FONT}`
  ctx.fillText('这是我的校园寻宝成绩单', 80, 400)

  // 积分大数字
  const pointsGradient = ctx.createLinearGradient(80, 500, 620, 620)
  pointsGradient.addColorStop(0, '#ffd27a')
  pointsGradient.addColorStop(1, '#f5b544')
  ctx.fillStyle = pointsGradient
  ctx.font = `800 150px ${FONT}`
  ctx.fillText(String(info.points), 76, 610)
  ctx.fillStyle = 'rgba(255,255,255,0.66)'
  ctx.font = `500 34px ${FONT}`
  ctx.fillText('累计积分', 82, 664)

  // 进度
  const barX = 80
  const barY = 740
  const barW = POSTER_WIDTH - 160
  ctx.fillStyle = 'rgba(255,255,255,0.12)'
  roundRect(ctx, barX, barY, barW, 26, 13, 'rgba(255,255,255,0.12)')
  const fillW = Math.round((barW * info.percent) / 100)
  if (fillW > 0) {
    const barGradient = ctx.createLinearGradient(barX, barY, barX + fillW, barY)
    barGradient.addColorStop(0, '#2dd4bf')
    barGradient.addColorStop(1, '#34d399')
    roundRect(ctx, barX, barY, fillW, 26, 13, null)
    ctx.fillStyle = barGradient
    ctx.fill()
  }
  ctx.fillStyle = '#ffffff'
  ctx.font = `600 36px ${FONT}`
  ctx.fillText(`已解锁 ${info.unlockedCount} / ${info.totalCount} 个宝藏`, barX, barY - 26)
  ctx.fillStyle = 'rgba(255,255,255,0.7)'
  ctx.font = `500 32px ${FONT}`
  ctx.textAlign = 'right'
  ctx.fillText(`${info.percent}%`, barX + barW, barY - 26)
  ctx.textAlign = 'left'

  // 成就标签
  if (info.achievement) {
    ctx.font = `600 30px ${FONT}`
    const text = `代表成就 · ${info.achievement}`
    const width = ctx.measureText(text).width + 56
    roundRect(ctx, 80, 820, width, 66, 33, 'rgba(124,92,255,0.22)')
    ctx.strokeStyle = 'rgba(124,92,255,0.55)'
    ctx.lineWidth = 2
    roundRect(ctx, 80, 820, width, 66, 33, null)
    ctx.stroke()
    ctx.fillStyle = '#c7b8ff'
    ctx.fillText(text, 108, 864)
  }

  // 二维码卡片
  const qrBox = 240
  const qrX = POSTER_WIDTH - 80 - qrBox
  const qrY = POSTER_HEIGHT - 128 - qrBox
  roundRect(ctx, qrX, qrY, qrBox, qrBox, 24, '#ffffff')
  if (qrCanvas) {
    ctx.drawImage(qrCanvas, qrX + 20, qrY + 20, qrBox - 40, qrBox - 40)
  }

  ctx.fillStyle = 'rgba(255,255,255,0.85)'
  ctx.font = `600 34px ${FONT}`
  ctx.fillText('扫码加入', 80, qrY + 70)
  ctx.fillText('我的校园寻宝', 80, qrY + 120)
  ctx.fillStyle = 'rgba(255,255,255,0.45)'
  ctx.font = `400 24px ${FONT}`
  const urlText = info.url.length > 34 ? `${info.url.slice(0, 33)}…` : info.url
  ctx.fillText(urlText, 80, qrY + 176)

  // 页脚
  ctx.strokeStyle = 'rgba(255,255,255,0.12)'
  ctx.beginPath()
  ctx.moveTo(80, POSTER_HEIGHT - 92)
  ctx.lineTo(POSTER_WIDTH - 80, POSTER_HEIGHT - 92)
  ctx.stroke()
  ctx.fillStyle = 'rgba(255,255,255,0.38)'
  ctx.font = `400 24px ${FONT}`
  ctx.fillText('校园 AR 寻宝 · 用脚步丈量校园', 80, POSTER_HEIGHT - 44)
}

function SharePoster({ open, onClose, data }) {
  const qrRef = useRef(null)
  const [poster, setPoster] = useState('')
  const info = normalizePosterData(data || {})

  useEffect(() => {
    if (!open) {
      setPoster('')
      return undefined
    }
    let raf = 0
    // 等待隐藏的二维码 canvas 完成绘制
    raf = requestAnimationFrame(() => {
      const canvas = document.createElement('canvas')
      drawPoster(canvas, info, qrRef.current)
      setPoster(canvas.toDataURL('image/png'))
    })
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, info.nickname, info.points, info.unlockedCount, info.schoolName, info.achievement, info.url])

  if (!open) return null

  const download = () => {
    if (!poster) return
    const link = document.createElement('a')
    link.href = poster
    link.download = `校园寻宝海报-${info.nickname}.png`
    link.click()
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal poster-modal"
        onClick={(event) => event.stopPropagation()}
        style={{ maxWidth: '420px' }}
      >
        <h3 style={{ fontSize: '17px', marginBottom: '12px' }}>我的寻宝海报</h3>
        {poster ? (
          <img className="poster-preview" src={poster} alt="寻宝海报" />
        ) : (
          <div className="poster-preview poster-loading muted">生成中…</div>
        )}
        <div className="grid-2" style={{ marginTop: '14px' }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            关闭
          </button>
          <button type="button" className="btn btn-primary" disabled={!poster} onClick={download}>
            <Icon name="download" size={16} /> 保存海报
          </button>
        </div>
        <p className="muted text-center" style={{ fontSize: '12px', marginTop: '10px' }}>
          移动端可长按图片保存到相册
        </p>
        <div style={{ position: 'absolute', left: '-9999px', top: 0 }} aria-hidden="true">
          <QRCodeCanvas ref={qrRef} value={info.url || 'https://example.com'} size={220} />
        </div>
      </div>
    </div>
  )
}

export default SharePoster
