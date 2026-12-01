import { useEffect, useState } from 'react'
import { api } from '../../services/api'
import Icon from '../Icon'
import { useToast } from '../Toast'

const emptyForm = {
  id: '',
  title: '',
  summary: '',
  order: 0,
  treasureIds: [],
  storyIntro: '',
  storyOutro: '',
  requiredChapterId: '',
  coverImage: '',
  isActive: true
}

// 后台：剧情章节编辑，按顺序串联宝藏
function ChapterPanel({ treasures = [] }) {
  const { show } = useToast()
  const [list, setList] = useState([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState(emptyForm)
  const [showForm, setShowForm] = useState(false)
  const [saving, setSaving] = useState(false)

  const load = async () => {
    try {
      const data = await api.chapters.manage()
      setList(Array.isArray(data) ? data : [])
    } catch (err) {
      show(err.message || '加载章节失败', 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const startCreate = () => {
    setForm({ ...emptyForm, order: list.length })
    setShowForm(true)
  }

  const startEdit = (chapter) => {
    setForm({
      id: chapter._id,
      title: chapter.title || '',
      summary: chapter.summary || '',
      order: chapter.order || 0,
      treasureIds: (chapter.treasureIds || []).map(String),
      storyIntro: chapter.storyIntro || '',
      storyOutro: chapter.storyOutro || '',
      requiredChapterId: chapter.requiredChapterId ? String(chapter.requiredChapterId) : '',
      coverImage: chapter.coverImage || '',
      isActive: chapter.isActive !== false
    })
    setShowForm(true)
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    const payload = {
      title: form.title,
      summary: form.summary,
      order: Number(form.order),
      treasureIds: form.treasureIds,
      storyIntro: form.storyIntro,
      storyOutro: form.storyOutro,
      requiredChapterId: form.requiredChapterId || null,
      coverImage: form.coverImage,
      isActive: form.isActive
    }
    setSaving(true)
    try {
      if (form.id) {
        await api.chapters.update(form.id, payload)
        show('章节已更新', 'success')
      } else {
        await api.chapters.create(payload)
        show('章节已创建', 'success')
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

  const handleDelete = async (id) => {
    if (!window.confirm('确定删除该章节吗？后续章节的前置依赖会被解除。')) return
    try {
      await api.chapters.remove(id)
      show('已删除', 'success')
      await load()
    } catch (err) {
      show(err.message || '删除失败', 'error')
    }
  }

  return (
    <>
      <div className="admin-head">
        <h3 style={{ fontSize: '16px' }}>剧情章节</h3>
        <button className="btn btn-primary btn-sm" onClick={startCreate}>
          <Icon name="plus" size={16} /> 新建章节
        </button>
      </div>

      {showForm && (
        <div className="modal-backdrop" onClick={() => setShowForm(false)}>
          <div className="modal" onClick={(event) => event.stopPropagation()}>
          <h3 className="card-title">{form.id ? '编辑章节' : '新建章节'}</h3>
          <form onSubmit={handleSubmit}>
            <div className="field-row">
              <div className="input-group">
                <label>章节标题 *</label>
                <input
                  type="text"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  required
                  maxLength={60}
                  placeholder="如 第一章 · 百年校门"
                />
              </div>
              <div className="input-group">
                <label>顺序（越小越靠前）</label>
                <input
                  type="number"
                  min="0"
                  max="999"
                  value={form.order}
                  onChange={(e) => setForm({ ...form, order: e.target.value })}
                />
              </div>
            </div>
            <div className="input-group">
              <label>章节简介</label>
              <input
                type="text"
                value={form.summary}
                onChange={(e) => setForm({ ...form, summary: e.target.value })}
                maxLength={200}
              />
            </div>
            <div className="input-group">
              <label>包含宝藏（按需多选）</label>
              <select
                multiple
                size={Math.min(6, Math.max(3, treasures.length))}
                value={form.treasureIds}
                onChange={(e) =>
                  setForm({
                    ...form,
                    treasureIds: Array.from(e.target.selectedOptions).map((option) => option.value)
                  })
                }
              >
                {treasures.map((treasure) => (
                  <option key={treasure._id} value={treasure._id}>
                    {treasure.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field-row">
              <div className="input-group">
                <label>前置章节</label>
                <select
                  value={form.requiredChapterId}
                  onChange={(e) => setForm({ ...form, requiredChapterId: e.target.value })}
                >
                  <option value="">无（默认解锁）</option>
                  {list
                    .filter((chapter) => chapter._id !== form.id)
                    .map((chapter) => (
                      <option key={chapter._id} value={chapter._id}>
                        {chapter.title}
                      </option>
                    ))}
                </select>
              </div>
              <div className="input-group">
                <label>状态</label>
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={form.isActive}
                    onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                  />
                  <span>{form.isActive ? '启用' : '停用'}</span>
                </label>
              </div>
            </div>
            <div className="input-group">
              <label>章节开场剧情</label>
              <textarea
                rows={3}
                value={form.storyIntro}
                onChange={(e) => setForm({ ...form, storyIntro: e.target.value })}
                maxLength={1000}
              />
            </div>
            <div className="input-group">
              <label>章节结局剧情</label>
              <textarea
                rows={3}
                value={form.storyOutro}
                onChange={(e) => setForm({ ...form, storyOutro: e.target.value })}
                maxLength={1000}
              />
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
      ) : list.length === 0 ? (
        <div className="card">
          <p className="muted" style={{ fontSize: '13px' }}>
            当前校区还没有剧情章节。
          </p>
        </div>
      ) : (
        list.map((chapter) => (
          <div key={chapter._id} className="admin-item">
            <div className="admin-item-head">
              <div className="grow">
                <div style={{ fontWeight: 700, fontSize: '15px' }}>
                  #{chapter.order} {chapter.title}
                  {chapter.isActive === false && (
                    <span className="badge badge-muted" style={{ marginLeft: 8 }}>
                      已停用
                    </span>
                  )}
                </div>
                <div className="admin-meta">
                  {chapter.treasureIds?.length || 0} 个宝藏
                  {chapter.requiredChapterId ? ' · 有前置章节' : ''}
                  {chapter.summary ? ` · ${chapter.summary}` : ''}
                </div>
              </div>
              <div className="admin-item-actions">
                <button className="btn btn-secondary btn-sm" onClick={() => startEdit(chapter)}>
                  编辑
                </button>
                <button className="btn btn-danger btn-sm" onClick={() => handleDelete(chapter._id)}>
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

export default ChapterPanel
