import { useEffect, useMemo, useState } from 'react'
import { api } from '../services/api'
import { saveUser } from '../services/authStorage'
import { applySkin } from '../services/skins'
import Icon from '../components/Icon'
import Skeleton from '../components/Skeleton'
import { useToast } from '../components/Toast'
import '../styles/skins.css'

const FILTERS = [
  { key: 'all', label: '全部' },
  { key: 'festival', label: '圣诞限定' },
  { key: 'classic', label: '经典' },
  { key: 'owned', label: '已拥有' }
]

// 舞台样机：舞台配色取所选皮肤自己的调色板，不受当前主题影响
function stageVars(skin) {
  const p = skin.preview || {}
  return {
    '--stage-base': p.base || '#ece4d2',
    '--stage-panel': p.panel || '#f7f2e4',
    '--stage-primary': p.primary || '#8f6a24',
    '--stage-accent': p.accent || '#4c7a50',
    '--stage-text': p.text || '#241f16'
  }
}

function statusText(skin) {
  if (skin.active) return '使用中'
  if (skin.owned) return '已拥有'
  if (skin.cost > 0) return `${skin.cost} 积分`
  return '免费领取'
}

// 皮肤中心：选皮肤 → 预览 → 积分兑换 → 立即启用
function SkinCenter({ user, setUser }) {
  const { show } = useToast()
  const [skins, setSkins] = useState([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('all')
  const [selectedId, setSelectedId] = useState(user.activeSkin || 'default')
  const [pending, setPending] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    api.skins
      .list()
      .then((data) => {
        if (!active) return
        setSkins(Array.isArray(data.skins) ? data.skins : [])
        if (data.activeSkin) setSelectedId(data.activeSkin)
      })
      .catch((err) => {
        if (active) show(err.message || '皮肤列表加载失败', 'error')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [show])

  const visibleSkins = useMemo(() => {
    if (filter === 'owned') return skins.filter((skin) => skin.owned)
    if (filter === 'all') return skins
    return skins.filter((skin) => skin.series === filter)
  }, [skins, filter])

  const selected = useMemo(
    () => skins.find((skin) => skin.id === selectedId) || skins[0] || null,
    [skins, selectedId]
  )

  const syncUser = (next) => {
    if (!next) return
    saveUser(next)
    if (setUser) setUser(next)
  }

  // 启用皮肤：接口成功后写本地缓存并立即切换主题
  const enableSkin = async (skin) => {
    if (!skin || busy) return
    setBusy(true)
    try {
      const result = await api.skins.apply(skin.id)
      applySkin(skin.id)
      syncUser(result.user ? { ...user, ...result.user } : { ...user, activeSkin: skin.id })
      setSkins((prev) => prev.map((row) => ({ ...row, active: row.id === skin.id })))
      show(`已启用「${skin.name}」`, 'success')
    } catch (err) {
      show(err.message || '启用皮肤失败', 'error')
    } finally {
      setBusy(false)
    }
  }

  // 兑换：接口内原子扣分，重复点击不会重复扣；成功后自动启用
  const unlockSkin = async (skin) => {
    if (!skin || busy) return
    setBusy(true)
    try {
      const result = await api.skins.unlock(skin.id)
      const applied = await api.skins.apply(skin.id)
      applySkin(skin.id)
      syncUser(applied.user ? { ...user, ...applied.user } : { ...user, points: result.points })
      setSkins((prev) =>
        prev.map((row) => {
          if (row.id !== skin.id) return { ...row, active: false }
          return { ...row, owned: true, active: true }
        })
      )
      setPending(null)
      show(
        result.alreadyOwned
          ? `已经拥有「${skin.name}」，已为你启用`
          : `已兑换并启用「${skin.name}」`,
        'success'
      )
    } catch (err) {
      show(err.message || '兑换皮肤失败', 'error')
    } finally {
      setBusy(false)
    }
  }

  const handlePrimary = () => {
    if (!selected || busy) return
    if (selected.active) return
    if (selected.owned) {
      enableSkin(selected)
      return
    }
    setPending(selected)
  }

  const points = Number(user.points) || 0
  const snowVisible = Boolean(selected && selected.series === 'festival')

  return (
    <div className="page skin-page">
      {snowVisible && (
        <div className="skin-snow" aria-hidden="true">
          {Array.from({ length: 14 }).map((_, index) => (
            <span
              key={index}
              style={{
                left: `${(index * 7.3 + 4) % 96}%`,
                animationDelay: `${(index % 7) * 1.1}s`
              }}
            />
          ))}
        </div>
      )}

      <div className="page-head">
        <div className="eyebrow">个性装扮</div>
        <h1 className="page-title">皮肤中心</h1>
        <p className="page-sub">圣诞限定上架中，用寻宝积分把界面换成节日的样子</p>
      </div>

      {loading ? (
        <Skeleton rows={3} />
      ) : !selected ? (
        <div className="card">
          <p className="muted" style={{ fontSize: '13px', margin: 0 }}>
            暂无可用皮肤，请稍后刷新重试。
          </p>
        </div>
      ) : (
        <>
          <div className="skin-stage" style={stageVars(selected)}>
            <div className="skin-stage-glow" aria-hidden="true" />
            <div className="skin-phone" aria-hidden="true">
              <div className="skin-phone-bar">
                <i />
                <b />
              </div>
              <div className="skin-phone-title">我的</div>
              <div className="skin-phone-card">
                <span className="skin-phone-avatar" />
                <div className="skin-phone-lines">
                  <span className="skin-phone-line" />
                  <span className="skin-phone-line short" />
                </div>
              </div>
              <div className="skin-phone-card">
                <span className="skin-phone-dot" />
                <div className="skin-phone-lines">
                  <span className="skin-phone-line" />
                  <span className="skin-phone-line short" />
                </div>
              </div>
              <div className="skin-phone-btn">开始寻宝</div>
              <div className="skin-phone-nav">
                <i className="on" />
                <i />
                <i />
                <i />
              </div>
            </div>

            <div className="skin-stage-meta">
              <div className="skin-stage-name">
                {selected.name}
                {selected.limited && <span className="skin-stage-tag">圣诞限定</span>}
              </div>
              <p className="skin-stage-desc">{selected.description}</p>
              <div className="skin-stage-swatches" aria-hidden="true">
                <i style={{ background: selected.preview?.base }} />
                <i style={{ background: selected.preview?.panel }} />
                <i style={{ background: selected.preview?.primary }} />
                <i style={{ background: selected.preview?.accent }} />
              </div>
              <div className="skin-stage-foot">
                <button
                  type="button"
                  className={`btn btn-sm ${
                    selected.active ? 'btn-secondary' : 'btn-primary'
                  }`}
                  disabled={busy || selected.active}
                  onClick={handlePrimary}
                >
                  {selected.active
                    ? '当前使用中'
                    : busy
                      ? '处理中…'
                      : selected.owned
                        ? '使用该皮肤'
                        : selected.cost > 0
                          ? `兑换 · ${selected.cost} 积分`
                          : '免费领取'}
                </button>
                <span className="skin-stage-price">
                  我的积分 <strong>{points}</strong>
                </span>
              </div>
            </div>
          </div>

          <div className="scroll-block">
            <div className="skin-filters">
              {FILTERS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={`skin-chip${filter === item.key ? ' active' : ''}`}
                  onClick={() => setFilter(item.key)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {visibleSkins.length === 0 ? (
            <div className="card">
              <p className="muted" style={{ fontSize: '13px', margin: 0 }}>
                {filter === 'owned' ? '还没有兑换过皮肤，挑一款喜欢的吧。' : '该分类暂无可选皮肤。'}
              </p>
            </div>
          ) : (
            <div className="skin-grid">
              {visibleSkins.map((skin) => (
                <button
                  key={skin.id}
                  type="button"
                  className={`skin-card${skin.id === selected.id ? ' selected' : ''}`}
                  onClick={() => setSelectedId(skin.id)}
                  aria-pressed={skin.id === selected.id}
                >
                  <div
                    className="skin-thumb"
                    style={{ background: skin.preview?.base || 'var(--bg)' }}
                  >
                    <div
                      className="skin-thumb-card"
                      style={{ background: skin.preview?.panel || 'var(--bg-elev)' }}
                    >
                      <span
                        className="skin-thumb-avatar"
                        style={{ background: skin.preview?.primary }}
                      />
                      <span className="skin-thumb-lines">
                        <span
                          className="skin-thumb-line"
                          style={{ background: skin.preview?.text, opacity: 0.55 }}
                        />
                        <span
                          className="skin-thumb-line short"
                          style={{ background: skin.preview?.text, opacity: 0.3 }}
                        />
                      </span>
                    </div>
                    <div className="row between">
                      <span
                        className="skin-thumb-pill"
                        style={{ background: skin.preview?.primary }}
                      />
                      <span
                        className="skin-thumb-dot"
                        style={{ background: skin.preview?.accent }}
                      />
                    </div>
                    {skin.active && <span className="skin-thumb-flag">使用中</span>}
                    {!skin.owned && (
                      <span className="skin-thumb-lock" aria-hidden="true">
                        <Icon name="lock" size={12} />
                      </span>
                    )}
                  </div>
                  <div className="skin-card-body">
                    <div className="skin-card-name">{skin.name}</div>
                    <div className="skin-card-meta">
                      {skin.cost > 0 && !skin.owned ? (
                        <span className="is-cost">{statusText(skin)}</span>
                      ) : skin.free && !skin.owned ? (
                        <span className="is-free">免费领取</span>
                      ) : (
                        <span>{statusText(skin)}</span>
                      )}
                      {skin.limited && <span>· 限定</span>}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}

          <p className="skin-note">
            皮肤只改变界面配色，不影响功能与数据；兑换后永久拥有，可随时在皮肤中心切换回其他皮肤。
          </p>
        </>
      )}

      {pending && (
        <div className="modal-backdrop" onClick={() => !busy && setPending(null)}>
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <div className="modal-head">
              <h3 style={{ fontSize: '17px' }}>兑换皮肤</h3>
              <button
                type="button"
                className="modal-close"
                onClick={() => setPending(null)}
                aria-label="关闭"
                disabled={busy}
              >
                <Icon name="close" size={18} />
              </button>
            </div>
            <div className="skin-stage" style={{ ...stageVars(pending), margin: 0 }}>
              <div className="skin-stage-glow" aria-hidden="true" />
              <div className="skin-phone" aria-hidden="true">
                <div className="skin-phone-bar">
                  <i />
                  <b />
                </div>
                <div className="skin-phone-title">我的</div>
                <div className="skin-phone-card">
                  <span className="skin-phone-avatar" />
                  <div className="skin-phone-lines">
                    <span className="skin-phone-line" />
                    <span className="skin-phone-line short" />
                  </div>
                </div>
                <div className="skin-phone-btn">开始寻宝</div>
              </div>
              <div className="skin-stage-meta">
                <div className="skin-stage-name">{pending.name}</div>
                <p className="skin-stage-desc">{pending.description}</p>
                <div className="skin-stage-price" style={{ marginTop: '10px' }}>
                  需要 <strong>{pending.cost}</strong> 积分 · 当前 <strong>{points}</strong> 积分
                </div>
                {points < pending.cost && (
                  <p style={{ color: 'var(--danger)', fontSize: '12.5px', marginTop: '8px' }}>
                    积分不足，去寻宝或做任务再赚一些吧。
                  </p>
                )}
              </div>
            </div>
            <div className="grid-2" style={{ marginTop: '16px' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setPending(null)}
                disabled={busy}
              >
                取消
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => unlockSkin(pending)}
                disabled={busy || points < pending.cost}
              >
                {busy ? '兑换中…' : '确认兑换'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default SkinCenter
