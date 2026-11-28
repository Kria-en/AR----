import { useState } from 'react'
import { api } from '../../services/api'
import { useSchool } from '../../context/SchoolContext'
import Icon from '../Icon'
import { useToast } from '../Toast'

const TEMPLATE = {
  treasures: [
    {
      name: '图书馆前的宝箱',
      markerId: 'library-001',
      description: '图书馆正门旁的地标',
      image: '',
      landmarkImages: [],
      location: { lat: 39.9042, lng: 116.4074 },
      radius: 80,
      requireLocation: true,
      rewardPoints: 10,
      difficulty: 1
    }
  ],
  tasks: [
    {
      treasureMarkerId: 'library-001',
      type: 'quiz',
      question: '图书馆门前的雕像是什么动物？',
      options: ['狮子', '鸽子', '骏马', '老鹰'],
      answer: '狮子',
      rewardPoints: 5,
      difficulty: 1
    }
  ]
}

// 内容导入与跨校区复制
function ImportPanel({ isSuperAdmin = false }) {
  const { show } = useToast()
  const { schools, currentSchool } = useSchool()
  const [text, setText] = useState(JSON.stringify(TEMPLATE, null, 2))
  const [preview, setPreview] = useState(null)
  const [mode, setMode] = useState('upsert')
  const [busy, setBusy] = useState(false)
  const [sourceId, setSourceId] = useState('')
  const [targetId, setTargetId] = useState('')

  const parse = () => {
    try {
      const data = JSON.parse(text)
      return { ok: true, data }
    } catch (err) {
      show('JSON 解析失败：' + err.message, 'error')
      return { ok: false }
    }
  }

  const handleFile = async (e) => {
    const file = e.target.files && e.target.files[0]
    if (!file) return
    const content = await file.text()
    setText(content)
    setPreview(null)
    e.target.value = ''
  }

  const handlePreview = async () => {
    const parsed = parse()
    if (!parsed.ok) return
    setBusy(true)
    try {
      const result = await api.admin.importPreview(parsed.data)
      setPreview(result)
      show(result.ok ? '校验通过' : `发现 ${result.errors.length} 处问题`, result.ok ? 'success' : 'error')
    } catch (err) {
      show(err.message || '预览失败', 'error')
    } finally {
      setBusy(false)
    }
  }

  const handleImport = async () => {
    const parsed = parse()
    if (!parsed.ok) return
    setBusy(true)
    try {
      const result = await api.admin.importContent({ ...parsed.data, mode })
      show(
        `导入完成：新增 ${result.created.treasures} 宝藏 / ${result.created.tasks} 任务，更新 ${result.updated.treasures} / ${result.updated.tasks}`,
        'success'
      )
      if (result.failed.length > 0) {
        show(`有 ${result.failed.length} 条未导入，请检查预览结果`, 'info')
        setPreview({ ok: false, errors: result.failed.flatMap((f) => f.errors.map((e) => ({ ...e, index: f.index }))) })
      }
    } catch (err) {
      show(err.message || '导入失败', 'error')
    } finally {
      setBusy(false)
    }
  }

  const handleCopy = async () => {
    if (!sourceId || !targetId) {
      show('请选择源校区与目标校区', 'error')
      return
    }
    setBusy(true)
    try {
      const result = await api.admin.copyContent(sourceId, targetId)
      show(
        `复制完成：新增 ${result.treasures.created} 宝藏 / ${result.tasks.created} 任务，跳过 ${result.treasures.skipped} / ${result.tasks.skipped}`,
        'success'
      )
    } catch (err) {
      show(err.message || '复制失败', 'error')
    } finally {
      setBusy(false)
    }
  }

  const downloadTemplate = () => {
    const blob = new Blob([JSON.stringify(TEMPLATE, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'campus-content-template.json'
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <>
      <div className="admin-head">
        <h3 style={{ fontSize: '16px' }}>内容导入</h3>
        <button className="btn btn-secondary btn-sm" onClick={downloadTemplate}>
          <Icon name="download" size={15} /> 下载模板
        </button>
      </div>

      <div className="card">
        <div className="row gap-8 mb-8">
          <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
            <Icon name="upload" size={15} /> 选择 JSON 文件
            <input type="file" accept="application/json,.json" onChange={handleFile} style={{ display: 'none' }} />
          </label>
          <select value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="upsert">按 MarkerID 更新或新增</option>
            <option value="create">仅新增（已存在则跳过）</option>
          </select>
        </div>
        <textarea
          className="textarea"
          style={{ minHeight: '220px', fontFamily: 'monospace', fontSize: '12px' }}
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setPreview(null)
          }}
          spellCheck={false}
        />
        <div className="row gap-8 mt-12">
          <button className="btn btn-secondary" onClick={handlePreview} disabled={busy}>
            预览校验
          </button>
          <button className="btn btn-primary" onClick={handleImport} disabled={busy}>
            {busy ? '处理中…' : '确认导入'}
          </button>
        </div>
      </div>

      {preview && (
        <div className="card">
          <h3 className="card-title">校验结果</h3>
          {preview.errors.length === 0 ? (
            <p className="muted" style={{ fontSize: '13px' }}>全部通过，可以导入。</p>
          ) : (
            preview.errors.map((err, index) => (
              <div key={index} className="error" style={{ marginBottom: '6px', fontSize: '12.5px' }}>
                {err.index >= 0 ? `第 ${err.index + 1} 条 ` : ''}
                {err.field}：{err.message}
              </div>
            ))
          )}
        </div>
      )}

      {isSuperAdmin && (
        <div className="card">
          <h3 className="card-title">从其他校区复制内容</h3>
          <p className="upload-hint mb-16">
            将源校区的宝藏与任务复制到目标校区；已存在的 MarkerID 会自动跳过，冲突时追加 -copy 后缀。
          </p>
          <div className="field-row">
            <div className="input-group">
              <label>源校区</label>
              <select value={sourceId} onChange={(e) => setSourceId(e.target.value)}>
                <option value="">请选择</option>
                {schools.map((school) => (
                  <option key={school._id} value={school._id}>
                    {school.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="input-group">
              <label>目标校区</label>
              <select value={targetId} onChange={(e) => setTargetId(e.target.value)}>
                <option value="">请选择</option>
                {schools
                  .filter((school) => String(school._id) !== String(sourceId))
                  .map((school) => (
                    <option key={school._id} value={school._id}>
                      {school.name}
                      {currentSchool && String(school._id) === String(currentSchool._id) ? '（当前）' : ''}
                    </option>
                  ))}
              </select>
            </div>
          </div>
          <button className="btn btn-primary" onClick={handleCopy} disabled={busy}>
            开始复制
          </button>
        </div>
      )}
    </>
  )
}

export default ImportPanel
