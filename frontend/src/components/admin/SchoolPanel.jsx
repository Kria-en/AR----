import { useEffect, useState } from 'react'
import { api } from '../../services/api'
import { useSchool } from '../../context/SchoolContext'
import AMapPicker from '../AMapPicker'
import Icon from '../Icon'
import { useToast } from '../Toast'

const emptyForm = {
  id: '',
  name: '',
  code: '',
  lat: 39.908823,
  lng: 116.39747,
  zoom: 16,
  amapKey: '',
  amapSecurityCode: '',
  isActive: true
}

// 校区管理：多校区的增删改与地图配置
function SchoolPanel() {
  const { show } = useToast()
  const { refresh, currentSchool } = useSchool()
  const [list, setList] = useState([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState(emptyForm)
  const [showForm, setShowForm] = useState(false)
  const [saving, setSaving] = useState(false)

  const load = async () => {
    try {
      const data = await api.schools.list({ all: true })
      setList(Array.isArray(data) ? data : [])
    } catch (err) {
      show(err.message || '加载校区失败', 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const startCreate = () => {
    setForm({
      ...emptyForm,
      lat: currentSchool?.center?.lat ?? emptyForm.lat,
      lng: currentSchool?.center?.lng ?? emptyForm.lng
    })
    setShowForm(true)
  }

  const startEdit = (school) => {
    setForm({
      id: school._id,
      name: school.name || '',
      code: school.code || '',
      lat: school.center?.lat ?? emptyForm.lat,
      lng: school.center?.lng ?? emptyForm.lng,
      zoom: school.zoom || 16,
      amapKey: school.amapKey || '',
      amapSecurityCode: school.amapSecurityCode || '',
      isActive: school.isActive !== false
    })
    setShowForm(true)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    const payload = {
      name: form.name,
      code: form.code,
      center: { lat: Number(form.lat), lng: Number(form.lng) },
      zoom: Number(form.zoom),
      amapKey: form.amapKey,
      amapSecurityCode: form.amapSecurityCode,
      isActive: form.isActive
    }
    setSaving(true)
    try {
      if (form.id) {
        await api.schools.update(form.id, payload)
        show('校区已更新', 'success')
      } else {
        await api.schools.create(payload)
        show('校区已创建', 'success')
      }
      setShowForm(false)
      setForm(emptyForm)
      await load()
      await refresh()
    } catch (err) {
      show(err.message || '保存失败', 'error')
    } finally {
      setSaving(false)
    }
  }

  const toggleActive = async (school) => {
    try {
      await api.schools.update(school._id, {
        name: school.name,
        center: school.center,
        zoom: school.zoom,
        amapKey: school.amapKey,
        amapSecurityCode: school.amapSecurityCode,
        isActive: !school.isActive
      })
      await load()
      await refresh()
      show(school.isActive ? '校区已停用' : '校区已启用', 'success')
    } catch (err) {
      show(err.message || '操作失败', 'error')
    }
  }

  return (
    <>
      <div className="admin-head">
        <h3 style={{ fontSize: '16px' }}>校区管理</h3>
        <button className="btn btn-primary btn-sm" onClick={startCreate}>
          <Icon name="plus" size={16} /> 新增校区
        </button>
      </div>

      {showForm && (
        <div className="card">
          <h3 className="card-title">{form.id ? '编辑校区' : '新增校区'}</h3>
          <form onSubmit={handleSubmit}>
            <div className="field-row">
              <div className="input-group">
                <label>校区名称 *</label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="如 XX大学东校区"
                  required
                />
              </div>
              <div className="input-group">
                <label>校区编码 *</label>
                <input
                  type="text"
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value })}
                  placeholder="如 east-campus"
                  required
                />
              </div>
            </div>

            <div className="field-row">
              <div className="input-group">
                <label>中心纬度</label>
                <input
                  type="number"
                  step="0.000001"
                  value={form.lat}
                  onChange={(e) => setForm({ ...form, lat: e.target.value })}
                />
              </div>
              <div className="input-group">
                <label>中心经度</label>
                <input
                  type="number"
                  step="0.000001"
                  value={form.lng}
                  onChange={(e) => setForm({ ...form, lng: e.target.value })}
                />
              </div>
            </div>

            <div className="input-group">
              <label>缩放级别：{form.zoom}</label>
              <input
                className="range"
                type="range"
                min="3"
                max="20"
                step="1"
                value={form.zoom}
                onChange={(e) => setForm({ ...form, zoom: e.target.value })}
              />
            </div>

            {form.amapKey && (
              <div className="input-group">
                <label>地图选点（点击设置校园中心）</label>
                <AMapPicker
                  amapKey={form.amapKey}
                  securityCode={form.amapSecurityCode}
                  center={{ lat: Number(form.lat), lng: Number(form.lng) }}
                  zoom={Number(form.zoom) || 16}
                  value={{ lat: Number(form.lat), lng: Number(form.lng) }}
                  onChange={({ lat, lng }) => setForm((prev) => ({ ...prev, lat, lng }))}
                  height={240}
                />
              </div>
            )}

            <div className="input-group">
              <label>高德 Web 端 Key</label>
              <input
                type="text"
                value={form.amapKey}
                onChange={(e) => setForm({ ...form, amapKey: e.target.value })}
                placeholder="填写后此处会显示地图选点"
              />
            </div>

            <div className="input-group">
              <label>安全密钥 securityJsCode</label>
              <input
                type="text"
                value={form.amapSecurityCode}
                onChange={(e) => setForm({ ...form, amapSecurityCode: e.target.value })}
              />
            </div>

            <div className="input-group">
              <label className="switch">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                />
                <span>{form.isActive ? '启用' : '停用'}</span>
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
      )}

      {loading ? (
        <div className="card muted">加载中…</div>
      ) : (
        list.map((school) => (
          <div key={school._id} className="admin-item">
            <div className="admin-item-head">
              <div className="grow">
                <div style={{ fontWeight: 700, fontSize: '15px' }}>
                  {school.name}
                  {!school.isActive && <span className="badge badge-muted" style={{ marginLeft: 8 }}>已停用</span>}
                </div>
                <div className="admin-meta">
                  编码 {school.code} · 中心 {school.center?.lat?.toFixed(4)}, {school.center?.lng?.toFixed(4)} · 缩放 {school.zoom}
                  <br />
                  高德 Key：{school.amapKey ? '已配置' : '未配置'}
                </div>
              </div>
              <div className="admin-item-actions">
                <button className="btn btn-secondary btn-sm" onClick={() => startEdit(school)}>
                  编辑
                </button>
                <button
                  className={`btn ${school.isActive ? 'btn-danger' : 'btn-primary'} btn-sm`}
                  onClick={() => toggleActive(school)}
                >
                  {school.isActive ? '停用' : '启用'}
                </button>
              </div>
            </div>
          </div>
        ))
      )}
    </>
  )
}

export default SchoolPanel
