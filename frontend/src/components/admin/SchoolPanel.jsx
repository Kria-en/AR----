import { useEffect, useMemo, useState } from 'react'
import { api } from '../../services/api'
import { useSchool } from '../../context/SchoolContext'
import { downloadFromApi } from '../../utils/download'
import AMapPicker from '../AMapPicker'
import SchoolImportPanel from './SchoolImportPanel'
import Icon from '../Icon'
import { useToast } from '../Toast'
import { wgs84ToGcj02 } from '../../services/coord'
import {
  PROVINCES,
  UNSET_PROVINCE,
  groupSchoolsByProvince,
  matchesSchoolQuery,
  provinceOptions,
  schoolProvince,
  schoolsMissingProvince
} from '../../utils/provinces'

const emptyForm = {
  id: '',
  name: '',
  code: '',
  address: '',
  province: '',
  lat: 39.908823,
  lng: 116.39747,
  zoom: 16,
  isActive: true,
  isTemplate: false,
  templateId: ''
}

// 校区管理：超管可增删改全部；校区管理员只维护自己校区的名称/地址/中心
function SchoolPanel({ isSuperAdmin = false }) {
  const { show } = useToast()
  const { refresh, currentSchool } = useSchool()
  const [list, setList] = useState([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState(emptyForm)
  const [showForm, setShowForm] = useState(false)
  const [saving, setSaving] = useState(false)
  const [adminForm, setAdminForm] = useState(null)
  const [adminSaving, setAdminSaving] = useState(false)
  const [mapKeyForm, setMapKeyForm] = useState({
    amapKey: '',
    amapSecurityCode: '',
    webServiceKey: ''
  })
  const [mapKeySaving, setMapKeySaving] = useState(false)
  const [showImport, setShowImport] = useState(false)
  const [geocoding, setGeocoding] = useState(false)
  const [locating, setLocating] = useState(false)
  const [superAdmins, setSuperAdmins] = useState([])
  const [superForm, setSuperForm] = useState(null)
  const [superSaving, setSuperSaving] = useState(false)
  // 超管视图：关键词搜索、省份筛选与分组折叠
  const [query, setQuery] = useState('')
  const [provinceFilter, setProvinceFilter] = useState('')
  const [expandedProvinces, setExpandedProvinces] = useState(null)
  const [fillState, setFillState] = useState(null)

  const load = async () => {
    try {
      if (isSuperAdmin) {
        const [data, mapKey, admins] = await Promise.all([
          api.schools.list({ all: true, withAdmins: true }),
          api.system.getMapKey(),
          api.admins.list()
        ])
        setList(Array.isArray(data) ? data : [])
        setMapKeyForm({
          amapKey: mapKey.amapKey || '',
          amapSecurityCode: mapKey.amapSecurityCode || '',
          webServiceKey: mapKey.webServiceKey || ''
        })
        setSuperAdmins(Array.isArray(admins) ? admins : [])
      } else {
        // 校区管理员只拿自己的校区，且不调超管专属接口
        const data = await api.schools.list()
        setList(Array.isArray(data) ? data : [])
      }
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
      address: school.address || '',
      province: school.province || '',
      lat: school.center?.lat ?? emptyForm.lat,
      lng: school.center?.lng ?? emptyForm.lng,
      zoom: school.zoom || 16,
      isActive: school.isActive !== false,
      isTemplate: Boolean(school.isTemplate),
      templateId: ''
    })
    setShowForm(true)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    const payload = {
      name: form.name,
      address: form.address,
      center: { lat: Number(form.lat), lng: Number(form.lng) },
      zoom: Number(form.zoom)
    }
    // 超管专属字段：编码、省份、启停、模板标记、建校时按模板克隆
    if (isSuperAdmin) {
      payload.code = form.code
      payload.province = form.province
      payload.isActive = form.isActive
      payload.isTemplate = form.isTemplate
      if (!form.id && form.templateId) payload.templateId = form.templateId
    }
    setSaving(true)
    try {
      if (form.id) {
        await api.schools.update(form.id, payload)
        show('校区已更新', 'success')
      } else {
        const created = await api.schools.create(payload)
        const copied = created && created.copied
        show(
          copied
            ? `校区已创建，已复制 ${copied.treasures.created} 个宝藏与 ${copied.tasks.created} 个任务`
            : '校区已创建',
          'success'
        )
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
        isActive: !school.isActive
      })
      await load()
      await refresh()
      show(school.isActive ? '校区已停用' : '校区已启用', 'success')
    } catch (err) {
      show(err.message || '操作失败', 'error')
    }
  }

  const handleDeleteSchool = async (school) => {
    try {
      await api.schools.remove(school._id)
    } catch (err) {
      if (err.code === 'SCHOOL_NOT_EMPTY' && err.data && err.data.counts) {
        const counts = err.data.counts
        const ok = window.confirm(
          `「${school.name}」下仍有 ${counts.treasures} 个宝藏、${counts.tasks} 个任务、` +
            `${counts.activities} 个活动、${counts.users} 个用户。\n\n` +
            '删除会同时清理这些内容和活动记录，用户会迁移到其他校区，且不可恢复。确定删除？'
        )
        if (!ok) return
        try {
          await api.schools.remove(school._id, true)
        } catch (forceErr) {
          show(forceErr.message || '删除校区失败', 'error')
          return
        }
      } else {
        show(err.message || '删除校区失败', 'error')
        return
      }
    }
    show('校区已删除', 'success')
    await load()
    await refresh()
  }

  const handleSaveMapKey = async () => {
    setMapKeySaving(true)
    try {
      await api.system.saveMapKey(mapKeyForm)
      show('平台默认地图 Key 已保存', 'success')
      await load()
      await refresh()
    } catch (err) {
      show(err.message || '保存地图 Key 失败', 'error')
    } finally {
      setMapKeySaving(false)
    }
  }

  const handleCopyInvite = async (school) => {
    if (!school.inviteCode) {
      show('该校区还没有邀请码，请先重置生成', 'error')
      return
    }
    try {
      await navigator.clipboard.writeText(school.inviteCode)
      show('邀请码已复制', 'success')
    } catch (err) {
      show('复制失败，请手动选择文本', 'error')
    }
  }

  const handleResetInvite = async (school) => {
    if (!window.confirm(`重置「${school.name}」的邀请码？旧邀请码将立即失效。`)) return
    try {
      const data = await api.schools.resetInviteCode(school._id)
      show(`新邀请码：${data.inviteCode}`, 'success')
      await load()
    } catch (err) {
      show(err.message || '重置邀请码失败', 'error')
    }
  }

  const handleExportUsers = async () => {
    try {
      const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '')
      await downloadFromApi(`/admin/export?type=users`, `校园用户-${stamp}.csv`)
      show('已开始下载用户报表', 'success')
    } catch (err) {
      show(err.message || '导出失败', 'error')
    }
  }

  const startSuperCreate = () => {
    setSuperForm({ id: '', username: '', nickname: '', password: '' })
  }

  const startSuperEdit = (admin) => {
    setSuperForm({
      id: admin._id,
      username: admin.username,
      nickname: admin.nickname,
      password: ''
    })
  }

  const handleSuperSubmit = async (e) => {
    e.preventDefault()
    if (!superForm) return
    setSuperSaving(true)
    try {
      if (superForm.id) {
        await api.admins.update(superForm.id, {
          username: superForm.username,
          nickname: superForm.nickname,
          password: superForm.password
        })
        show('超级管理员已更新', 'success')
      } else {
        await api.admins.create({
          username: superForm.username,
          nickname: superForm.nickname,
          password: superForm.password
        })
        show('超级管理员已创建', 'success')
      }
      setSuperForm(null)
      await load()
    } catch (err) {
      show(err.message || '保存超级管理员失败', 'error')
    } finally {
      setSuperSaving(false)
    }
  }

  const handleSuperDelete = async (admin) => {
    if (!window.confirm(`确定删除超级管理员「${admin.username}」？`)) return
    try {
      await api.admins.remove(admin._id)
      show('超级管理员已删除', 'success')
      await load()
    } catch (err) {
      show(err.message || '删除失败', 'error')
    }
  }


  const startAdmin = (school) => {
    setAdminForm({
      schoolId: school._id,
      schoolName: school.name,
      isNew: !school.admin,
      username: school.admin?.username || '',
      nickname: school.admin?.nickname || '',
      password: ''
    })
  }

  const handleAdminSubmit = async (e) => {
    e.preventDefault()
    if (!adminForm) return
    setAdminSaving(true)
    try {
      const result = await api.schools.setAdmin(adminForm.schoolId, {
        username: adminForm.username,
        nickname: adminForm.nickname,
        password: adminForm.password
      })
      show(result.created ? '校区管理员已创建' : '校区管理员已更新', 'success')
      setAdminForm(null)
      await load()
    } catch (err) {
      show(err.message || '保存管理员失败', 'error')
    } finally {
      setAdminSaving(false)
    }
  }

  const handleGeocode = async () => {
    const address = String(form.address || '').trim()
    if (!address) {
      show('请先填写学校地址', 'error')
      return
    }
    setGeocoding(true)
    try {
      const geo = await api.system.geocode(address)
      setForm((prev) => ({
        ...prev,
        lat: geo.lat,
        lng: geo.lng,
        address: geo.address || prev.address,
        // 只回填空的省份，已手动选择的省份不被覆盖
        province: prev.province || geo.province || ''
      }))
      show('已根据地址定位，可在地图上微调', 'success')
    } catch (err) {
      const message = err.message || '地址解析失败'
      // 未配置高德 Web 服务 Key 时不弹错误挡住页面，直接退回浏览器定位
      if (message.includes('尚未配置高德')) {
        handleUseCurrentLocation('未配置高德 Key，已改用当前位置作为校区中心')
        return
      }
      show(message, 'error')
    } finally {
      setGeocoding(false)
    }
  }

  // 没有高德 Key 时也能定位：直接用浏览器 GPS，转换为 GCJ-02 后填入中心坐标
  const handleUseCurrentLocation = (notice) => {
    if (!navigator.geolocation) {
      show('当前浏览器不支持定位', 'error')
      return
    }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const gcj = wgs84ToGcj02(pos.coords.latitude, pos.coords.longitude)
        setForm((prev) => ({ ...prev, lat: gcj.lat.toFixed(6), lng: gcj.lng.toFixed(6) }))
        setLocating(false)
        show(notice || '已使用当前位置作为校区中心', 'success')
      },
      (err) => {
        setLocating(false)
        show(
          err && err.code === 1
            ? '定位权限被拒绝，请在浏览器允许本站获取位置'
            : '定位失败，请手动填写经纬度',
          'error'
        )
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    )
  }

  // 超管视图：搜索 + 省份筛选后再按省分组；校区管理员仍看平铺列表
  const superGroups = useMemo(() => {
    if (!isSuperAdmin) return []
    const keyword = query.trim()
    const filtered = list.filter(
      (school) =>
        matchesSchoolQuery(school, keyword) &&
        (!provinceFilter || schoolProvince(school) === provinceFilter)
    )
    return groupSchoolsByProvince(filtered)
  }, [isSuperAdmin, list, query, provinceFilter])

  const provinceChoices = useMemo(() => provinceOptions(list), [list])
  const missingProvinceCount = useMemo(() => schoolsMissingProvince(list).length, [list])
  // 默认只展开当前浏览校区所在省，其余省份折叠
  const expandedProvincesSet = expandedProvinces || new Set([schoolProvince(currentSchool || {})])
  const isGroupOpen = (province) => {
    if (query.trim() || provinceFilter) return true
    return expandedProvincesSet.has(province)
  }
  const toggleGroup = (province) => {
    const next = new Set(expandedProvincesSet)
    if (next.has(province)) next.delete(province)
    else next.add(province)
    setExpandedProvinces(next)
  }

  // 补齐缺失省份：后端按地址本地推断（不调高德），可重复执行
  const handleFillProvince = async () => {
    if (missingProvinceCount === 0) {
      show('所有校区都已设置省份', 'info')
      return
    }
    if (!window.confirm(`将按地址自动识别 ${missingProvinceCount} 个缺失省份的校区，不改坐标与地址。继续？`)) {
      return
    }

    setFillState({ running: true, total: missingProvinceCount, text: '正在按地址识别省份…' })
    try {
      const result = await api.schools.fillProvinces()
      const failedRows = (result.results || []).filter((row) => row.status !== 'filled')
      show(
        failedRows.length > 0
          ? `已补齐 ${result.filled} 所，另有 ${failedRows.length} 所地址里没有省份，请手动设置`
          : `已补齐 ${result.filled} 所校区省份`,
        failedRows.length > 0 ? 'info' : 'success'
      )
      await load()
      await refresh()
    } catch (err) {
      show(err.message || '补齐省份失败', 'error')
    } finally {
      setFillState(null)
    }
  }

  const renderSchoolCard = (school) => (
    <div key={school._id} className="admin-item">
      <div className="admin-item-head">
        <div className="grow">
          <div style={{ fontWeight: 700, fontSize: '15px' }}>
            {school.name}
            {school.isTemplate && (
              <span className="badge badge-primary" style={{ marginLeft: 8 }}>模板</span>
            )}
            {school.source === 'user' && (
              <span className="badge badge-muted" style={{ marginLeft: 8 }}>用户自建</span>
            )}
            {school.source === 'catalog' && (
              <span className="badge badge-muted" style={{ marginLeft: 8 }}>名录开通</span>
            )}
            {!school.isActive && <span className="badge badge-muted" style={{ marginLeft: 8 }}>已停用</span>}
          </div>
          <div className="admin-meta">
            校区 {school.code} · {school.province || UNSET_PROVINCE} · 中心 {school.center?.lat?.toFixed(4)},{' '}
            {school.center?.lng?.toFixed(4)} · 缩放 {school.zoom}
            {school.address ? (
              <>
                <br />
                地址：{school.address}
              </>
            ) : null}
            <br />
            邀请码：
            {school.inviteCode ? (
              <span className="invite-code">{school.inviteCode}</span>
            ) : (
              '未生成'
            )}
            {' · '}
            高德 Key：
            {school.hasPlatformKey
              ? '平台统一 Key'
              : school.hasOwnAmapKey
                ? '历史校区 Key'
                : '未配置'}
            {isSuperAdmin && (
              <>
                {' '}· 管理员：
                {school.admin ? `${school.admin.username}（${school.admin.nickname}）` : '未设置'}
              </>
            )}
          </div>
        </div>
        <div className="admin-item-actions">
          {school.inviteCode && (
            <button className="btn btn-secondary btn-sm" onClick={() => handleCopyInvite(school)}>
              复制邀请码
            </button>
          )}
          <button className="btn btn-secondary btn-sm" onClick={() => handleResetInvite(school)}>
            重置邀请码
          </button>
          {isSuperAdmin && (
            <button className="btn btn-secondary btn-sm" onClick={() => startAdmin(school)}>
              管理员
            </button>
          )}
          <button className="btn btn-secondary btn-sm" onClick={() => startEdit(school)}>
            编辑
          </button>
          {isSuperAdmin && (
            <>
              <button
                className={`btn ${school.isActive ? 'btn-danger' : 'btn-primary'} btn-sm`}
                onClick={() => toggleActive(school)}
              >
                {school.isActive ? '停用' : '启用'}
              </button>
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => handleDeleteSchool(school)}
              >
                删除
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )

  const effectiveMapKey = mapKeyForm.amapKey
  const effectiveSecurityCode = mapKeyForm.amapSecurityCode

  return (
    <>
      <div className="admin-head">
        <h3 style={{ fontSize: '16px' }}>校区管理</h3>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button className="btn btn-secondary btn-sm" onClick={handleExportUsers}>
            <Icon name="download" size={16} /> 导出用户
          </button>
          {isSuperAdmin && (
            <button
              className="btn btn-secondary btn-sm"
              onClick={() => setShowImport((value) => !value)}
            >
              <Icon name="upload" size={16} /> 批量导入
            </button>
          )}
          {isSuperAdmin && (
            <button className="btn btn-primary btn-sm" onClick={startCreate}>
              <Icon name="plus" size={16} /> 新增校区
            </button>
          )}
        </div>
      </div>

      {isSuperAdmin && showImport && (
        <SchoolImportPanel
          onImported={async () => {
            await load()
            await refresh()
          }}
        />
      )}

      {isSuperAdmin && (
        <div className="card">
          <h3 className="card-title">平台统一高德地图 Key</h3>
          <p className="upload-hint mb-16">
            前端地图与后端地理编码各用一个平台 Key，所有学校共用，学校无需单独申请；配置一次即可。
          </p>
          <div className="field-row">
            <div className="input-group">
              <label>前端 JS Key（Web端 JS API）</label>
              <input
                type="text"
                value={mapKeyForm.amapKey}
                onChange={(e) => setMapKeyForm({ ...mapKeyForm, amapKey: e.target.value })}
                placeholder="留空表示未配置"
              />
            </div>
            <div className="input-group">
              <label>安全密钥 securityJsCode</label>
              <input
                type="text"
                value={mapKeyForm.amapSecurityCode}
                onChange={(e) =>
                  setMapKeyForm({ ...mapKeyForm, amapSecurityCode: e.target.value })
                }
                placeholder="留空表示未配置"
              />
            </div>
          </div>
          <div className="input-group">
            <label>Web 服务 Key（仅后端地理编码使用）</label>
            <input
              type="text"
              value={mapKeyForm.webServiceKey}
              onChange={(e) =>
                setMapKeyForm({ ...mapKeyForm, webServiceKey: e.target.value })
              }
              placeholder="高德控制台选择「Web服务」平台，留空则无法按地址自动定位"
            />
          </div>
          <button className="btn btn-primary btn-sm" onClick={handleSaveMapKey} disabled={mapKeySaving}>
            {mapKeySaving ? '保存中…' : '保存平台 Key'}
          </button>
        </div>
      )}

      {showForm && (
        <div className="modal-backdrop" onClick={() => setShowForm(false)}>
          <div className="modal" onClick={(event) => event.stopPropagation()}>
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
              {isSuperAdmin && (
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
              )}
            </div>

            {isSuperAdmin && !form.id && list.some((item) => item.isTemplate) && (
              <div className="input-group">
                <label>从模板校区复制内容（选填）</label>
                <select
                  value={form.templateId}
                  onChange={(e) => setForm({ ...form, templateId: e.target.value })}
                >
                  <option value="">不复制，创建空白校区</option>
                  {list
                    .filter((item) => item.isTemplate)
                    .map((item) => (
                      <option key={item._id} value={item._id}>
                        {item.name}（{item.code}）
                      </option>
                    ))}
                </select>
                <span className="upload-hint">会复制模板校区的宝藏（含参考图）与任务，不复制用户与活动。</span>
              </div>
            )}

            <div className="input-group">
              <label>学校地址</label>
              <input
                type="text"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                placeholder="如 江西省南昌市某某路 1 号"
              />
              <div className="grid-2" style={{ marginTop: '8px' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleGeocode}
                  disabled={geocoding}
                >
                  {geocoding ? '定位中…' : '按地址定位'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleUseCurrentLocation}
                  disabled={locating}
                >
                  {locating ? '获取中…' : '使用当前位置'}
                </button>
              </div>
              <span className="upload-hint">
                按地址定位需要配置高德 Web 服务 Key；没有 Key 可点「使用当前位置」，或直接手填经纬度。
              </span>
            </div>

            {isSuperAdmin && (
              <div className="input-group">
                <label>所属省份</label>
                <select
                  value={form.province}
                  onChange={(e) => setForm({ ...form, province: e.target.value })}
                >
                  <option value="">未设置</option>
                  {PROVINCES.map((province) => (
                    <option key={province} value={province}>
                      {province}
                    </option>
                  ))}
                </select>
                <span className="upload-hint">
                  省级排行榜按省份归集校区，只有超级管理员可以修改。
                </span>
              </div>
            )}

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

            {effectiveMapKey && (
              <div className="input-group">
                <label>地图选点（点击设置校园中心）</label>
                <AMapPicker
                  amapKey={effectiveMapKey}
                  securityCode={effectiveSecurityCode}
                  center={{ lat: Number(form.lat), lng: Number(form.lng) }}
                  zoom={Number(form.zoom) || 16}
                  value={{ lat: Number(form.lat), lng: Number(form.lng) }}
                  onChange={({ lat, lng }) => setForm((prev) => ({ ...prev, lat, lng }))}
                  height={240}
                />
              </div>
            )}

            {isSuperAdmin && (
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
            )}

            {isSuperAdmin && (
              <div className="input-group">
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={form.isTemplate}
                    onChange={(e) => setForm({ ...form, isTemplate: e.target.checked })}
                  />
                  <span>{form.isTemplate ? '作为模板校区' : '普通校区'}</span>
                </label>
                <span className="upload-hint">模板校区会出现在新建校区的「复制内容」下拉中。</span>
              </div>
            )}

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

      {adminForm && (
        <div className="modal-backdrop" onClick={() => setAdminForm(null)}>
          <div className="modal" onClick={(event) => event.stopPropagation()}>
          <h3 className="card-title">校区管理员 · {adminForm.schoolName}</h3>
          <p className="upload-hint mb-16">
            每个校区一个管理员账号，登录后只能管理本校区；修改时密码留空表示不修改。
          </p>
          <form onSubmit={handleAdminSubmit}>
            <div className="field-row">
              <div className="input-group">
                <label>管理员用户名 *</label>
                <input
                  type="text"
                  value={adminForm.username}
                  onChange={(e) => setAdminForm({ ...adminForm, username: e.target.value })}
                  placeholder="如 xx-campus-admin"
                  required
                />
              </div>
              <div className="input-group">
                <label>管理员昵称 *</label>
                <input
                  type="text"
                  value={adminForm.nickname}
                  onChange={(e) => setAdminForm({ ...adminForm, nickname: e.target.value })}
                  placeholder="如 东校区管理员"
                  required
                />
              </div>
            </div>
            <div className="input-group">
              <label>{adminForm.isNew ? '初始密码 *' : '重置密码（留空则不修改）'}</label>
              <input
                type="password"
                value={adminForm.password}
                onChange={(e) => setAdminForm({ ...adminForm, password: e.target.value })}
                placeholder="至少 6 位"
                autoComplete="new-password"
                required={adminForm.isNew}
              />
            </div>
            <div className="grid-2">
              <button type="button" className="btn btn-secondary" onClick={() => setAdminForm(null)}>
                取消
              </button>
              <button type="submit" className="btn btn-success" disabled={adminSaving}>
                {adminSaving ? '保存中…' : '保存管理员'}
              </button>
            </div>
          </form>
          </div>
        </div>
      )}

      {isSuperAdmin && (
        <div className="card">
          <div className="field-row">
            <div className="input-group">
              <label>搜索校区</label>
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="校区名称 / 编码 / 地址 / 管理员"
              />
            </div>
            <div className="input-group">
              <label>按省份筛选</label>
              <select value={provinceFilter} onChange={(e) => setProvinceFilter(e.target.value)}>
                <option value="">全部省份</option>
                {provinceChoices.map((province) => (
                  <option key={province} value={province}>
                    {province}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="row between" style={{ alignItems: 'center', gap: '8px' }}>
            <span className="upload-hint" style={{ margin: 0 }}>
              共 {list.length} 所校区，其中 {missingProvinceCount} 所未设置省份
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleFillProvince}
              disabled={Boolean(fillState && fillState.running) || missingProvinceCount === 0}
            >
              <Icon name="refresh" size={15} />
              {fillState && fillState.running ? '补齐中…' : '补齐缺失省份'}
            </button>
          </div>
          {fillState && (
            <p className="upload-hint" style={{ marginBottom: 0 }}>
              {fillState.text || `准备处理 ${fillState.total} 所校区…`}
            </p>
          )}
        </div>
      )}

      {loading ? (
        <div className="card muted">加载中…</div>
      ) : isSuperAdmin ? (
        superGroups.length === 0 ? (
          <div className="card muted">没有匹配的校区，换个关键词或选择「全部省份」</div>
        ) : (
          superGroups.map((group) => (
            <div key={group.province} className="school-group">
              <button
                type="button"
                className="school-group-head"
                onClick={() => toggleGroup(group.province)}
                aria-expanded={isGroupOpen(group.province)}
              >
                <span className="grow">
                  <strong>{group.province}</strong>
                  <span className="muted" style={{ marginLeft: '8px', fontSize: '12px' }}>
                    {group.items.length} 所校区
                  </span>
                </span>
                <span className={`school-group-caret ${isGroupOpen(group.province) ? 'open' : ''}`}>
                  <Icon name="chevron" size={14} />
                </span>
              </button>
              {isGroupOpen(group.province) && group.items.map(renderSchoolCard)}
            </div>
          ))
        )
      ) : (
        list.map(renderSchoolCard)
      )}

      {isSuperAdmin && (
      <div className="card" style={{ marginTop: '16px' }}>
        <div className="admin-head" style={{ marginBottom: '12px' }}>
          <h3 className="card-title" style={{ margin: 0 }}>
            超级管理员
          </h3>
          <button className="btn btn-primary btn-sm" onClick={startSuperCreate}>
            <Icon name="plus" size={16} /> 新增
          </button>
        </div>
        <p className="upload-hint mb-16">
          超级管理员可跨校区管理、创建校区、分配校区管理员。至少保留一个，且不能删除当前登录账号。
        </p>

        {superAdmins.map((admin) => (
          <div key={admin._id} className="admin-item">
            <div className="admin-item-main">
              <div className="admin-item-title">
                {admin.nickname}
                <span className="muted"> @{admin.username}</span>
              </div>
            </div>
            <div className="admin-item-actions">
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => startSuperEdit(admin)}
              >
                编辑
              </button>
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => handleSuperDelete(admin)}
              >
                删除
              </button>
            </div>
          </div>
        ))}
      </div>
      )}

      {superForm && (
        <div className="modal-backdrop" onClick={() => setSuperForm(null)}>
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <h3 className="card-title">{superForm.id ? '编辑超级管理员' : '新增超级管理员'}</h3>
            <form onSubmit={handleSuperSubmit}>
              <div className="field-row">
                <div className="input-group">
                  <label>用户名 *</label>
                  <input
                    type="text"
                    value={superForm.username}
                    onChange={(e) => setSuperForm({ ...superForm, username: e.target.value })}
                    placeholder="3-32 位"
                    required
                  />
                </div>
                <div className="input-group">
                  <label>昵称 *</label>
                  <input
                    type="text"
                    value={superForm.nickname}
                    onChange={(e) => setSuperForm({ ...superForm, nickname: e.target.value })}
                    required
                  />
                </div>
              </div>
              <div className="input-group">
                <label>{superForm.id ? '重置密码（留空不修改）' : '初始密码 *'}</label>
                <input
                  type="password"
                  value={superForm.password}
                  onChange={(e) => setSuperForm({ ...superForm, password: e.target.value })}
                  placeholder="至少 6 位"
                  autoComplete="new-password"
                  required={!superForm.id}
                />
              </div>
              <div className="grid-2">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setSuperForm(null)}
                >
                  取消
                </button>
                <button type="submit" className="btn btn-success" disabled={superSaving}>
                  {superSaving ? '保存中…' : '保存'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  )
}

export default SchoolPanel
