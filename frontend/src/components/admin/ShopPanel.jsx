import { useEffect, useRef, useState } from 'react'
import { api } from '../../services/api'
import { compressImage } from '../../utils/image'
import Icon from '../Icon'
import { useToast } from '../Toast'
import { useQrScanner } from '../../hooks/useQrScanner'

const emptyForm = {
  id: '',
  name: '',
  description: '',
  image: '',
  cost: 100,
  stock: 10,
  limitPerUser: 1,
  category: 'merch',
  featured: false,
  sortOrder: 0,
  merchantId: '',
  activityId: '',
  validDays: 30,
  terms: '',
  isActive: true
}

const CATEGORIES = [
  { key: 'merch', label: '文创周边' },
  { key: 'coupon', label: '优惠券' },
  { key: 'food', label: '美食饮品' },
  { key: 'service', label: '校园服务' },
  { key: 'virtual', label: '虚拟权益' }
]

const STATUS_TEXT = { pending: '待核销', fulfilled: '已核销', rejected: '已驳回' }
const CATEGORY_TEXT = Object.fromEntries(CATEGORIES.map((c) => [c.key, c.label]))

function formatCode(code) {
  const value = String(code || '').toUpperCase()
  return value.length === 8 ? `${value.slice(0, 4)}-${value.slice(4)}` : value
}

function formatDate(value) {
  return value ? new Date(value).toLocaleString() : ''
}

