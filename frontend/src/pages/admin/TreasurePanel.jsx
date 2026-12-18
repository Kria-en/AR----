import { Fragment, useEffect, useRef, useState } from 'react'
import { api } from '../../services/api'
import { QRCodeCanvas } from 'qrcode.react'
import Icon from '../../components/Icon'
import EmptyState from '../../components/EmptyState'
import Skeleton from '../../components/Skeleton'
import AMapPicker from '../../components/AMapPicker'
import { useToast } from '../../components/Toast'
import { compressImage } from '../../utils/image'

const emptyTreasure = {
  name: '',
  description: '',
  markerId: '',
  image: '',
  landmarkImage: '',
  landmarkImages: [],
  modelUrl: '/models/treasure-chest.glb',
  recognitionThreshold: 0.72,
  recognitionRadius: 150,
  lat: '',
  lng: '',
  radius: 80,
  requireLocation: false,
  rewardPoints: 10,
  // 刷新周期：到期后重新锁定，可再次识别解锁得分；0 表示永不刷新
  refreshDays: 30,
  difficulty: 1,
  sponsorMerchantId: '',
  activityId: '',
  storyFragment: ''
}

// 自动生成唯一 MarkerID，省去手动输入
function createMarkerId() {
  return `marker-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

// 宝藏管理：列表、新增/编辑、参考图上传与二维码
function TreasurePanel({ treasures = [], loading = false, currentSchool, onChanged }) {
  const { show } = useToast()
  const [showForm, setShowForm] = useState(false)
  const [editingTreasure, setEditingTreasure] = useState(null)
  const [merchants, setMerchants] = useState([])
  const [activities, setActivities] = useState([])

  useEffect(() => {
    api.merchants
      .adminList()
      .then((list) => setMerchants(Array.isArray(list) ? list : []))
      .catch(() => {})
    // 活动专属宝藏：可选绑定活动，绑定后产出限时积分
    api.activities
      .list()
      .then((list) => setActivities(Array.isArray(list) ? list : []))
      .catch(() => {})
  }, [])
  const [uploading, setUploading] = useState(false)
  const [coverUploading, setCoverUploading] = useState(false)
  const [formData, setFormData] = useState(emptyTreasure)
  const [selectedTreasure, setSelectedTreasure] = useState(null)
  const [pendingDelete, setPendingDelete] = useState(null)
  const qrRef = useRef(null)

  const cancelEdit = () => {
    setShowForm(false)
    setEditingTreasure(null)
    setFormData(emptyTreasure)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    try {
      const lat = formData.lat === '' ? null : Number(formData.lat)
      const lng = formData.lng === '' ? null : Number(formData.lng)
      const payload = {
        name: formData.name,
        description: formData.description,
        markerId: formData.markerId,
        image: formData.image,
        landmarkImage: (formData.landmarkImages || [])[0] || formData.landmarkImage || '',
        landmarkImages: (formData.landmarkImages || []).filter(Boolean).slice(0, 3),
        modelUrl: formData.modelUrl,
        recognitionThreshold: Number(formData.recognitionThreshold),
        recognitionRadius: Number(formData.recognitionRadius) || 150,
        radius: Number(formData.radius) || 80,
        requireLocation: !!formData.requireLocation,
        rewardPoints: Number(formData.rewardPoints),
        refreshDays: Number(formData.refreshDays) || 0,
        difficulty: Number(formData.difficulty),
        sponsorMerchantId: formData.sponsorMerchantId || null,
        activityId: formData.activityId || null,
        storyFragment: formData.storyFragment
      }
      if (lat !== null && lng !== null && !Number.isNaN(lat) && !Number.isNaN(lng)) {
        payload.location = { lat, lng }
      }

      if (editingTreasure) {
        await api.treasures.update(editingTreasure._id, payload)
        show('宝藏已更新', 'success')
      } else {
        await api.treasures.create(payload)
        show('宝藏已创建', 'success')
      }
      cancelEdit()
      onChanged?.()
    } catch (err) {
      show(err.message, 'error')
    }
  }

  const handleEdit = async (treasure) => {
    try {
      const full = await api.treasures.get(treasure._id)
      setEditingTreasure(full)
      setFormData({
        name: full.name || '',
        description: full.description || '',
        markerId: full.markerId || '',
        image: full.image || '',
        landmarkImage: full.landmarkImage || '',
        landmarkImages:
          full.landmarkImages && full.landmarkImages.length > 0
            ? full.landmarkImages
            : full.landmarkImage
              ? [full.landmarkImage]
              : [],
        modelUrl: full.modelUrl || '',
        recognitionThreshold:
          typeof full.recognitionThreshold === 'number' ? full.recognitionThreshold : 0.72,
        recognitionRadius:
          typeof full.recognitionRadius === 'number' ? full.recognitionRadius : 150,
        lat: full.location && typeof full.location.lat === 'number' ? full.location.lat : '',
        lng: full.location && typeof full.location.lng === 'number' ? full.location.lng : '',
        radius: full.radius || 80,
        requireLocation: !!full.requireLocation,
        rewardPoints: full.rewardPoints || 10,
        refreshDays: typeof full.refreshDays === 'number' ? full.refreshDays : 30,
        difficulty: full.difficulty || 1,
        sponsorMerchantId: full.sponsorMerchantId ? String(full.sponsorMerchantId) : '',
        activityId: full.activityId ? String(full.activityId) : '',
        storyFragment: full.storyFragment || ''
      })
      setShowForm(true)
    } catch (err) {
      show('加载宝藏详情失败', 'error')
    }
  }

  // 使用应用内确认弹窗，避免移动端浏览器屏蔽 window.confirm 导致无法删除
  const handleDelete = async (treasure) => {
    try {
      await api.treasures.delete(treasure._id)
      show('已删除', 'success')
      setPendingDelete(null)
      onChanged?.()
    } catch (err) {
      show(err.message || '删除失败，请稍后重试', 'error')
    }
  }

  // 最多上传 3 张地标参考图（多角度提升真实地标识别率）
  const handleLandmarkFiles = async (e) => {
    const files = Array.from((e.target.files && e.target.files) || [])
    if (files.length === 0) return
    setUploading(true)
    try {
      const current = formData.landmarkImages || []
      const remain = Math.max(0, 3 - current.length)
      if (remain === 0) {
        show('最多上传 3 张参考图', 'error')
        return
      }
      const compressedList = []
      for (const file of files.slice(0, remain)) {
        compressedList.push(await compressImage(file, 640, 0.82))
      }
      const next = [...current, ...compressedList].slice(0, 3)
      setFormData((prev) => ({
        ...prev,
        landmarkImages: next,
        landmarkImage: next[0] || ''
      }))
      show('地标参考图已就绪', 'success')
    } catch (err) {
      show('图片处理失败', 'error')
    } finally {
      setUploading(false)
      e.target.value = ''
    }
  }

  const removeLandmarkImage = (index) => {
    const next = (formData.landmarkImages || []).filter((_, i) => i !== index)
    setFormData((prev) => ({
      ...prev,
      landmarkImages: next,
      landmarkImage: next[0] || ''
    }))
  }

  // 封面图：本地压缩为 DataURL，提交后由后端落盘为可访问 URL 写入 image
  const handleCoverFile = async (e) => {
    const file = (e.target.files && e.target.files[0]) || null
    if (!file) return
    setCoverUploading(true)
    try {
      const compressed = await compressImage(file, 1280, 0.82)
      setFormData((prev) => ({ ...prev, image: compressed }))
      show('封面图已就绪，保存后生效', 'success')
    } catch (err) {
      show('封面图处理失败', 'error')
    } finally {
      setCoverUploading(false)
      e.target.value = ''
    }
  }

  const downloadQRCode = (markerId) => {
    const canvas = qrRef.current?.querySelector('canvas')
    if (canvas) {
      const link = document.createElement('a')
      link.download = `${markerId}.png`
      link.href = canvas.toDataURL()
      link.click()
    }
  }

  // 编辑时表单内联渲染在被编辑的宝藏卡片下方，新增时渲染在列表顶部
  const formCard = (
    <div className="modal-backdrop" onClick={cancelEdit}>
      <div className="modal" onClick={(event) => event.stopPropagation()}>
      <h3 className="card-title">{editingTreasure ? '编辑宝藏' : '添加新宝藏'}</h3>
      <form onSubmit={handleSubmit}>
        <div className="input-group">
          <label>宝藏名称 *</label>
          <input
            type="text"
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            required
          />
        </div>
        <div className="input-group">
          <label>描述</label>
          <input
            type="text"
            value={formData.description}
            onChange={(e) => setFormData({ ...formData, description: e.target.value })}
          />
        </div>
        <div className="input-group">
          <label>MarkerID *</label>
          <div className="row gap-8">
            <input
              type="text"
              className="grow"
              value={formData.markerId}
              onChange={(e) => setFormData({ ...formData, markerId: e.target.value })}
              required
              placeholder="如 marker-library-001"
            />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() =>
                setFormData({ ...formData, markerId: createMarkerId() })
              }
            >
              自动生成
            </button>
          </div>
        </div>

        <div className="input-group">
          <label>赞助商户（开箱奖励页展示）</label>
          <select
            value={formData.sponsorMerchantId || ''}
            onChange={(e) =>
              setFormData({ ...formData, sponsorMerchantId: e.target.value })
            }
          >
            <option value="">不设置</option>
            {merchants.map((merchant) => (
              <option key={merchant._id} value={merchant._id}>
                {merchant.name}
              </option>
            ))}
          </select>
        </div>

        <div className="input-group">
          <label>归属活动（仅限时积分活动会产出活动积分）</label>
          <select
            value={formData.activityId || ''}
            onChange={(e) => setFormData({ ...formData, activityId: e.target.value })}
          >
            <option value="">不绑定活动</option>
            {activities.map((activity) => (
              <option key={activity._id} value={activity._id}>
                {activity.name}
              </option>
            ))}
          </select>
        </div>

        <div className="input-group">
          <label>地标参考图（最多 3 张，用于 AR 识别）</label>
          <div className="upload-box" style={{ alignItems: 'flex-start' }}>
            <div className="row gap-8">
              {(formData.landmarkImages || []).map((src, index) => (
                <div key={index} className="landmark-thumb-wrap">
                  <img className="upload-preview" src={src} alt={`参考图 ${index + 1}`} />
                  <button
                    type="button"
                    className="landmark-thumb-remove"
                    onClick={() => removeLandmarkImage(index)}
                    aria-label="删除参考图"
                  >
                    ×
                  </button>
                </div>
              ))}
              {(formData.landmarkImages || []).length === 0 && (
                <div
                  className="upload-preview"
                  style={{ display: 'grid', placeItems: 'center', color: 'var(--muted)' }}
                >
                  <Icon name="camera" size={22} />
                </div>
              )}
            </div>
            <div className="grow">
              <div className="upload-hint">
                上传该地标的清晰照片（建议正面与不同角度），最多 3 张，识别时取最高分。
              </div>
              <div className="row gap-8 mt-8">
                <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
                  <Icon name="upload" size={15} /> {uploading ? '处理中…' : '选择图片'}
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleLandmarkFiles}
                    style={{ display: 'none' }}
                    disabled={uploading || (formData.landmarkImages || []).length >= 3}
                  />
                </label>
                <span className="muted" style={{ fontSize: '12px' }}>
                  {(formData.landmarkImages || []).length}/3
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="input-group">
          <label>识别阈值：{Number(formData.recognitionThreshold).toFixed(2)}</label>
          <input
            className="range"
            type="range"
            min="0.5"
            max="0.95"
            step="0.01"
            value={formData.recognitionThreshold}
            onChange={(e) => setFormData({ ...formData, recognitionThreshold: e.target.value })}
          />
          <div className="upload-hint" style={{ marginTop: '6px' }}>
            阈值越高越严格（默认 0.72）。可通过“识别测试”辅助调整。
          </div>
        </div>

        <div className="input-group">
          <label>宝藏封面图（首页展示，选填）</label>
          <div className="upload-box" style={{ alignItems: 'flex-start' }}>
            {formData.image ? (
              <div className="landmark-thumb-wrap">
                <img className="upload-preview" src={formData.image} alt="封面预览" />
                <button
                  type="button"
                  className="landmark-thumb-remove"
                  onClick={() => setFormData((prev) => ({ ...prev, image: '' }))}
                  aria-label="删除封面图"
                >
                  ×
                </button>
              </div>
            ) : (
              <div
                className="upload-preview"
                style={{ display: 'grid', placeItems: 'center', color: 'var(--muted)' }}
              >
                <Icon name="camera" size={22} />
              </div>
            )}
            <div className="grow">
              <div className="upload-hint">上传后作为首页宝藏卡片封面。</div>
              <div className="row gap-8 mt-8">
                <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
                  <Icon name="upload" size={15} /> {coverUploading ? '处理中…' : '上传封面'}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleCoverFile}
                    style={{ display: 'none' }}
                    disabled={coverUploading}
                  />
                </label>
              </div>
            </div>
          </div>
        </div>

        <div className="input-group">
          <label>3D 模型 URL（GLB/GLTF，选填）</label>
          <input
            type="text"
            value={formData.modelUrl}
            onChange={(e) => setFormData({ ...formData, modelUrl: e.target.value })}
            placeholder="默认 /models/treasure-chest.glb，留空使用内置水晶"
          />
          <div className="upload-hint" style={{ marginTop: '6px' }}>
            识别成功后在 AR 画面中展示旋转的 3D 宝藏模型。
          </div>
        </div>

        <div className="field-row">
          <div className="input-group">
            <label>纬度</label>
            <input
              type="number"
              step="0.000001"
              value={formData.lat}
              onChange={(e) => setFormData({ ...formData, lat: e.target.value })}
              placeholder="如 39.9042"
            />
          </div>
          <div className="input-group">
            <label>经度</label>
            <input
              type="number"
              step="0.000001"
              value={formData.lng}
              onChange={(e) => setFormData({ ...formData, lng: e.target.value })}
              placeholder="如 116.4074"
            />
          </div>
        </div>

        {currentSchool?.amapKey && (
          <div className="input-group">
            <label>地图选点（点击地图回填经纬度）</label>
            <AMapPicker
              amapKey={currentSchool.amapKey}
              securityCode={currentSchool.amapSecurityCode}
              center={currentSchool.center}
              zoom={16}
              value={
                formData.lat !== '' && formData.lng !== ''
                  ? { lat: Number(formData.lat), lng: Number(formData.lng) }
                  : null
              }
              onChange={({ lat, lng }) => setFormData((prev) => ({ ...prev, lat, lng }))}
              height={220}
            />
          </div>
        )}

        <div className="input-group">
          <label>识别围栏半径（米）</label>
          <input
            type="number"
            min="20"
            max="1000"
            value={formData.recognitionRadius}
            onChange={(e) => setFormData({ ...formData, recognitionRadius: e.target.value })}
          />
          <div className="upload-hint" style={{ marginTop: '6px' }}>
            仅在该半径内的地标会参与 AR 识别，默认 150 米（与下方解锁定位半径不同）。
          </div>
        </div>

        <div className="field-row">
          <div className="input-group">
            <label>定位半径（米）</label>
            <input
              type="number"
              min="10"
              value={formData.radius}
              onChange={(e) => setFormData({ ...formData, radius: e.target.value })}
            />
          </div>
          <div className="input-group">
            <label>强制定位校验</label>
            <label className="switch">
              <input
                type="checkbox"
                checked={formData.requireLocation}
                onChange={(e) => setFormData({ ...formData, requireLocation: e.target.checked })}
              />
              <span>{formData.requireLocation ? '已开启' : '关闭'}</span>
            </label>
          </div>
        </div>

        <div className="field-row">
          <div className="input-group">
            <label>奖励积分</label>
            <input
              type="number"
              min="1"
              value={formData.rewardPoints}
              onChange={(e) => setFormData({ ...formData, rewardPoints: e.target.value })}
            />
          </div>
          <div className="input-group">
            <label>难度 (1-5)</label>
            <input
              type="number"
              min="1"
              max="5"
              value={formData.difficulty}
              onChange={(e) => setFormData({ ...formData, difficulty: e.target.value })}
            />
          </div>
          <div className="input-group">
            <label>刷新周期（天，0 永不刷新）</label>
            <input
              type="number"
              min="0"
              max="365"
              value={formData.refreshDays}
              onChange={(e) => setFormData({ ...formData, refreshDays: e.target.value })}
            />
          </div>
        </div>

        <div className="upload-hint" style={{ marginBottom: '12px' }}>
          超过刷新周期后该宝藏会重新锁定，同学可以再识别一次并再次获得积分；绑定限时活动的宝藏建议设为 0，避免活动期内重复刷分。
        </div>

        <div className="input-group">
          <label>故事碎片</label>
          <textarea
            className="textarea"
            value={formData.storyFragment}
            onChange={(e) => setFormData({ ...formData, storyFragment: e.target.value })}
            placeholder="解锁后展示的故事内容…"
          />
        </div>

        <div className="grid-2">
          <button type="button" className="btn btn-secondary" onClick={cancelEdit}>
            取消
          </button>
          <button type="submit" className="btn btn-success">
            {editingTreasure ? '保存修改' : '创建宝藏'}
          </button>
        </div>
      </form>
      </div>
    </div>
  )

  return (
    <>
      <div className="admin-head">
        <h3 style={{ fontSize: '16px' }}>宝藏管理</h3>
        <button
          className="btn btn-primary btn-sm"
          onClick={() => {
            setFormData({ ...emptyTreasure, markerId: createMarkerId() })
            setEditingTreasure(null)
            setShowForm(true)
          }}
        >
          <Icon name="plus" size={16} /> 添加
        </button>
      </div>

      {showForm && formCard}

      {loading ? (
        <Skeleton rows={3} />
      ) : treasures.length === 0 ? (
        <div className="card">
          <EmptyState icon="gift" title="暂无宝藏" text="点击上方按钮添加第一个宝藏点" />
        </div>
      ) : (
        treasures.map((treasure) => (
          <Fragment key={treasure._id}>
            <div className="admin-item">
              <div className="admin-item-head">
                <div className="grow">
                  <div style={{ fontWeight: 700, fontSize: '15px' }}>{treasure.name}</div>
                  <div className="muted" style={{ fontSize: '12.5px', marginTop: '4px' }}>
                    {treasure.description}
                  </div>
                  <div className="admin-meta">
                    难度 {treasure.difficulty} · +{treasure.rewardPoints} 积分 · Marker: {treasure.markerId}
                    {' · '}
                    {treasure.refreshDays > 0 ? `${treasure.refreshDays} 天刷新` : '不刷新'}
                    <br />
                    阈值 {treasure.recognitionThreshold ?? 0.72} · 识别围栏 {treasure.recognitionRadius || 150}m ·{' '}
                    半径 {treasure.radius || 80}m · {treasure.requireLocation ? '强制定位' : '不限定位'} · 3D{' '}
                    {treasure.modelUrl ? '自定义' : '内置'}
                  </div>
                </div>
                <div className="admin-item-actions">
                  <button className="btn btn-secondary btn-sm" onClick={() => setSelectedTreasure(treasure)}>
                    二维码
                  </button>
                  <button className="btn btn-secondary btn-sm" onClick={() => handleEdit(treasure)}>
                    编辑
                  </button>
                  <button className="btn btn-danger btn-sm" onClick={() => setPendingDelete(treasure)}>
                    删除
                  </button>
                </div>
              </div>
            </div>
          </Fragment>
        ))
      )}

      {selectedTreasure && (
        <div className="modal-backdrop" onClick={() => setSelectedTreasure(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3 style={{ fontSize: '17px' }}>{selectedTreasure.name}</h3>
              <button className="modal-close" onClick={() => setSelectedTreasure(null)} aria-label="关闭">
                <Icon name="close" size={18} />
              </button>
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'center',
                padding: '18px',
                background: '#fff',
                borderRadius: '14px',
                marginBottom: '14px'
              }}
            >
              <QRCodeCanvas value={selectedTreasure.markerId} size={200} level="H" includeMargin={false} />
            </div>
            <p className="muted text-center mb-16" style={{ fontSize: '12.5px' }}>
              MarkerID：{selectedTreasure.markerId}
              <br />
              可作为地标识别不可用时的扫码降级方案
            </p>
            <div ref={qrRef} style={{ display: 'none' }}>
              <QRCodeCanvas value={selectedTreasure.markerId} size={200} level="H" includeMargin={false} />
            </div>
            <div className="grid-2">
              <button className="btn btn-secondary" onClick={() => setSelectedTreasure(null)}>
                关闭
              </button>
              <button className="btn btn-primary" onClick={() => downloadQRCode(selectedTreasure.markerId)}>
                下载二维码
              </button>
            </div>
          </div>
        </div>
      )}
      {pendingDelete && (
        <div className="modal-backdrop" onClick={() => setPendingDelete(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3 style={{ fontSize: '17px' }}>删除宝藏</h3>
              <button
                className="modal-close"
                onClick={() => setPendingDelete(null)}
                aria-label="关闭"
              >
                <Icon name="close" size={18} />
              </button>
            </div>
            <p className="muted" style={{ fontSize: '13.5px', lineHeight: 1.6, marginBottom: '16px' }}>
              确定要删除「{pendingDelete.name}」吗？删除后该宝藏点及相关解锁记录将无法恢复。
            </p>
            <div className="grid-2">
              <button className="btn btn-secondary" onClick={() => setPendingDelete(null)}>
                取消
              </button>
              <button className="btn btn-danger" onClick={() => handleDelete(pendingDelete)}>
                确认删除
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

export default TreasurePanel
