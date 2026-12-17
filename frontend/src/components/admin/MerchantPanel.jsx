import { useEffect, useRef, useState } from 'react'
import { api } from '../../services/api'
import { compressImage } from '../../utils/image'
import Icon from '../Icon'
import { useToast } from '../Toast'

const CATEGORIES = [
  { key: 'food', label: '餐饮' },
  { key: 'drink', label: '饮品' },
  { key: 'print', label: '打印复印' },
  { key: 'retail', label: '零售' },
  { key: 'service', label: '服务' },
  { key: 'other', label: '其他' }
]

const emptyForm = {
  id: '',
  name: '',
  category: 'drink',
  logo: '',
  description: '',
  address: '',
  lat: '',
  lng: '',
  phone: '',
  tags: '',
  sortOrder: 0,
  isActive: true
}

const CATEGORY_TEXT = Object.fromEntries(CATEGORIES.map((c) => [c.key, c.label]))

// 后台：校园商户维护（广告位与赞助商品归属）
function MerchantPanel() {
  const { show } = useToast()
  const [merchants, setMerchants] = useState([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState(emptyForm)
  const [showForm, setShowForm] = useState(false)
  const [saving, setSaving] = useState(false)
  const [logoUploading, setLogoUploading] = useState(false)
  const logoInputRef = useRef(null)

  const load = async () => {
    try {
      const list = await api.merchants.adminList()
      setMerchants(Array.isArray(list) ? list : [])
    } catch (err) {
      show(err.message || '加载商户失败', 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const startCreate = () => {
    setForm(emptyForm)
    setShowForm(true)
  }

  const startEdit = (merchant) => {
    setForm({
      id: merchant._id,
      name: merchant.name || '',
      category: merchant.category || 'other',
      logo: merchant.logo || '',
      description: merchant.description || '',
      address: merchant.address || '',
      lat: merchant.location && merchant.location.lat ? merchant.location.lat : '',
      lng: merchant.location && merchant.location.lng ? merchant.location.lng : '',
      phone: merchant.phone || '',
      tags: Array.isArray(merchant.tags) ? merchant.tags.join('，') : '',
      sortOrder: merchant.sortOrder || 0,
      isActive: merchant.isActive !== false
    })
    setShowForm(true)
  }

  // Logo 直接本地上传：压缩后随表单提交，后端会转存对象存储
  const handleLogoFile = async (event) => {
    const file = (event.target.files && event.target.files[0]) || null
    if (!file) return
    setLogoUploading(true)
    try {
      const compressed = await compressImage(file, 1024, 0.82)
      setForm((prev) => ({ ...prev, logo: compressed }))
      show('Logo 已就绪，保存后生效', 'success')
    } catch (err) {
      show('图片处理失败，请换一张试试', 'error')
    } finally {
      setLogoUploading(false)
      event.target.value = ''
    }
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    const payload = {
      name: form.name,
      category: form.category,
      logo: form.logo,
      description: form.description,
      address: form.address,
      location: {
        lat: form.lat === '' ? null : Number(form.lat),
        lng: form.lng === '' ? null : Number(form.lng)
      },
      phone: form.phone,
      tags: String(form.tags || '')
        .split(/[,，\s]+/)
        .map((tag) => tag.trim())
        .filter(Boolean),
      sortOrder: Number(form.sortOrder),
      isActive: form.isActive
    }
    setSaving(true)
    try {
      if (form.id) {
        await api.merchants.update(form.id, payload)
        show('商户已更新', 'success')
      } else {
        await api.merchants.create(payload)
        show('商户已创建', 'success')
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

  const handleDelete = async (merchant) => {
    if (!window.confirm(`确定删除商户「${merchant.name}」吗？有商品的商户会自动改为停用。`)) return
    try {
      const result = await api.merchants.remove(merchant._id)
      show(result.message || '已删除', 'success')
      await load()
    } catch (err) {
      show(err.message || '删除失败', 'error')
    }
  }

  return (
    <>
      <div className="admin-head">
        <h3 style={{ fontSize: '16px' }}>校园商户</h3>
        <button className="btn btn-primary btn-sm" onClick={startCreate}>
          <Icon name="plus" size={16} /> 新增商户
        </button>
      </div>

      {showForm && (
        <div className="modal-backdrop" onClick={() => setShowForm(false)}>
          <div className="modal" onClick={(event) => event.stopPropagation()}>
          <h3 className="card-title">{form.id ? '编辑商户' : '新增商户'}</h3>
          <form onSubmit={handleSubmit}>
            <div className="field-row">
              <div className="input-group">
                <label>商户名称 *</label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                  maxLength={40}
                  placeholder="如 东区奶茶铺"
                />
              </div>
              <div className="input-group">
                <label>分类</label>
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
            <div className="input-group">
              <label>Logo / 头图</label>
              {form.logo ? (
                <div className="row gap-8" style={{ alignItems: 'center' }}>
                  <img
                    src={form.logo}
                    alt="商户 Logo"
                    style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 10 }}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => logoInputRef.current && logoInputRef.current.click()}
                    disabled={logoUploading}
                  >
                    <Icon name="upload" size={15} /> 换一张
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => setForm((prev) => ({ ...prev, logo: '' }))}
                  >
                    移除
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => logoInputRef.current && logoInputRef.current.click()}
                  disabled={logoUploading}
                >
                  <Icon name="upload" size={15} /> {logoUploading ? '处理中…' : '上传图片'}
                </button>
              )}
              <input
                ref={logoInputRef}
                type="file"
                accept="image/*"
                hidden
                onChange={handleLogoFile}
              />
              <span className="upload-hint">
                直接从相册或电脑选图，建议正方形，上传后自动压缩。
              </span>
            </div>
            <div className="input-group">
              <label>一句话介绍</label>
              <input
                type="text"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                maxLength={200}
                placeholder="如 校内现制果茶，寻宝用户 8 折"
              />
            </div>
            <div className="field-row">
              <div className="input-group">
                <label>地址</label>
                <input
                  type="text"
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  maxLength={120}
                  placeholder="如 东区食堂一楼东侧"
                />
              </div>
              <div className="input-group">
                <label>电话</label>
                <input
                  type="text"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  maxLength={30}
                />
              </div>
            </div>
            <div className="field-row">
              <div className="input-group">
                <label>纬度（GCJ-02）</label>
                <input
                  type="number"
                  step="any"
                  value={form.lat}
                  onChange={(e) => setForm({ ...form, lat: e.target.value })}
                  placeholder="可选，用于导航"
                />
              </div>
              <div className="input-group">
                <label>经度（GCJ-02）</label>
                <input
                  type="number"
                  step="any"
                  value={form.lng}
                  onChange={(e) => setForm({ ...form, lng: e.target.value })}
                />
              </div>
            </div>
            <div className="field-row">
              <div className="input-group">
                <label>标签（逗号分隔）</label>
                <input
                  type="text"
                  value={form.tags}
                  onChange={(e) => setForm({ ...form, tags: e.target.value })}
                  placeholder="奶茶，9折，第二杯半价"
                />
              </div>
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
            </div>
            <div className="input-group">
              <label className="switch">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                />
                <span>{form.isActive ? '展示中' : '已停用'}</span>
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
      ) : merchants.length === 0 ? (
        <div className="card">
          <p className="muted" style={{ fontSize: '13px' }}>
            还没有商户。新增后可在商品里选择「所属商户」，并展示在商城商户专区。
          </p>
        </div>
      ) : (
        merchants.map((merchant) => (
          <div key={merchant._id} className="admin-item">
            <div className="admin-item-head">
              <div className="grow">
                <div style={{ fontWeight: 700, fontSize: '15px' }}>
                  {merchant.name}
                  <span className="badge badge-muted" style={{ marginLeft: 8 }}>
                    {CATEGORY_TEXT[merchant.category] || '其他'}
                  </span>
                  {merchant.isActive === false && (
                    <span className="badge badge-warn" style={{ marginLeft: 8 }}>
                      已停用
                    </span>
                  )}
                </div>
                <div className="admin-meta">
                  {merchant.address || '未填写地址'}
                  {merchant.phone ? ` · ${merchant.phone}` : ''}
                </div>
                <div className="admin-meta">
                  曝光 {merchant.viewCount || 0} · 点击 {merchant.clickCount || 0}
                  {Array.isArray(merchant.tags) && merchant.tags.length > 0
                    ? ` · ${merchant.tags.join(' / ')}`
                    : ''}
                </div>
              </div>
              <div className="admin-item-actions">
                <button className="btn btn-secondary btn-sm" onClick={() => startEdit(merchant)}>
                  编辑
                </button>
                <button className="btn btn-danger btn-sm" onClick={() => handleDelete(merchant)}>
                  删除
                </button>
              </div>
            </div>
          </div>
        ))
      )}
    </>
  )
}

export default MerchantPanel