// 后台：商城商品维护、兑换码核销台与运营统计
function ShopPanel() {
  const { show } = useToast()
  const [items, setItems] = useState([])
  const [redemptions, setRedemptions] = useState([])
  const [merchants, setMerchants] = useState([])
  const [activityOptions, setActivityOptions] = useState([])
  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState(emptyForm)
  const [showForm, setShowForm] = useState(false)
  const [saving, setSaving] = useState(false)
  const [statusFilter, setStatusFilter] = useState('')
  const [keyword, setKeyword] = useState('')
  const [verifyCode, setVerifyCode] = useState('')
  const [verifying, setVerifying] = useState(false)
  const [verifyResult, setVerifyResult] = useState(null)
  const [scanOpen, setScanOpen] = useState(false)
  const [scanError, setScanError] = useState('')
  const [imageUploading, setImageUploading] = useState(false)
  const imageInputRef = useRef(null)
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
      setVerifyCode(String(text || '').trim())
      show('已识别兑换码，点击核销确认', 'success')
    }
  })

  const load = async (params = {}) => {
    try {
      const [itemList, records, merchantList, statsData] = await Promise.all([
        api.shop.adminItems(),
        api.shop.adminRedemptions({
          status: statusFilter,
          keyword,
          ...params
        }),
        api.merchants.adminList(),
        api.shop.adminStats(7)
      ])
      setItems(Array.isArray(itemList) ? itemList : [])
      setRedemptions(Array.isArray(records) ? records : [])
      setMerchants(Array.isArray(merchantList) ? merchantList : [])
      setStats(statsData || null)
      // 限时奖励需要选择所属活动，失败时不影响商品管理主流程
      try {
        const activityList = await api.activities.list()
        setActivityOptions(Array.isArray(activityList) ? activityList : [])
      } catch (err) {
        setActivityOptions([])
      }
    } catch (err) {
      show(err.message || '加载商城失败', 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const merchantMap = Object.fromEntries(merchants.map((m) => [String(m._id), m]))

  const startCreate = () => {
    setForm(emptyForm)
    setShowForm(true)
  }

  const startEdit = (item) => {
    setForm({
      id: item._id,
      name: item.name || '',
      description: item.description || '',
      image: item.image || '',
      cost: item.cost || 1,
      stock: item.stock || 0,
      limitPerUser: item.limitPerUser || 0,
      category: item.category || 'merch',
      featured: Boolean(item.featured),
      sortOrder: item.sortOrder || 0,
      merchantId: item.merchantId ? String(item.merchantId) : '',
      activityId: item.activityId ? String(item.activityId) : '',
      validDays: item.validDays === undefined ? 30 : item.validDays,
      terms: item.terms || '',
      isActive: item.isActive !== false
    })
    setShowForm(true)
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    const payload = {
      name: form.name,
      description: form.description,
      image: form.image,
      cost: Number(form.cost),
      stock: Number(form.stock),
      limitPerUser: Number(form.limitPerUser),
      category: form.category,
      featured: form.featured,
      sortOrder: Number(form.sortOrder),
      merchantId: form.merchantId || null,
      activityId: form.activityId || null,
      validDays: Number(form.validDays),
      terms: form.terms,
      isActive: form.isActive
    }
    setSaving(true)
    try {
      if (form.id) {
        await api.shop.updateItem(form.id, payload)
        show('商品已更新', 'success')
      } else {
        await api.shop.createItem(payload)
        show('商品已上架', 'success')
      }
      setShowForm(false)
      setForm(emptyForm)
      await load()
    } catch (err) {
      show(err.message || '保存失败', 'error')
    } finally {
      setSaving(false)
    }
  }

  // 商品图：本地压缩成 DataURL，保存后由后端落盘为可访问 URL
  const handleImageFile = async (event) => {
    const file = (event.target.files && event.target.files[0]) || null
    if (!file) return
    setImageUploading(true)
    try {
      const compressed = await compressImage(file, 1024, 0.82)
      setForm((prev) => ({ ...prev, image: compressed }))
      show('图片已就绪，保存后生效', 'success')
    } catch (err) {
      show('图片处理失败，请换一张试试', 'error')
    } finally {
      setImageUploading(false)
      event.target.value = ''
    }
  }

  const handleDelete = async (id) => {
    if (!window.confirm('确定删除该商品吗？已有兑换记录会保留。')) return
    try {
      await api.shop.deleteItem(id)
      show('已删除', 'success')
      await load()
    } catch (err) {
      show(err.message || '删除失败', 'error')
    }
  }

  const handleReject = async (id) => {
    try {
      await api.shop.reject(id)
      show('已驳回并返还积分', 'success')
      await load()
    } catch (err) {
      show(err.message || '操作失败', 'error')
    }
  }

  const handleVerify = async (code) => {
    const value = String(code || '').trim()
    if (!value) return
    setVerifying(true)
    setVerifyResult(null)
    try {
      const result = await api.shop.verifyRedemption(value)
      setVerifyResult(result.redemption)
      setVerifyCode('')
      show('核销成功', 'success')
      await load()
    } catch (err) {
      show(err.message || '核销失败', 'error')
    } finally {
      setVerifying(false)
    }
  }

  const handleExport = async () => {
    try {
      await api.shop.exportRedemptions(30)
      show('已导出近 30 天核销明细', 'success')
    } catch (err) {
      show(err.message || '导出失败', 'error')
    }
  }

  // 扫码核销：打开摄像头并循环识别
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

  const totals = stats && stats.totals ? stats.totals : null

  return (
    <>
      <div className="admin-head">
        <h3 style={{ fontSize: '16px' }}>积分商城</h3>
        <div className="admin-item-actions">
          <button className="btn btn-secondary btn-sm" onClick={handleExport}>
            <Icon name="download" size={15} /> 导出核销明细
          </button>
          <button className="btn btn-primary btn-sm" onClick={startCreate}>
            <Icon name="plus" size={16} /> 上架商品
          </button>
        </div>
      </div>

      {totals && (
        <div className="shop-stats">
          <div className="shop-stat">
            <span>近 7 天兑换</span>
            <strong>{totals.redemptions}</strong>
          </div>
          <div className="shop-stat">
            <span>待核销</span>
            <strong>{totals.pending}</strong>
          </div>
          <div className="shop-stat">
            <span>已核销</span>
            <strong>{totals.fulfilled}</strong>
          </div>
          <div className="shop-stat">
            <span>消耗积分</span>
            <strong>{totals.pointsSpent}</strong>
          </div>
        </div>
      )}

      <div className="card">
        <h3 className="card-title">核销台</h3>
        <p className="muted" style={{ fontSize: '12.5px', marginBottom: '10px' }}>
          输入或扫描学生出示的兑换码，仅本校待核销且未过期的码可核销。
        </p>
        <div className="row gap-8">
          <input
            type="text"
            className="grow"
            value={verifyCode}
            onChange={(e) => setVerifyCode(e.target.value)}
            placeholder="例如 ABCD-1234"
            maxLength={12}
          />
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setScanOpen(true)}
          >
            <Icon name="scan" size={15} /> 扫码
          </button>
          <button
            type="button"
            className="btn btn-success btn-sm"
            disabled={verifying || !verifyCode.trim()}
            onClick={() => handleVerify(verifyCode)}
          >
            {verifying ? '核销中…' : '核销'}
          </button>
        </div>
        {verifyResult && (
          <div className="verify-result">
            <div style={{ fontWeight: 700 }}>核销成功</div>
            <div className="admin-meta">
              {verifyResult.itemName} · {verifyResult.merchantName || '学校自营'} ·{' '}
              {verifyResult.userId ? verifyResult.userId.nickname || verifyResult.userId.username : ''}
              {verifyResult.usedAt ? ` · ${formatDate(verifyResult.usedAt)}` : ''}
            </div>
          </div>
        )}
      </div>

      {showForm && (
        <div className="modal-backdrop" onClick={() => setShowForm(false)}>
          <div className="modal" onClick={(event) => event.stopPropagation()}>
          <h3 className="card-title">{form.id ? '编辑商品' : '上架商品'}</h3>
          <form onSubmit={handleSubmit}>
            <div className="input-group">
              <label>商品名称 *</label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
                maxLength={60}
                placeholder="如 校园限定徽章"
              />
            </div>
            <div className="input-group">
              <label>商品说明</label>
              <input
                type="text"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                maxLength={200}
              />
            </div>
            <div className="input-group">
              <label>商品图片（可选）</label>
              {form.image ? (
                <div className="shop-image-preview">
                  <img src={form.image} alt={form.name || '商品图片'} />
                  <div className="row gap-8">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => imageInputRef.current?.click()}
                      disabled={imageUploading}
                    >
                      <Icon name="upload" size={15} /> 换一张
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => setForm({ ...form, image: '' })}
                    >
                      移除
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => imageInputRef.current?.click()}
                  disabled={imageUploading}
                >
                  <Icon name="upload" size={15} /> {imageUploading ? '处理中…' : '上传图片'}
                </button>
              )}
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                hidden
                onChange={handleImageFile}
              />
              <span className="upload-hint">
                直接从相册或电脑选图，建议正方形，上传后自动压缩。
              </span>
            </div>
            <div className="field-row">
              <div className="input-group">
                <label>所属商户</label>
                <select
                  value={form.merchantId}
                  onChange={(e) => setForm({ ...form, merchantId: e.target.value })}
                >
                  <option value="">学校自营</option>
                  {merchants.map((merchant) => (
                    <option key={merchant._id} value={merchant._id}>
                      {merchant.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="input-group">
                <label>限时活动（限时奖励）</label>
                <select
                  value={form.activityId}
                  onChange={(e) => setForm({ ...form, activityId: e.target.value })}
                >
                  <option value="">不关联活动（消耗全局积分）</option>
                  {activityOptions.map((activity) => (
                    <option key={activity._id} value={activity._id}>
                      {activity.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="input-group">
                <label>商品分类</label>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat.key} value={cat.key}>
                      {cat.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="field-row">
              <div className="input-group">
                <label>排序（越小越靠前）</label>
                <input
                  type="number"
                  min="0"
                  max="9999"
                  value={form.sortOrder}
                  onChange={(e) => setForm({ ...form, sortOrder: e.target.value })}
                />
              </div>
              <div className="input-group">
                <label>兑换后有效天数（0 长期）</label>
                <input
                  type="number"
                  min="0"
                  max="365"
                  value={form.validDays}
                  onChange={(e) => setForm({ ...form, validDays: e.target.value })}
                />
              </div>
            </div>
            <div className="field-row">
              <div className="input-group">
                <label>所需积分</label>
                <input
                  type="number"
                  min="1"
                  max="100000"
                  value={form.cost}
                  onChange={(e) => setForm({ ...form, cost: e.target.value })}
                />
              </div>
              <div className="input-group">
                <label>库存</label>
                <input
                  type="number"
                  min="0"
                  max="100000"
                  value={form.stock}
                  onChange={(e) => setForm({ ...form, stock: e.target.value })}
                />
              </div>
            </div>
            <div className="field-row">
              <div className="input-group">
                <label>每人限兑（0 不限）</label>
                <input
                  type="number"
                  min="0"
                  max="99"
                  value={form.limitPerUser}
                  onChange={(e) => setForm({ ...form, limitPerUser: e.target.value })}
                />
              </div>
              <div className="input-group">
                <label>状态</label>
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={form.isActive}
                    onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                  />
                  <span>{form.isActive ? '上架' : '下架'}</span>
                </label>
              </div>
            </div>
            <div className="input-group">
              <label>使用说明</label>
              <input
                type="text"
                value={form.terms}
                onChange={(e) => setForm({ ...form, terms: e.target.value })}
                maxLength={200}
                placeholder="如 限堂食、每人限用一张"
              />
            </div>
            <div className="input-group">
              <label className="switch">
                <input
                  type="checkbox"
                  checked={form.featured}
                  onChange={(e) => setForm({ ...form, featured: e.target.checked })}
                />
                <span>设为精选（商城展示「热门」标识并优先排序）</span>
              </label>
            </div>
            <div className="grid-2">
              <button type="button" className="btn btn-secondary" onClick={() => setShowForm(false)}>
                取消
              </button>
              <button type="submit" className="btn btn-success" disabled={saving}>
                {saving ? '保存中…' : '保存'}
              </button>
            </div>
          </form>
          </div>
        </div>
      )}

      {loading ? (
        <div className="card muted">加载中…</div>
      ) : items.length === 0 ? (
        <div className="card">
          <p className="muted" style={{ fontSize: '13px' }}>
            当前校区还没有上架商品。
          </p>
        </div>
      ) : (
        items.map((item) => (
          <div key={item._id} className="admin-item">
            <div className="admin-item-head">
              <div className="grow">
                <div style={{ fontWeight: 700, fontSize: '15px' }}>
                  {item.name}
                  <span className="badge badge-muted" style={{ marginLeft: 8 }}>
                    {CATEGORY_TEXT[item.category] || '文创周边'}
                  </span>
                  {item.merchantId && merchantMap[String(item.merchantId)] && (
                    <span className="badge badge-success" style={{ marginLeft: 8 }}>
                      {merchantMap[String(item.merchantId)].name}
                    </span>
                  )}
                  {item.featured && (
                    <span className="badge badge-warn" style={{ marginLeft: 8 }}>
                      精选
                    </span>
                  )}
                  {item.isActive === false && (
                    <span className="badge badge-muted" style={{ marginLeft: 8 }}>
                      已下架
                    </span>
                  )}
                  {Number(item.stock) <= 0 && (
                    <span className="badge badge-warn" style={{ marginLeft: 8 }}>
                      售罄
                    </span>
                  )}
                </div>
                <div className="admin-meta">
                  {item.cost} 积分 · 库存 {item.stock}
                  {item.limitPerUser > 0 ? ` · 每人限 ${item.limitPerUser}` : ''}
                  {item.validDays > 0 ? ` · ${item.validDays} 天有效` : ' · 长期有效'}
                  {item.terms ? ` · ${item.terms}` : ''}
                </div>
              </div>
              <div className="admin-item-actions">
                <button className="btn btn-secondary btn-sm" onClick={() => startEdit(item)}>
                  编辑
                </button>
                <button className="btn btn-danger btn-sm" onClick={() => handleDelete(item._id)}>
                  删除
                </button>
              </div>
            </div>
          </div>
        ))
      )}

      <div className="row between" style={{ margin: '18px 0 10px' }}>
        <h3 style={{ fontSize: '16px' }}>兑换记录</h3>
        <span className="muted" style={{ fontSize: '12px' }}>
          共 {redemptions.length} 条
        </span>
      </div>

      <div className="card">
        <div className="row gap-8">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{ maxWidth: '140px' }}
          >
            <option value="">全部状态</option>
            <option value="pending">待核销</option>
            <option value="fulfilled">已核销</option>
            <option value="rejected">已驳回</option>
          </select>
          <input
            type="text"
            className="grow"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="搜索兑换码 / 商品 / 商户 / 学生昵称"
          />
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => load()}>
            筛选
          </button>
        </div>
      </div>

      {redemptions.length === 0 ? (
        <div className="card">
          <p className="muted" style={{ fontSize: '13px' }}>
            没有符合条件的兑换记录。
          </p>
        </div>
      ) : (
        redemptions.map((row) => (
          <div key={row._id} className="admin-item">
            <div className="admin-item-head">
              <div className="grow">
                <div style={{ fontWeight: 700 }}>
                  {row.itemName || '已删除商品'}
                  <span
                    className={`badge ${
                      row.status === 'fulfilled'
                        ? 'badge-success'
                        : row.status === 'rejected'
                          ? 'badge-danger'
                          : 'badge-warn'
                    }`}
                    style={{ marginLeft: 8 }}
                  >
                    {STATUS_TEXT[row.status] || row.status}
                  </span>
                </div>
                <div className="admin-meta">
                  {row.userId ? row.userId.nickname || row.userId.username : '未知用户'} ·{' '}
                  {row.cost} 积分 · {formatDate(row.createdAt)}
                  {row.merchantName ? ` · ${row.merchantName}` : ''}
                </div>
                {row.code && (
                  <div className="admin-meta">
                    兑换码 <strong className="redeem-code-inline">{formatCode(row.code)}</strong>
                    {row.expiresAt ? ` · 有效期至 ${formatDate(row.expiresAt)}` : ' · 长期有效'}
                    {row.usedAt ? ` · 核销于 ${formatDate(row.usedAt)}` : ''}
                  </div>
                )}
              </div>
              {row.status === 'pending' && (
                <div className="admin-item-actions">
                  {row.code && (
                    <button
                      className="btn btn-success btn-sm"
                      disabled={verifying}
                      onClick={() => handleVerify(row.code)}
                    >
                      核销
                    </button>
                  )}
                  <button className="btn btn-danger btn-sm" onClick={() => handleReject(row._id)}>
                    驳回
                  </button>
                </div>
              )}
            </div>
          </div>
        ))
      )}

      {scanOpen && (
        <div className="modal-backdrop" onClick={() => setScanOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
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
                将学生出示的二维码放入取景框，识别后回到核销台确认。
              </p>
            )}
          </div>
        </div>
      )}
    </>
  )
}

export default ShopPanel
