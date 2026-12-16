import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../services/api'
import Icon from '../components/Icon'
import { useToast } from '../components/Toast'
import { useQrScanner } from '../hooks/useQrScanner'

function formatCode(code) {
  const value = String(code || '').toUpperCase()
  return value.length === 8 ? `${value.slice(0, 4)}-${value.slice(4)}` : value
}

function formatDateTime(value) {
  return value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : ''
}

// 核销台：管理员扫码或输码即核销，并把本校待核销清单放在一屏内，省去进后台翻页
function Verify() {
  const { show } = useToast()
  const [code, setCode] = useState('')
  const [verifying, setVerifying] = useState('')
  const [result, setResult] = useState(null)
  const [pending, setPending] = useState([])
  const [loading, setLoading] = useState(true)
  const [scanOpen, setScanOpen] = useState(false)
  const [scanError, setScanError] = useState('')
  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const streamRef = useRef(null)
  const scanningRef = useRef(false)

  const { startQrLoop, stopQrLoop } = useQrScanner({
    videoRef,
    canvasRef,
    isScanning: () => scanningRef.current,
    onDetected: (text) => {
      scanningRef.current = false
      setScanOpen(false)
      const value = String(text || '').trim()
      setCode(value)
      show('已识别兑换码，正在核销…', 'success')
      verify(value)
    }
  })

  const loadPending = useCallback(async () => {
    try {
      const rows = await api.shop.adminRedemptions({ status: 'pending' })
      setPending(Array.isArray(rows) ? rows : [])
    } catch (err) {
      show(err.message || '加载待核销列表失败', 'error')
    } finally {
      setLoading(false)
    }
  }, [show])

  useEffect(() => {
    loadPending()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const verify = async (raw) => {
    const value = String(raw == null ? code : raw).trim()
    if (!value || verifying) return
    setVerifying(value)
    setResult(null)
    try {
      const data = await api.shop.verifyRedemption(value)
      setResult(data.redemption)
      setCode('')
      show('核销成功', 'success')
      await loadPending()
    } catch (err) {
      show(err.message || '核销失败', 'error')
    } finally {
      setVerifying('')
    }
  }

  // 扫码核销：打开摄像头并循环识别，离开页面或关闭弹窗时释放资源
  useEffect(() => {
    if (!scanOpen) return undefined
    let cancelled = false
    scanningRef.current = true
    setScanError('')

    const start = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' }
        })
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        streamRef.current = stream
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          await videoRef.current.play()
        }
        startQrLoop()
      } catch (err) {
        setScanError('无法打开摄像头，请手动输入兑换码')
        scanningRef.current = false
      }
    }
    start()

    return () => {
      cancelled = true
      scanningRef.current = false
      stopQrLoop()
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop())
        streamRef.current = null
      }
    }
  }, [scanOpen, startQrLoop, stopQrLoop])

  return (
    <div className="page">
      <div className="page-head">
        <h1 className="page-title">核销台</h1>
        <p className="page-sub">扫码或输入兑换码即可核销，无需进入后台翻页</p>
      </div>

      <div className="card">
        <h3 className="card-title">
          <Icon name="scan" size={17} /> 快速核销
        </h3>
        <div className="row gap-8">
          <input
            type="text"
            className="grow"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') verify()
            }}
            placeholder="输入学生兑换码，如 ABCD-1234"
            maxLength={12}
          />
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setScanOpen(true)}>
            <Icon name="scan" size={15} /> 扫码
          </button>
          <button
            type="button"
            className="btn btn-success btn-sm"
            disabled={Boolean(verifying) || !code.trim()}
            onClick={() => verify()}
          >
            {verifying ? '核销中…' : '核销'}
          </button>
        </div>
        <p className="muted" style={{ fontSize: '12px', marginTop: '8px' }}>
          仅本校、待核销且未过期的兑换码可以核销；核销后兑换码立即失效。
        </p>
        {result && (
          <div className="verify-result">
            <div style={{ fontWeight: 700 }}>核销成功</div>
            <div className="admin-meta">
              {result.itemName} · {result.merchantName || '学校自营'} ·{' '}
              {result.userId ? result.userId.nickname || result.userId.username : ''}
              {result.usedAt ? ` · ${formatDateTime(result.usedAt)}` : ''}
            </div>
          </div>
        )}
      </div>

      <div className="row between" style={{ margin: '18px 0 10px' }}>
        <h3 style={{ fontSize: '16px' }}>待核销清单</h3>
        <button type="button" className="btn btn-ghost btn-sm" onClick={loadPending}>
          <Icon name="refresh" size={14} /> 刷新
        </button>
      </div>

      {loading ? (
        <div className="card muted">加载中…</div>
      ) : pending.length === 0 ? (
        <div className="card">
          <p className="muted" style={{ fontSize: '13px' }}>
            当前没有待核销的兑换记录。
          </p>
        </div>
      ) : (
        pending.map((row) => (
          <div key={row._id} className="admin-item">
            <div className="admin-item-head">
              <div className="grow">
                <div style={{ fontWeight: 700 }}>
                  {row.itemName || '已删除商品'}
                  <span className="badge badge-warn" style={{ marginLeft: 8 }}>
                    待核销
                  </span>
                </div>
                <div className="admin-meta">
                  {row.userId ? row.userId.nickname || row.userId.username : '未知用户'} ·{' '}
                  {row.cost} 积分 · {formatDateTime(row.createdAt)}
                  {row.merchantName ? ` · ${row.merchantName}` : ''}
                </div>
                <div className="admin-meta">
                  兑换码 <strong className="redeem-code-inline">{formatCode(row.code)}</strong>
                  {row.expiresAt ? ` · 有效期至 ${formatDateTime(row.expiresAt)}` : ' · 长期有效'}
                </div>
              </div>
              {row.code && (
                <div className="admin-item-actions">
                  <button
                    type="button"
                    className="btn btn-success btn-sm"
                    disabled={Boolean(verifying)}
                    onClick={() => verify(row.code)}
                  >
                    核销
                  </button>
                </div>
              )}
            </div>
          </div>
        ))
      )}

      <div className="row" style={{ marginTop: '16px' }}>
        <Link to="/admin" className="btn btn-ghost btn-sm">
          前往后台管理 · 积分商城 <Icon name="chevron" size={14} />
        </Link>
      </div>

      {scanOpen && (
        <div className="modal-backdrop" onClick={() => setScanOpen(false)}>
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <div className="modal-head">
              <h3 style={{ fontSize: '17px' }}>扫码核销</h3>
              <button className="modal-close" onClick={() => setScanOpen(false)} aria-label="关闭">
                <Icon name="close" size={18} />
              </button>
            </div>
            <div className="scan-box">
              <video ref={videoRef} muted playsInline />
              <canvas ref={canvasRef} style={{ display: 'none' }} />
            </div>
            {scanError ? (
              <p className="muted" style={{ fontSize: '12.5px' }}>
                {scanError}
              </p>
            ) : (
              <p className="muted" style={{ fontSize: '12.5px' }}>
                将学生出示的二维码放入取景框，识别后自动核销。
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default Verify
