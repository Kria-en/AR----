import { useState, useEffect, useRef } from 'react'
import { api } from '../services/api'
import { QRCodeCanvas } from 'qrcode.react'
import { LandmarkMatcher } from '../services/landmarkRecognizer'
import Icon from '../components/Icon'
import EmptyState from '../components/EmptyState'
import Skeleton from '../components/Skeleton'
import AdminAIPanel from '../components/AdminAIPanel'
import AMapPicker from '../components/AMapPicker'
import { useToast } from '../components/Toast'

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
  difficulty: 1,
  storyFragment: ''
}

const emptyTask = {
  treasure: '',
  type: 'quiz',
  question: '',
  options: ['', '', '', ''],
  answer: '',
  hint: '',
  rewardPoints: 5,
  difficulty: 1
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = src
  })
}

// 上传前压缩：限制最长边，降低体积
async function compressImage(file, max = 640, quality = 0.82) {
  const dataUrl = await fileToDataUrl(file)
  const img = await loadImageElement(dataUrl)
  const scale = Math.min(1, max / Math.max(img.width, img.height))
  const w = Math.max(1, Math.round(img.width * scale))
  const h = Math.max(1, Math.round(img.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  ctx.drawImage(img, 0, 0, w, h)
  return canvas.toDataURL('image/jpeg', quality)
}

function Admin() {
  const { show } = useToast()
  const [treasures, setTreasures] = useState([])
  const [tasks, setTasks] = useState([])
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState('treasures')
  const [showTreasureForm, setShowTreasureForm] = useState(false)
  const [showTaskForm, setShowTaskForm] = useState(false)
  const [editingTreasure, setEditingTreasure] = useState(null)
  const [editingTask, setEditingTask] = useState(null)
  const [selectedTreasure, setSelectedTreasure] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [treasureFormData, setTreasureFormData] = useState(emptyTreasure)
  const [taskFormData, setTaskFormData] = useState(emptyTask)
  const [testImage, setTestImage] = useState('')
  const [testResults, setTestResults] = useState([])
  const [testing, setTesting] = useState(false)
  const [campusConfig, setCampusConfig] = useState(null)
  const [campusForm, setCampusForm] = useState({
    name: '我的校园',
    lat: 39.908823,
    lng: 116.39747,
    zoom: 16,
    amapKey: '',
    amapSecurityCode: ''
  })
  const [savingCampus, setSavingCampus] = useState(false)
  const qrRef = useRef(null)

  useEffect(() => {
    loadData()
  }, [])

  const loadData = async () => {
    try {
      const [treasureData, taskData, config] = await Promise.all([
        api.treasures.list(),
        api.tasks.list(),
        api.campus.getConfig().catch(() => null)
      ])
      setTreasures(treasureData)
      setTasks(taskData)
      if (config) {
        setCampusConfig(config)
        setCampusForm({
          name: config.name || '我的校园',
          lat: config.center?.lat ?? 39.908823,
          lng: config.center?.lng ?? 116.39747,
          zoom: config.zoom || 16,
          amapKey: config.amapKey || '',
          amapSecurityCode: config.amapSecurityCode || ''
        })
      }
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  const handleTreasureSubmit = async (e) => {
    e.preventDefault()
    try {
      const lat = treasureFormData.lat === '' ? null : Number(treasureFormData.lat)
      const lng = treasureFormData.lng === '' ? null : Number(treasureFormData.lng)
      const payload = {
        name: treasureFormData.name,
        description: treasureFormData.description,
        markerId: treasureFormData.markerId,
        image: treasureFormData.image,
        landmarkImage:
          (treasureFormData.landmarkImages || [])[0] || treasureFormData.landmarkImage || '',
        landmarkImages: (treasureFormData.landmarkImages || []).filter(Boolean).slice(0, 3),
        modelUrl: treasureFormData.modelUrl,
        recognitionThreshold: Number(treasureFormData.recognitionThreshold),
        recognitionRadius: Number(treasureFormData.recognitionRadius) || 150,
        radius: Number(treasureFormData.radius) || 80,
        requireLocation: !!treasureFormData.requireLocation,
        rewardPoints: Number(treasureFormData.rewardPoints),
        difficulty: Number(treasureFormData.difficulty),
        storyFragment: treasureFormData.storyFragment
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
      cancelTreasureEdit()
      loadData()
    } catch (err) {
      show(err.message, 'error')
    }
  }

  const handleTaskSubmit = async (e) => {
    e.preventDefault()
    try {
      const taskData = {
        ...taskFormData,
        options: taskFormData.options.filter((opt) => opt.trim())
      }
      if (editingTask) {
        await api.tasks.update(editingTask._id, taskData)
        show('任务已更新', 'success')
      } else {
        await api.tasks.create(taskData)
        show('任务已创建', 'success')
      }
      cancelTaskEdit()
      loadData()
    } catch (err) {
      show(err.message, 'error')
    }
  }

  const handleCampusSubmit = async (e) => {
    e.preventDefault()
    const lat = Number(campusForm.lat)
    const lng = Number(campusForm.lng)
    const zoom = Number(campusForm.zoom)
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      show('请填写有效的中心纬度（-90 ~ 90）', 'error')
      return
    }
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
      show('请填写有效的中心经度（-180 ~ 180）', 'error')
      return
    }
    if (!Number.isFinite(zoom) || zoom < 3 || zoom > 20) {
      show('缩放级别需在 3-20 之间', 'error')
      return
    }
    setSavingCampus(true)
    try {
      const payload = {
        name: campusForm.name,
        center: { lat, lng },
        zoom,
        amapKey: campusForm.amapKey,
        amapSecurityCode: campusForm.amapSecurityCode
      }
      const res = await api.campus.updateConfig(payload)
      const config = res.config || payload
      setCampusConfig({ ...config, center: config.center || payload.center })
      show('校园设置已保存', 'success')
    } catch (err) {
      show(err.message || '保存失败', 'error')
    } finally {
      setSavingCampus(false)
    }
  }

  const handleTreasureEdit = async (treasure) => {
    try {
      const full = await api.treasures.get(treasure._id)
      setEditingTreasure(full)
      setTreasureFormData({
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
        difficulty: full.difficulty || 1,
        storyFragment: full.storyFragment || ''
      })
      setShowTreasureForm(true)
    } catch (err) {
      show('加载宝藏详情失败', 'error')
    }
  }

  const handleTaskEdit = (task) => {
    setEditingTask(task)
    setTaskFormData({
      treasure: task.treasure ? String(task.treasure._id || task.treasure) : '',
      type: task.type || 'quiz',
      question: task.question || '',
      options:
        task.options && task.options.length > 0
          ? [...task.options, ...Array(Math.max(0, 4 - task.options.length)).fill('')]
          : ['', '', '', ''],
      answer: task.answer || '',
      hint: task.hint || '',
      rewardPoints: task.rewardPoints || 5,
      difficulty: task.difficulty || 1
    })
    setShowTaskForm(true)
  }

  const handleTreasureDelete = async (treasureId) => {
    if (!confirm('确定要删除这个宝藏吗？')) return
    try {
      await api.treasures.delete(treasureId)
      show('已删除', 'success')
      loadData()
    } catch (err) {
      show(err.message, 'error')
    }
  }

  const handleTaskDelete = async (taskId) => {
    if (!confirm('确定要删除这个任务吗？')) return
    try {
      await api.tasks.delete(taskId)
      show('已删除', 'success')
      loadData()
    } catch (err) {
      show(err.message, 'error')
    }
  }

  const cancelTreasureEdit = () => {
    setShowTreasureForm(false)
    setEditingTreasure(null)
    setTreasureFormData(emptyTreasure)
  }

  const cancelTaskEdit = () => {
    setShowTaskForm(false)
    setEditingTask(null)
    setTaskFormData(emptyTask)
  }

  // 最多上传 3 张地标参考图（多角度提升真实地标识别率）
  const handleLandmarkFiles = async (e) => {
    const files = Array.from((e.target.files && e.target.files) || [])
    if (files.length === 0) return
    setUploading(true)
    try {
      const current = treasureFormData.landmarkImages || []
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
      setTreasureFormData((prev) => ({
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
    const next = (treasureFormData.landmarkImages || []).filter((_, i) => i !== index)
    setTreasureFormData((prev) => ({
      ...prev,
      landmarkImages: next,
      landmarkImage: next[0] || ''
    }))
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

  const getTreasureName = (treasureId) => {
    const treasure = treasures.find((t) => String(t._id) === String(treasureId))
    return treasure ? treasure.name : '未知宝藏'
  }

  const runRecognitionTest = async (e) => {
    const file = e.target.files && e.target.files[0]
    if (!file) return
    setTesting(true)
    setTestResults([])
    try {
      const compressed = await compressImage(file, 640, 0.85)
      setTestImage(compressed)

      const landmarks = await api.treasures.landmarks()
      const withImage = (landmarks || []).filter(
        (l) => (l.landmarkImages && l.landmarkImages.length > 0) || l.landmarkImage
      )
      if (withImage.length === 0) {
        show('没有可用地标参考图，请先为宝藏上传参考图', 'error')
        setTesting(false)
        return
      }

      const matcher = new LandmarkMatcher(withImage)
      await matcher.prepare()

      const img = await loadImageElement(compressed)
      const canvas = document.createElement('canvas')
      canvas.width = 224
      canvas.height = 224
      const ctx = canvas.getContext('2d')
      const side = Math.min(img.width, img.height)
      ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 224, 224)

      const result = await matcher.matchCanvas(canvas)
      matcher.dispose()
      setTestResults(result?.top3 || [])
    } catch (err) {
      show('识别测试失败', 'error')
    } finally {
      setTesting(false)
      e.target.value = ''
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1 className="page-title">后台管理</h1>
        <p className="page-sub">管理宝藏、任务与地标识别配置</p>
      </div>

      <div className="tabs">
        <button className={`tab ${activeTab === 'treasures' ? 'active' : ''}`} onClick={() => setActiveTab('treasures')}>
          宝藏
        </button>
        <button className={`tab ${activeTab === 'tasks' ? 'active' : ''}`} onClick={() => setActiveTab('tasks')}>
          任务
        </button>
        <button className={`tab ${activeTab === 'test' ? 'active' : ''}`} onClick={() => setActiveTab('test')}>
          识别测试
        </button>
        <button className={`tab ${activeTab === 'ai' ? 'active' : ''}`} onClick={() => setActiveTab('ai')}>
          AI 工坊
        </button>
        <button className={`tab ${activeTab === 'campus' ? 'active' : ''}`} onClick={() => setActiveTab('campus')}>
          校园设置
        </button>
      </div>

      {activeTab === 'treasures' && (
        <>
          <div className="admin-head">
            <h3 style={{ fontSize: '16px' }}>宝藏管理</h3>
            <button
              className="btn btn-primary btn-sm"
              onClick={() => {
                setTreasureFormData(emptyTreasure)
                setEditingTreasure(null)
                setShowTreasureForm(true)
              }}
            >
              <Icon name="plus" size={16} /> 添加
            </button>
          </div>

          {showTreasureForm && (
            <div className="card">
              <h3 className="card-title">{editingTreasure ? '编辑宝藏' : '添加新宝藏'}</h3>
              <form onSubmit={handleTreasureSubmit}>
                <div className="input-group">
                  <label>宝藏名称 *</label>
                  <input
                    type="text"
                    value={treasureFormData.name}
                    onChange={(e) => setTreasureFormData({ ...treasureFormData, name: e.target.value })}
                    required
                  />
                </div>
                <div className="input-group">
                  <label>描述</label>
                  <input
                    type="text"
                    value={treasureFormData.description}
                    onChange={(e) => setTreasureFormData({ ...treasureFormData, description: e.target.value })}
                  />
                </div>
                <div className="input-group">
                  <label>MarkerID *</label>
                  <input
                    type="text"
                    value={treasureFormData.markerId}
                    onChange={(e) => setTreasureFormData({ ...treasureFormData, markerId: e.target.value })}
                    required
                    placeholder="如 marker-library-001"
                  />
                </div>

                <div className="input-group">
                  <label>地标参考图（最多 3 张，用于 AR 识别）</label>
                  <div className="upload-box" style={{ alignItems: 'flex-start' }}>
                    <div className="row gap-8">
                      {(treasureFormData.landmarkImages || []).map((src, index) => (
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
                      {(treasureFormData.landmarkImages || []).length === 0 && (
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
                            disabled={uploading || (treasureFormData.landmarkImages || []).length >= 3}
                          />
                        </label>
                        <span className="muted" style={{ fontSize: '12px' }}>
                          {(treasureFormData.landmarkImages || []).length}/3
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="input-group">
                  <label>识别阈值：{Number(treasureFormData.recognitionThreshold).toFixed(2)}</label>
                  <input
                    className="range"
                    type="range"
                    min="0.5"
                    max="0.95"
                    step="0.01"
                    value={treasureFormData.recognitionThreshold}
                    onChange={(e) =>
                      setTreasureFormData({ ...treasureFormData, recognitionThreshold: e.target.value })
                    }
                  />
                  <div className="upload-hint" style={{ marginTop: '6px' }}>
                    阈值越高越严格（默认 0.72）。可通过“识别测试”辅助调整。
                  </div>
                </div>

                <div className="input-group">
                  <label>宝藏照片 URL（展示用，选填）</label>
                  <input
                    type="text"
                    value={treasureFormData.image}
                    onChange={(e) => setTreasureFormData({ ...treasureFormData, image: e.target.value })}
                    placeholder="https://..."
                  />
                </div>

                <div className="input-group">
                  <label>3D 模型 URL（GLB/GLTF，选填）</label>
                  <input
                    type="text"
                    value={treasureFormData.modelUrl}
                    onChange={(e) => setTreasureFormData({ ...treasureFormData, modelUrl: e.target.value })}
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
                      value={treasureFormData.lat}
                      onChange={(e) => setTreasureFormData({ ...treasureFormData, lat: e.target.value })}
                      placeholder="如 39.9042"
                    />
                  </div>
                  <div className="input-group">
                    <label>经度</label>
                    <input
                      type="number"
                      step="0.000001"
                      value={treasureFormData.lng}
                      onChange={(e) => setTreasureFormData({ ...treasureFormData, lng: e.target.value })}
                      placeholder="如 116.4074"
                    />
                  </div>
                </div>

                {campusConfig?.amapKey && (
                  <div className="input-group">
                    <label>地图选点（点击地图回填经纬度）</label>
                    <AMapPicker
                      amapKey={campusConfig.amapKey}
                      securityCode={campusConfig.amapSecurityCode}
                      center={campusConfig.center}
                      zoom={16}
                      value={
                        treasureFormData.lat !== '' && treasureFormData.lng !== ''
                          ? { lat: Number(treasureFormData.lat), lng: Number(treasureFormData.lng) }
                          : null
                      }
                      onChange={({ lat, lng }) =>
                        setTreasureFormData((prev) => ({ ...prev, lat, lng }))
                      }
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
                    value={treasureFormData.recognitionRadius}
                    onChange={(e) =>
                      setTreasureFormData({ ...treasureFormData, recognitionRadius: e.target.value })
                    }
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
                      value={treasureFormData.radius}
                      onChange={(e) => setTreasureFormData({ ...treasureFormData, radius: e.target.value })}
                    />
                  </div>
                  <div className="input-group">
                    <label>强制定位校验</label>
                    <label className="switch">
                      <input
                        type="checkbox"
                        checked={treasureFormData.requireLocation}
                        onChange={(e) =>
                          setTreasureFormData({ ...treasureFormData, requireLocation: e.target.checked })
                        }
                      />
                      <span>{treasureFormData.requireLocation ? '已开启' : '关闭'}</span>
                    </label>
                  </div>
                </div>

                <div className="field-row">
                  <div className="input-group">
                    <label>奖励积分</label>
                    <input
                      type="number"
                      min="1"
                      value={treasureFormData.rewardPoints}
                      onChange={(e) => setTreasureFormData({ ...treasureFormData, rewardPoints: e.target.value })}
                    />
                  </div>
                  <div className="input-group">
                    <label>难度 (1-5)</label>
                    <input
                      type="number"
                      min="1"
                      max="5"
                      value={treasureFormData.difficulty}
                      onChange={(e) => setTreasureFormData({ ...treasureFormData, difficulty: e.target.value })}
                    />
                  </div>
                </div>

                <div className="input-group">
                  <label>故事碎片</label>
                  <textarea
                    className="textarea"
                    value={treasureFormData.storyFragment}
                    onChange={(e) =>
                      setTreasureFormData({ ...treasureFormData, storyFragment: e.target.value })
                    }
                    placeholder="解锁后展示的故事内容…"
                  />
                </div>

                <div className="grid-2">
                  <button type="button" className="btn btn-secondary" onClick={cancelTreasureEdit}>
                    取消
                  </button>
                  <button type="submit" className="btn btn-success">
                    {editingTreasure ? '保存修改' : '创建宝藏'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {loading ? (
            <Skeleton rows={3} />
          ) : treasures.length === 0 ? (
            <div className="card">
              <EmptyState icon="gift" title="暂无宝藏" text="点击上方按钮添加第一个宝藏点" />
            </div>
          ) : (
            treasures.map((treasure) => (
              <div key={treasure._id} className="admin-item">
                <div className="admin-item-head">
                  <div className="grow">
                    <div style={{ fontWeight: 700, fontSize: '15px' }}>{treasure.name}</div>
                    <div className="muted" style={{ fontSize: '12.5px', marginTop: '4px' }}>
                      {treasure.description}
                    </div>
                    <div className="admin-meta">
                      难度 {treasure.difficulty} · +{treasure.rewardPoints} 积分 · Marker: {treasure.markerId}
                      <br />
                      阈值 {treasure.recognitionThreshold ?? 0.72} · 识别围栏 {treasure.recognitionRadius || 150}m · 半径 {treasure.radius || 80}m ·{' '}
                      {treasure.requireLocation ? '强制定位' : '不限定位'} · 3D{' '}
                      {treasure.modelUrl ? '自定义' : '内置'}
                    </div>
                  </div>
                  <div className="admin-item-actions">
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => setSelectedTreasure(treasure)}
                    >
                      二维码
                    </button>
                    <button className="btn btn-secondary btn-sm" onClick={() => handleTreasureEdit(treasure)}>
                      编辑
                    </button>
                    <button className="btn btn-danger btn-sm" onClick={() => handleTreasureDelete(treasure._id)}>
                      删除
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </>
      )}

      {activeTab === 'tasks' && (
        <>
          <div className="admin-head">
            <h3 style={{ fontSize: '16px' }}>任务管理</h3>
            <button
              className="btn btn-primary btn-sm"
              onClick={() => {
                setTaskFormData(emptyTask)
                setEditingTask(null)
                setShowTaskForm(true)
              }}
            >
              <Icon name="plus" size={16} /> 添加
            </button>
          </div>

          {showTaskForm && (
            <div className="card">
              <h3 className="card-title">{editingTask ? '编辑任务' : '添加新任务'}</h3>
              <form onSubmit={handleTaskSubmit}>
                <div className="input-group">
                  <label>关联宝藏 *</label>
                  <select
                    value={taskFormData.treasure}
                    onChange={(e) => setTaskFormData({ ...taskFormData, treasure: e.target.value })}
                    required
                  >
                    <option value="">请选择宝藏</option>
                    {treasures.map((t) => (
                      <option key={t._id} value={t._id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="input-group">
                  <label>任务类型</label>
                  <select
                    value={taskFormData.type}
                    onChange={(e) => setTaskFormData({ ...taskFormData, type: e.target.value })}
                  >
                    <option value="quiz">选择题</option>
                    <option value="puzzle">填空题</option>
                    <option value="spot">发现题</option>
                  </select>
                </div>
                <div className="input-group">
                  <label>题目内容 *</label>
                  <textarea
                    className="textarea"
                    value={taskFormData.question}
                    onChange={(e) => setTaskFormData({ ...taskFormData, question: e.target.value })}
                    required
                    placeholder="输入题目内容…"
                  />
                </div>
                <div className="input-group">
                  <label>选项（选择题填写）</label>
                  {taskFormData.options.map((opt, index) => (
                    <input
                      key={index}
                      className="input"
                      type="text"
                      value={opt}
                      onChange={(e) => {
                        const newOptions = [...taskFormData.options]
                        newOptions[index] = e.target.value
                        setTaskFormData({ ...taskFormData, options: newOptions })
                      }}
                      placeholder={`选项 ${index + 1}`}
                      style={{ marginBottom: '8px' }}
                    />
                  ))}
                </div>
                <div className="input-group">
                  <label>正确答案 *</label>
                  <input
                    type="text"
                    value={taskFormData.answer}
                    onChange={(e) => setTaskFormData({ ...taskFormData, answer: e.target.value })}
                    required
                    placeholder="输入正确答案"
                  />
                </div>
                <div className="input-group">
                  <label>提示</label>
                  <input
                    type="text"
                    value={taskFormData.hint}
                    onChange={(e) => setTaskFormData({ ...taskFormData, hint: e.target.value })}
                    placeholder="可选"
                  />
                </div>
                <div className="field-row">
                  <div className="input-group">
                    <label>奖励积分</label>
                    <input
                      type="number"
                      min="1"
                      value={taskFormData.rewardPoints}
                      onChange={(e) => setTaskFormData({ ...taskFormData, rewardPoints: e.target.value })}
                    />
                  </div>
                  <div className="input-group">
                    <label>难度 (1-5)</label>
                    <input
                      type="number"
                      min="1"
                      max="5"
                      value={taskFormData.difficulty}
                      onChange={(e) => setTaskFormData({ ...taskFormData, difficulty: e.target.value })}
                    />
                  </div>
                </div>
                <div className="grid-2">
                  <button type="button" className="btn btn-secondary" onClick={cancelTaskEdit}>
                    取消
                  </button>
                  <button type="submit" className="btn btn-success">
                    {editingTask ? '保存修改' : '创建任务'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {loading ? (
            <Skeleton rows={3} />
          ) : tasks.length === 0 ? (
            <div className="card">
              <EmptyState icon="list" title="暂无任务" text="点击上方按钮添加任务" />
            </div>
          ) : (
            tasks.map((task) => (
              <div key={task._id} className="admin-item">
                <div className="admin-item-head">
                  <div className="grow">
                    <div style={{ fontWeight: 700, fontSize: '14.5px' }}>
                      {task.question?.substring(0, 40)}
                      {task.question?.length > 40 ? '…' : ''}
                    </div>
                    <div className="admin-meta">
                      关联：{getTreasureName(task.treasure)} · {task.type === 'quiz' ? '选择题' : task.type === 'puzzle' ? '填空题' : '发现题'} · +
                      {task.rewardPoints} 积分 · 难度 {task.difficulty}
                    </div>
                  </div>
                  <div className="admin-item-actions">
                    <button className="btn btn-secondary btn-sm" onClick={() => handleTaskEdit(task)}>
                      编辑
                    </button>
                    <button className="btn btn-danger btn-sm" onClick={() => handleTaskDelete(task._id)}>
                      删除
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </>
      )}

      {activeTab === 'campus' && (
        <div className="card">
          <h3 className="card-title">
            <Icon name="map" size={17} /> 校园地图设置
          </h3>
          <p className="upload-hint mb-16">
            保存后所有用户的地图页都会使用该校园中心与高德 Key。坐标系为高德 GCJ-02，可直接在地图上点击选点。
          </p>
          <form onSubmit={handleCampusSubmit}>
            <div className="input-group">
              <label>校园名称</label>
              <input
                type="text"
                value={campusForm.name}
                onChange={(e) => setCampusForm({ ...campusForm, name: e.target.value })}
                placeholder="如 XX大学东校区"
              />
            </div>

            <div className="field-row">
              <div className="input-group">
                <label>中心纬度</label>
                <input
                  type="number"
                  step="0.000001"
                  value={campusForm.lat}
                  onChange={(e) => setCampusForm({ ...campusForm, lat: e.target.value })}
                />
              </div>
              <div className="input-group">
                <label>中心经度</label>
                <input
                  type="number"
                  step="0.000001"
                  value={campusForm.lng}
                  onChange={(e) => setCampusForm({ ...campusForm, lng: e.target.value })}
                />
              </div>
            </div>

            <div className="input-group">
              <label>缩放级别：{campusForm.zoom}</label>
              <input
                className="range"
                type="range"
                min="3"
                max="20"
                step="1"
                value={campusForm.zoom}
                onChange={(e) => setCampusForm({ ...campusForm, zoom: e.target.value })}
              />
            </div>

            {campusForm.amapKey ? (
              <div className="input-group">
                <label>地图选点（点击设置校园中心）</label>
                <AMapPicker
                  amapKey={campusForm.amapKey}
                  securityCode={campusForm.amapSecurityCode}
                  center={{ lat: Number(campusForm.lat), lng: Number(campusForm.lng) }}
                  zoom={Number(campusForm.zoom) || 16}
                  value={{ lat: Number(campusForm.lat), lng: Number(campusForm.lng) }}
                  onChange={({ lat, lng }) => setCampusForm((prev) => ({ ...prev, lat, lng }))}
                  height={260}
                />
                <div className="upload-hint" style={{ marginTop: '6px' }}>
                  修改中心后点击下方保存生效。
                </div>
              </div>
            ) : (
              <div className="upload-hint mb-16">
                填写高德 Key 并保存后，这里会显示地图选点。
              </div>
            )}

            <div className="input-group">
              <label>高德 Web 端 Key</label>
              <input
                type="text"
                value={campusForm.amapKey}
                onChange={(e) => setCampusForm({ ...campusForm, amapKey: e.target.value })}
                placeholder="在高德开放平台申请的 Web 端 JS API Key"
              />
              <div className="upload-hint" style={{ marginTop: '6px' }}>
                申请时需把 localhost 与部署域名加入 Key 的域名白名单。
              </div>
            </div>

            <div className="input-group">
              <label>安全密钥 securityJsCode</label>
              <input
                type="text"
                value={campusForm.amapSecurityCode}
                onChange={(e) => setCampusForm({ ...campusForm, amapSecurityCode: e.target.value })}
                placeholder="JS API 2.0 需要配置的安全密钥"
              />
            </div>

            <button className="btn btn-success" type="submit" disabled={savingCampus}>
              {savingCampus ? '保存中…' : '保存设置'}
            </button>
          </form>
        </div>
      )}

      {activeTab === 'ai' && <AdminAIPanel onApplied={loadData} />}

      {activeTab === 'test' && (
        <div className="card">
          <h3 className="card-title">
            <Icon name="target" size={17} /> 地标识别测试
          </h3>
          <p className="upload-hint mb-16">
            上传一张地标照片，系统会对所有已配置参考图的宝藏打分并排序，帮助你判断识别阈值是否合适。
          </p>

          <div className="upload-box mb-16">
            {testImage ? (
              <img className="upload-preview" src={testImage} alt="测试图" />
            ) : (
              <div className="upload-preview" style={{ display: 'grid', placeItems: 'center', color: 'var(--muted)' }}>
                <Icon name="camera" size={22} />
              </div>
            )}
            <div className="grow">
              <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
                <Icon name="upload" size={15} /> {testing ? '识别中…' : '选择测试图片'}
                <input
                  type="file"
                  accept="image/*"
                  onChange={runRecognitionTest}
                  style={{ display: 'none' }}
                  disabled={testing}
                />
              </label>
            </div>
          </div>

          {testing && (
            <div className="row gap-8 muted" style={{ fontSize: '13px' }}>
              <div className="spinner" style={{ width: 18, height: 18, borderWidth: 2 }} /> 正在计算相似度…
            </div>
          )}

          {testResults.length > 0 && (
            <div className="test-result">
              <div className="muted" style={{ fontSize: '12px', marginBottom: '8px' }}>
                识别结果（Top 3）
              </div>
              {testResults.map((r, i) => {
                const pct = Math.round(r.score * 100)
                const threshold = r.treasure?.threshold ?? 0.72
                const pass = r.score >= threshold
                return (
                  <div key={r.id || i} className="test-row">
                    <span style={{ width: '88px', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {r.name}
                    </span>
                    <span className="candidate-bar">
                      <i style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
                    </span>
                    <span style={{ fontVariantNumeric: 'tabular-nums' }}>{pct}%</span>
                    <span className={`badge ${pass ? 'badge-success' : 'badge-muted'}`}>
                      {pass ? '命中' : `阈值 ${Math.round(threshold * 100)}%`}
                    </span>
                  </div>
                )
              })}
            </div>
          )}
        </div>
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
    </div>
  )
}

export default Admin
