import { useEffect, useState } from 'react'
import { api } from '../../services/api'
import { compressImage } from '../../utils/image'
import { useSchool } from '../../context/SchoolContext'
import Icon from '../Icon'
import { useToast } from '../Toast'

const pad = (n) => String(n).padStart(2, '0')

function toInputValue(date) {
  const d = new Date(date)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function defaultForm() {
  const start = new Date()
  const end = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
  return {
    id: '',
    name: '',
    description: '',
    type: 'solo',
    // 积分类型：normal 普通积分（计入总积分）；limited 限时积分（活动内有效）
    pointMode: 'normal',
    bannerText: '',
    themeColor: '#f5b544',
    coverImage: '',
    startAt: toInputValue(start),
    endAt: toInputValue(end),
    rewardMultiplier: 2,
    bonusPoints: 0,
    scope: 'all',
    treasureIds: [],
    maxRewardsPerUser: 0,
    audience: 'all',
    checkinEnabled: false,
    checkinPoints: 0,
    teamSize: 0,
    raceDuration: 0,
    notify: false,
    isActive: true
  }
}

// 活动配置：时间窗 + 积分倍率
function ActivityPanel() {
  const { show } = useToast()
  const { currentSchool } = useSchool()
  const [list, setList] = useState([])
  const [treasures, setTreasures] = useState([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState(defaultForm)
  const [showForm, setShowForm] = useState(false)
  const [saving, setSaving] = useState(false)
  const [coverUploading, setCoverUploading] = useState(false)
  const schoolKey = currentSchool ? currentSchool._id : ''

  const load = async () => {
    try {
      const [data, treasureList] = await Promise.all([api.activities.list(), api.treasures.list()])
      setList(Array.isArray(data) ? data : [])
      setTreasures(Array.isArray(treasureList) ? treasureList : [])
    } catch (err) {
      show(err.message || '加载活动失败', 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    setLoading(true)
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolKey])

  const startCreate = () => {
    setForm(defaultForm())
    setShowForm(true)
  }

  const startEdit = (activity) => {
    setForm({
      id: activity._id,
      name: activity.name || '',
      description: activity.description || '',
      type: ['solo', 'team', 'race'].includes(activity.type) ? activity.type : 'solo',
      pointMode: activity.pointMode === 'limited' ? 'limited' : 'normal',
      bannerText: activity.bannerText || '',
      themeColor: activity.themeColor || '#f5b544',
      coverImage: activity.coverImage || '',
      startAt: toInputValue(activity.startAt),
      endAt: toInputValue(activity.endAt),
      rewardMultiplier: activity.rewardMultiplier || 1,
      bonusPoints: activity.bonusPoints || 0,
      scope: activity.scope === 'treasures' ? 'treasures' : 'all',
      treasureIds: (activity.treasureIds || []).map(String),
      maxRewardsPerUser: activity.maxRewardsPerUser || 0,
      audience: activity.audience === 'new' ? 'new' : 'all',
      checkinEnabled: Boolean(activity.checkinEnabled),
      checkinPoints: activity.checkinPoints || 0,
      teamSize: activity.teamSize || 0,
      raceDuration: activity.raceDuration || 0,
      notify: false,
      isActive: activity.isActive !== false
    })
    setShowForm(true)
  }

  // 封面图直接本地上传：压缩后随表单提交，后端会上传到对象存储
  const handleCoverFile = async (event) => {
    const file = (event.target.files && event.target.files[0]) || null
    if (!file) return
    setCoverUploading(true)
    try {
      const compressed = await compressImage(file, 1280, 0.82)
      setForm((prev) => ({ ...prev, coverImage: compressed }))
      show('封面已就绪，保存后生效', 'success')
    } catch (err) {
      show('图片处理失败，请换一张试试', 'error')
    } finally {
      setCoverUploading(false)
      event.target.value = ''
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    const payload = {
      name: form.name,
      description: form.description,
      type: form.type,
      pointMode: form.pointMode,
      bannerText: form.bannerText,
      themeColor: form.themeColor,
      coverImage: form.coverImage,
      startAt: new Date(form.startAt).toISOString(),
      endAt: new Date(form.endAt).toISOString(),
      rewardMultiplier: Number(form.rewardMultiplier),
      bonusPoints: Number(form.bonusPoints),
      scope: form.scope,
      treasureIds: form.scope === 'treasures' ? form.treasureIds : [],
      maxRewardsPerUser: Number(form.maxRewardsPerUser),
      audience: form.audience,
      checkinEnabled: form.checkinEnabled,
      checkinPoints: Number(form.checkinPoints),
      teamSize: Number(form.teamSize),
      raceDuration: Number(form.raceDuration),
      notify: !form.id && Boolean(form.notify),
      isActive: form.isActive
    }
    setSaving(true)
    try {
      if (form.id) {
        await api.activities.update(form.id, payload)
        show('活动已更新', 'success')
      } else {
        await api.activities.create(payload)
        show('活动已创建', 'success')
      }
      setShowForm(false)
      setForm(defaultForm())
      await load()
    } catch (err) {
      show(err.message || '保存失败', 'error')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (id) => {
    if (!confirm('确定要删除该活动吗？')) return
    try {
      await api.activities.delete(id)
      show('已删除', 'success')
      await load()
    } catch (err) {
      show(err.message || '删除失败', 'error')
    }
  }

  return (
    <>
      <div className="admin-head">
        <h3 style={{ fontSize: '16px' }}>活动配置</h3>
        <button className="btn btn-primary btn-sm" onClick={startCreate}>
          <Icon name="plus" size={16} /> 新建活动
        </button>
      </div>

      {showForm && (
        <div className="modal-backdrop" onClick={() => setShowForm(false)}>
          <div className="modal" onClick={(event) => event.stopPropagation()}>
          <h3 className="card-title">{form.id ? '编辑活动' : '新建活动'}</h3>
          <form onSubmit={handleSubmit}>
            <div className="input-group">
              <label>活动名称 *</label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
                placeholder="如 周末寻宝双倍积分"
              />
            </div>
            <div className="input-group">
              <label>活动说明</label>
              <input
                type="text"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>
            <div className="field-row">
              <div className="input-group">
                <label>首页横幅文案</label>
                <input
                  type="text"
                  value={form.bannerText}
                  onChange={(e) => setForm({ ...form, bannerText: e.target.value })}
                  placeholder="留空则显示活动说明"
                />
              </div>
              <div className="input-group">
                <label>活动封面图</label>
                {form.coverImage ? (
                  <div className="row gap-8" style={{ alignItems: 'center' }}>
                    <img
                      src={form.coverImage}
                      alt="活动封面"
                      style={{ width: 96, height: 64, objectFit: 'cover', borderRadius: 8 }}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setForm((prev) => ({ ...prev, coverImage: '' }))}
                    >
                      移除
                    </button>
                  </div>
                ) : (
                  <div className="muted" style={{ fontSize: '12px' }}>
                    未上传时使用默认封面
                  </div>
                )}
                <label className="btn btn-secondary btn-sm" style={{ marginTop: 8 }}>
                  <Icon name="upload" size={15} />
                  {coverUploading ? '处理中…' : '上传图片'}
                  <input
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    disabled={coverUploading}
                    onChange={handleCoverFile}
                  />
                </label>
              </div>
              <div className="input-group">
                <label>主题色</label>
                <input
                  type="color"
                  value={form.themeColor}
                  onChange={(e) => setForm({ ...form, themeColor: e.target.value })}
                  style={{ height: '42px', padding: '4px' }}
                />
              </div>
            </div>
            <div className="field-row">
              <div className="input-group">
                <label>活动类型</label>
                <select
                  value={form.type}
                  onChange={(e) => setForm({ ...form, type: e.target.value })}
                >
                  <option value="solo">普通积分活动</option>
                  <option value="team">多人组队寻宝</option>
                  <option value="race">限时实时竞赛</option>
                </select>
              </div>
              <div className="input-group">
                <label>参与人群</label>
                <select
                  value={form.audience}
                  onChange={(e) => setForm({ ...form, audience: e.target.value })}
                >
                  <option value="all">所有用户</option>
                  <option value="new">仅新用户（未解锁/未答题）</option>
                </select>
              </div>
            </div>
            <div className="field-row">
              <div className="input-group">
                <label>积分类型</label>
                <select
                  value={form.pointMode}
                  onChange={(e) => setForm({ ...form, pointMode: e.target.value })}
                >
                  <option value="normal">普通积分（计入用户总积分）</option>
                  <option value="limited">限时积分（活动结束后失效）</option>
                </select>
                <div className="upload-hint" style={{ marginTop: '6px' }}>
                  寻宝周等常规活动用普通积分；只有需要单独记账、活动结束即清零的活动才选限时积分。
                </div>
              </div>
            </div>
            <div className="field-row">
              <div className="input-group">
                <label>开始时间</label>
                <input
                  type="datetime-local"
                  value={form.startAt}
                  onChange={(e) => setForm({ ...form, startAt: e.target.value })}
                  required
                />
              </div>
              <div className="input-group">
                <label>结束时间</label>
                <input
                  type="datetime-local"
                  value={form.endAt}
                  onChange={(e) => setForm({ ...form, endAt: e.target.value })}
                  required
                />
              </div>
            </div>
            <div className="field-row">
              <div className="input-group">
                <label>积分倍率（1-5）</label>
                <input
                  type="number"
                  min="1"
                  max="5"
                  step="0.5"
                  value={form.rewardMultiplier}
                  onChange={(e) => setForm({ ...form, rewardMultiplier: e.target.value })}
                />
              </div>
              <div className="input-group">
                <label>额外固定积分（0-200）</label>
                <input
                  type="number"
                  min="0"
                  max="200"
                  value={form.bonusPoints}
                  onChange={(e) => setForm({ ...form, bonusPoints: e.target.value })}
                />
              </div>
            </div>
            <div className="field-row">
              <div className="input-group">
                <label>奖励适用范围</label>
                <select
                  value={form.scope}
                  onChange={(e) => setForm({ ...form, scope: e.target.value })}
                >
                  <option value="all">全部宝藏</option>
                  <option value="treasures">仅指定宝藏</option>
                </select>
              </div>
              <div className="input-group">
                <label>每人最多奖励次数（0 不限）</label>
                <input
                  type="number"
                  min="0"
                  max="999"
                  value={form.maxRewardsPerUser}
                  onChange={(e) => setForm({ ...form, maxRewardsPerUser: e.target.value })}
                />
              </div>
            </div>
            {form.scope === 'treasures' && (
              <div className="input-group">
                <label>
                  适用宝藏（已选 {form.treasureIds.length} / {treasures.length}）
                </label>
                {treasures.length === 0 ? (
                  <p className="muted" style={{ fontSize: '12.5px' }}>
                    本校还没有宝藏，先去「宝藏管理」创建后再来勾选
                  </p>
                ) : (
                  <>
                    <div className="treasure-checks">
                      {treasures.map((treasure) => {
                        const value = String(treasure._id)
                        const checked = form.treasureIds.includes(value)
                        return (
                          <label
                            key={treasure._id}
                            className={`check-item ${checked ? 'checked' : ''}`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setForm((prev) => ({
                                  ...prev,
                                  treasureIds: checked
                                    ? prev.treasureIds.filter((item) => item !== value)
                                    : [...prev.treasureIds, value]
                                }))
                              }
                            />
                            <span>{treasure.name}</span>
                          </label>
                        )
                      })}
                    </div>
                    <div className="treasure-checks-foot">
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            treasureIds:
                              prev.treasureIds.length === treasures.length
                                ? []
                                : treasures.map((treasure) => String(treasure._id))
                          }))
                        }
                      >
                        {form.treasureIds.length === treasures.length ? '清空全部' : '全选'}
                      </button>
                      <span>竞赛的赛场打卡点也取这里的宝藏</span>
                    </div>
                  </>
                )}
              </div>
            )}
            <div className="field-row">
              <div className="input-group">
                <label>每日签到</label>
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={form.checkinEnabled}
                    onChange={(e) => setForm({ ...form, checkinEnabled: e.target.checked })}
                  />
                  <span>{form.checkinEnabled ? '开启' : '关闭'}</span>
                </label>
              </div>
              <div className="input-group">
                <label>签到积分（0-100）</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={form.checkinPoints}
                  onChange={(e) => setForm({ ...form, checkinPoints: e.target.value })}
                  disabled={!form.checkinEnabled}
                />
              </div>
            </div>
            <div className="field-row">
              {(form.type === 'team' || form.type === 'race') && (
                <div className="input-group">
                  <label>队伍人数上限（0 不限）</label>
                  <input
                    type="number"
                    min="0"
                    max="20"
                    value={form.teamSize}
                    onChange={(e) => setForm({ ...form, teamSize: e.target.value })}
                  />
                </div>
              )}
              {form.type === 'race' && (
                <div className="input-group">
                  <label>竞赛时长（分钟，0 用活动时间）</label>
                  <input
                    type="number"
                    min="0"
                    max="180"
                    value={form.raceDuration}
                    onChange={(e) => setForm({ ...form, raceDuration: e.target.value })}
                  />
                </div>
              )}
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
              {!form.id && (
                <div className="input-group">
                  <label>同步通知</label>
                  <label className="switch">
                    <input
                      type="checkbox"
                      checked={form.notify}
                      onChange={(e) => setForm({ ...form, notify: e.target.checked })}
                    />
                    <span>{form.notify ? '发布站内通知' : '不通知'}</span>
                  </label>
                </div>
              )}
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
          <p className="muted" style={{ fontSize: '13px' }}>当前校区还没有活动。</p>
        </div>
      ) : (
        list.map((activity) => {
          const now = Date.now()
          const running = new Date(activity.startAt).getTime() <= now && now <= new Date(activity.endAt).getTime()
          return (
            <div key={activity._id} className="admin-item">
              <div className="admin-item-head">
                <div className="grow">
                  <div style={{ fontWeight: 700, fontSize: '15px' }}>
                    {activity.name}
                    {running && activity.isActive && (
                      <span className="badge badge-success" style={{ marginLeft: 8 }}>进行中</span>
                    )}
                    {!activity.isActive && (
                      <span className="badge badge-muted" style={{ marginLeft: 8 }}>已停用</span>
                    )}
                  </div>
                  <div className="admin-meta">
                    {activity.type === 'race' ? '竞赛' : activity.type === 'team' ? '组队' : '积分'} ·{' '}
                    {activity.pointMode === 'limited' ? '限时积分' : '普通积分'} · 倍率 x
                    {activity.rewardMultiplier}
                    {activity.bonusPoints > 0 ? ` +${activity.bonusPoints}` : ''} ·{' '}
                    {activity.scope === 'treasures'
                      ? `指定 ${activity.treasureIds?.length || 0} 个宝藏`
                      : '全部宝藏'}
                    {activity.maxRewardsPerUser > 0
                      ? ` · 每人限 ${activity.maxRewardsPerUser} 次`
                      : ''}
                    {activity.checkinEnabled ? ` · 签到 +${activity.checkinPoints}` : ''}
                    {activity.type === 'team' && activity.teamSize > 0
                      ? ` · 队伍上限 ${activity.teamSize}`
                      : ''}
                    <br />
                    {new Date(activity.startAt).toLocaleString()} ~{' '}
                    {new Date(activity.endAt).toLocaleString()}
                    {activity.description ? ` · ${activity.description}` : ''}
                  </div>
                </div>
                <div className="admin-item-actions">
                  <button className="btn btn-secondary btn-sm" onClick={() => startEdit(activity)}>
                    编辑
                  </button>
                  <button className="btn btn-danger btn-sm" onClick={() => handleDelete(activity._id)}>
                    删除
                  </button>
                </div>
              </div>
            </div>
          )
        })
      )}
    </>
  )
}

export default ActivityPanel
