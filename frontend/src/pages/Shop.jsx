import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { QRCodeCanvas } from 'qrcode.react'
import { api } from '../services/api'
import { getToken } from '../services/authStorage'
import { wgs84ToGcj02 } from '../services/coord'
import { isAdminUser } from '../services/roles'
import Icon from '../components/Icon'
import Skeleton from '../components/Skeleton'
import EmptyState from '../components/EmptyState'
import { useToast } from '../components/Toast'

const STATUS_TEXT = {
  pending: '待核销',
  fulfilled: '已核销',
  rejected: '已驳回'
}

const CATEGORIES = [
  { key: 'all', label: '全部' },
  { key: 'merch', label: '文创周边' },
  { key: 'coupon', label: '优惠券' },
  { key: 'food', label: '美食饮品' },
  { key: 'service', label: '校园服务' },
  { key: 'virtual', label: '虚拟权益' }
]

function formatCode(code) {
  const value = String(code || '').toUpperCase()
  return value.length === 8 ? `${value.slice(0, 4)}-${value.slice(4)}` : value
}

function formatDate(value) {
  if (!value) return ''
  return new Date(value).toLocaleDateString()
}

function formatDateTime(value) {
  if (!value) return ''
  return new Date(value).toLocaleString('zh-CN', { hour12: false })
}

// 上次看到的兑换状态快照：用于进入商城时提示「已核销 / 已驳回」的变化
const SEEN_KEY = 'shop_redemption_seen_v1'

function readSeen() {
  try {
    const raw = localStorage.getItem(SEEN_KEY)
    return raw ? JSON.parse(raw) : null
  } catch (err) {
    return null
  }
}

function writeSeen(rows) {
  try {
    const snapshot = {}
    rows.forEach((row) => {
      snapshot[row._id] = row.status
    })
    localStorage.setItem(SEEN_KEY, JSON.stringify(snapshot))
  } catch (err) {
    // 隐私模式下不写快照，只是不再提示变化
  }
}

// 兑换前取当前定位：浏览器 GPS 为 WGS-84，转成 GCJ-02 后由后端判断是否在当前校区
function currentCampusCoords() {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('当前浏览器不支持定位，无法确认是否在校区范围内'))
      return
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
          reject(new Error('未能获取当前位置，请开启定位后重试'))
          return
        }
        resolve(wgs84ToGcj02(latitude, longitude))
      },
      () => reject(new Error('定位失败，请允许浏览器定位并确保身处校区内')),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30 * 1000 }
    )
  })
}

// 积分商城：商户专区 + 分类浏览 + 商品兑换 + 兑换码/二维码
function Shop({ user, refreshUser }) {
  const { show } = useToast()
  const navigate = useNavigate()
  // 游客可以逛商城，兑换时再登录并回跳
  const goLogin = () => navigate(`/login?redirect=${encodeURIComponent('/shop')}`)
  const [items, setItems] = useState([])
  const [redemptions, setRedemptions] = useState([])
  const [merchants, setMerchants] = useState([])
  // 限定皮肤：在商城里做曝光入口，兑换与启用统一在皮肤中心完成
  const [skins, setSkins] = useState([])
  const [category, setCategory] = useState('all')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [pendingItem, setPendingItem] = useState(null)
  const [redeemResult, setRedeemResult] = useState(null)
  const [expanded, setExpanded] = useState('')
  const [statusChanges, setStatusChanges] = useState([])
  const [activityBalances, setActivityBalances] = useState([])

  const load = async () => {
    try {
      const [itemList, records, merchantList, skinList] = await Promise.all([
        api.shop.items(),
        // 游客不请求个人兑换记录
        getToken() ? api.shop.myRedemptions().catch(() => []) : Promise.resolve([]),
        api.merchants.list(),
        api.skins.list().catch(() => null)
      ])
      setItems(Array.isArray(itemList) ? itemList : [])
      // 限时奖励所在活动的积分余额：活动结束后后端返回 0
      const limitedIds = Array.from(
        new Set(
          (Array.isArray(itemList) ? itemList : [])
            .map((item) => (item.activityId ? String(item.activityId) : ''))
            .filter(Boolean)
        )
      )
      if (getToken() && limitedIds.length > 0) {
        const balances = await Promise.all(
          limitedIds.map((id) => api.activities.myPoints(id).catch(() => null))
        )
        setActivityBalances(balances.filter(Boolean))
      } else {
        setActivityBalances([])
      }
      const rows = Array.isArray(records) ? records : []
      setRedemptions(rows)
      // 与上次看到的状态对比：商户核销或管理员驳回后，用户下次进商城能立刻看到变化
      const seen = readSeen()
      if (seen) {
        const changes = rows
          .filter((row) => seen[row._id] && seen[row._id] !== row.status)
          .map((row) => ({
            id: row._id,
            name: row.itemName || '兑换商品',
            status: row.status
          }))
        setStatusChanges(changes)
      }
      if (rows.length > 0) writeSeen(rows)
      setMerchants(Array.isArray(merchantList) ? merchantList : [])
      setSkins(
        skinList && Array.isArray(skinList.skins)
          ? skinList.skins.filter((skin) => skin.series === 'festival')
          : []
      )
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

  const counts = useMemo(() => {
    const map = { all: items.length }
    items.forEach((item) => {
      const key = item.category || 'merch'
      map[key] = (map[key] || 0) + 1
    })
    return map
  }, [items])

  const visibleItems = useMemo(
    () => (category === 'all' ? items : items.filter((item) => (item.category || 'merch') === category)),
    [items, category]
  )

  const handleRedeem = async () => {
    const item = pendingItem
    if (!item || busy) return
    setBusy(item._id)
    try {
      // 兑换要求定位在当前校区，先取定位再提交，拿不到定位直接提示
      const coords = await currentCampusCoords()
      const result = await api.shop.redeem(item._id, coords)
      setPendingItem(null)
      setRedeemResult(result.redemption)
      show(
        result.paidWith === 'activity'
          ? `兑换成功，剩余限时积分 ${result.activityPointsBalance ?? 0}`
          : `兑换成功，剩余 ${result.points} 积分`,
        'success'
      )
      await Promise.all([load(), refreshUser ? refreshUser() : null])
    } catch (err) {
      show(err.message || '兑换失败', 'error')
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1 className="page-title">积分商城</h1>
        <p className="page-sub">用寻宝积分兑换校园限定奖品与商户优惠</p>
      </div>

      <div className="card shop-balance">
        <div>
          <div className="muted" style={{ fontSize: '12px' }}>
            {user ? '可用积分' : '游客浏览'}
          </div>
          <div className="shop-balance-value">{user ? user.points || 0 : '--'}</div>
          {user && activityBalances.filter((row) => row.isLive).length > 0 && (
            <div className="muted" style={{ fontSize: '11.5px', marginTop: '4px' }}>
              {activityBalances
                .filter((row) => row.isLive)
                .map((row) => `${row.name || '限时活动'}积分 ${row.points}`)
                .join(' · ')}
            </div>
          )}
          {!user && (
            <div className="muted" style={{ fontSize: '11.5px', marginTop: '2px' }}>
              登录后查看积分并兑换
            </div>
          )}
        </div>
        <div className="shop-earn">
          <Link to="/ar" className="btn btn-secondary btn-sm">
            <Icon name="scan" size={15} /> 去寻宝
          </Link>
          <Link to="/tasks" className="btn btn-secondary btn-sm">
            <Icon name="target" size={15} /> 做任务
          </Link>
          {user && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => navigate('/profile?points=1')}
            >
              <Icon name="list" size={15} /> 积分明细
            </button>
          )}
          {isAdminUser(user) && (
            <Link to="/verify" className="btn btn-success btn-sm">
              <Icon name="scan" size={15} /> 核销台
            </Link>
          )}
        </div>
      </div>

      {!loading && skins.length > 0 && (
        <div className="shop-skins">
          <div className="row between" style={{ margin: '16px 0 8px' }}>
            <h3 style={{ fontSize: '16px' }}>圣诞限定皮肤</h3>
            <Link to="/skins" className="muted" style={{ fontSize: '12px' }}>
              皮肤中心 <Icon name="chevron" size={12} />
            </Link>
          </div>
          <div className="shop-skin-strip">
            {skins.map((skin) => (
              <Link key={skin.id} to="/skins" className="shop-skin-mini">
                <div
                  className="shop-skin-mini-thumb"
                  style={{ background: skin.preview?.base || 'var(--bg-elev)' }}
                >
                  <span
                    className="skin-thumb-line"
                    style={{ background: skin.preview?.text, opacity: 0.45 }}
                  />
                  <div className="row between">
                    <span
                      className="skin-thumb-pill"
                      style={{ background: skin.preview?.primary }}
                    />
                    <span
                      style={{
                        width: '14px',
                        height: '14px',
                        borderRadius: '50%',
                        background: skin.preview?.accent
                      }}
                    />
                  </div>
                </div>
                <div className="shop-skin-mini-name">
                  {skin.name}
                  <span className="shop-skin-mini-cost">
                    {skin.owned ? '已拥有' : skin.cost > 0 ? `${skin.cost} 积分` : '免费领取'}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      {!loading && merchants.length > 0 && (
        <>
          <div className="row between" style={{ margin: '16px 0 8px' }}>
            <h3 style={{ fontSize: '16px' }}>校园商户</h3>
            <span className="muted" style={{ fontSize: '12px' }}>
              {merchants.length} 家合作商户
            </span>
          </div>
          <div className="scroll-block">
            <div className="merchant-strip">
              {merchants.map((merchant) => (
                <Link key={merchant._id} to={`/merchants/${merchant._id}`} className="merchant-card">
                  <div className="merchant-logo">
                    {merchant.logo ? (
                      <img src={merchant.logo} alt={merchant.name} loading="lazy" />
                    ) : (
                      <span>{merchant.name.slice(0, 1)}</span>
                    )}
                  </div>
                  <div className="merchant-info">
                    <div className="merchant-name">{merchant.name}</div>
                    <div className="merchant-meta">
                      {merchant.offerCount > 0 ? `${merchant.offerCount} 个兑换` : '进店看看'}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </>
      )}

      {!loading && (
        <div className="scroll-block shop-cats-block">
          <div className="shop-cats">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.key}
                type="button"
                className={`shop-cat${category === cat.key ? ' active' : ''}`}
                onClick={() => setCategory(cat.key)}
              >
                {cat.label}
                <span className="shop-cat-count">{counts[cat.key] || 0}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {loading ? (
        <Skeleton rows={4} />
      ) : visibleItems.length === 0 ? (
        <div className="card">
          <EmptyState
            icon="gift"
            title={items.length === 0 ? '商城暂无商品' : '该分类暂无商品'}
            text={items.length === 0 ? '管理员上架商品后即可兑换' : '看看其他分类的校园好物吧'}
          />
        </div>
      ) : (
        <div className="shop-grid">
          {visibleItems.map((item) => {
            const soldOut = Number(item.stock) <= 0
            const limitReached = item.remainingLimit === 0
            const disabled = soldOut || limitReached || busy === item._id
            return (
              <div key={item._id} className="shop-item">
                <div className="shop-item-cover">
                  {item.image ? (
                    <img src={item.image} alt={item.name} loading="lazy" />
                  ) : (
                    <Icon name="gift" size={30} />
                  )}
                  {item.featured && <span className="shop-item-badge">热门</span>}
                </div>
                <div className="shop-item-body">
                  <div className="shop-item-name">{item.name}</div>
                  {item.merchant && (
                    <Link
                      to={`/merchants/${item.merchant._id}`}
                      className="shop-merchant-badge"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {item.merchant.name} 提供
                    </Link>
                  )}
                  {item.description && <div className="shop-item-desc">{item.description}</div>}
                  <div className="shop-item-meta">
                    <span className="shop-cost">
                      <Icon name="star" size={13} /> {item.cost}
                    </span>
                    <span className="muted" style={{ fontSize: '12px' }}>
                      库存 {item.stock}
                      {item.remainingLimit !== null ? ` · 还可兑 ${item.remainingLimit} 次` : ''}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={disabled}
                    onClick={() => (user ? setPendingItem(item) : goLogin())}
                  >
                    {!user
                      ? '登录后兑换'
                      : soldOut
                        ? '已售罄'
                        : limitReached
                          ? '已达上限'
                          : busy === item._id
                            ? '兑换中…'
                            : '立即兑换'}
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <div className="row between" style={{ margin: '18px 0 10px' }}>
        <h3 style={{ fontSize: '16px' }}>我的兑换</h3>
        <span className="muted" style={{ fontSize: '12px' }}>
          共 {redemptions.length} 条
        </span>
      </div>

      {statusChanges.length > 0 && (
        <div className="card shop-status-notice">
          <Icon name="bell" size={17} />
          <div className="grow">
            <strong>有 {statusChanges.length} 条兑换状态已更新</strong>
            <span className="muted">
              {statusChanges
                .map((row) => `${row.name}：${STATUS_TEXT[row.status] || row.status}`)
                .join('；')}
            </span>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setStatusChanges([])}
          >
            知道了
          </button>
        </div>
      )}
      {!user ? (
        <div className="card">
          <p className="muted" style={{ fontSize: '13px', margin: 0 }}>
            登录后可查看兑换记录与兑换码，
            <Link to="/login?redirect=%2Fshop">去登录</Link>
          </p>
        </div>
      ) : redemptions.length === 0 ? (
        <div className="card">
          <EmptyState icon="gift" title="还没有兑换记录" text="兑换成功后可在这里查看兑换码与二维码" />
        </div>
      ) : (
        redemptions.map((row) => (
          <div key={row._id} className="admin-item">
            <div className="admin-item-head">
              <div className="grow">
                <div style={{ fontWeight: 700 }}>{row.itemName || '已下架商品'}</div>
                <div className="admin-meta">
                  {new Date(row.createdAt).toLocaleString()} · 消耗 {row.cost} 积分
                  {row.merchantName ? ` · 商户：${row.merchantName}` : ''}
                </div>
                {row.status === 'fulfilled' && (
                  <div className="admin-meta shop-redeem-done">
                    <Icon name="check" size={13} />
                    {row.usedAt ? `已于 ${formatDateTime(row.usedAt)} 核销` : '已完成核销'}
                    {row.merchantName ? ` · 门店：${row.merchantName}` : ''}
                  </div>
                )}
                {row.status === 'rejected' && (
                  <div className="admin-meta shop-redeem-done">
                    <Icon name="refresh" size={13} />
                    兑换已驳回，{row.cost} 积分与库存已返还
                  </div>
                )}
                {row.code && (
                  <div className="redeem-code-row">
                    <span className="redeem-code">{formatCode(row.code)}</span>
                    {row.status === 'pending' && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setExpanded(expanded === row._id ? '' : row._id)}
                      >
                        {expanded === row._id ? '收起二维码' : '出示二维码'}
                      </button>
                    )}
                    {row.status === 'fulfilled' && (
                      <span className="muted" style={{ fontSize: '12px' }}>
                        兑换码已失效
                      </span>
                    )}
                    {row.status === 'pending' && row.expiresAt && (
                      <span className="muted" style={{ fontSize: '12px' }}>
                        有效期至 {formatDate(row.expiresAt)}
                      </span>
                    )}
                  </div>
                )}
                {expanded === row._id && row.code && (
                  <div className="redeem-qr">
                    <QRCodeCanvas value={row.code} size={140} bgColor="#ffffff" fgColor="#0b0f0c" />
                    <div className="muted" style={{ fontSize: '12px' }}>
                      到店出示二维码，由工作人员核销
                    </div>
                  </div>
                )}
              </div>
              <span
                className={`badge ${
                  row.status === 'fulfilled'
                    ? 'badge-success'
                    : row.status === 'rejected'
                      ? 'badge-danger'
                      : 'badge-warn'
                }`}
              >
                {STATUS_TEXT[row.status] || row.status}
              </span>
            </div>
          </div>
        ))
      )}

      {pendingItem && (
        <div className="modal-backdrop" onClick={() => setPendingItem(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3 style={{ fontSize: '17px' }}>确认兑换</h3>
              <button className="modal-close" onClick={() => setPendingItem(null)} aria-label="关闭">
                <Icon name="close" size={18} />
              </button>
            </div>
            <div className="shop-redeem-detail">
              <div className="shop-redeem-cover">
                {pendingItem.image ? (
                  <img src={pendingItem.image} alt={pendingItem.name} />
                ) : (
                  <Icon name="gift" size={32} />
                )}
              </div>
              <div className="shop-redeem-info">
                <div className="shop-redeem-name">{pendingItem.name}</div>
                {pendingItem.merchant && (
                  <span className="shop-merchant-badge">{pendingItem.merchant.name} 提供</span>
                )}
                {pendingItem.description && (
                  <p className="shop-redeem-desc">{pendingItem.description}</p>
                )}
                <div className="shop-redeem-stats">
                  <div>
                    <span className="muted">所需积分</span>
                    <strong style={{ color: 'var(--primary)' }}>{pendingItem.cost}</strong>
                  </div>
                  <div>
                    <span className="muted">我的积分</span>
                    <strong>{user && user.points != null ? user.points : '--'}</strong>
                  </div>
                  <div>
                    <span className="muted">库存</span>
                    <strong>{pendingItem.stock}</strong>
                  </div>
                  {pendingItem.remainingLimit !== null && (
                    <div>
                      <span className="muted">还可兑</span>
                      <strong>{pendingItem.remainingLimit} 次</strong>
                    </div>
                  )}
                </div>
                <p className="shop-redeem-term">
                  {pendingItem.validDays > 0
                    ? `兑换后 ${pendingItem.validDays} 天内有效。`
                    : '长期有效。'}
                  {pendingItem.terms ? `（${pendingItem.terms}）` : ''}
                </p>
                <p className="muted" style={{ fontSize: '12px', lineHeight: 1.6 }}>
                  <Icon name="location" size={13} /> 兑换需定位在当前校区范围内，请允许浏览器获取定位。
                </p>
                {user && user.points != null && user.points < pendingItem.cost && (
                  <p className="shop-redeem-warn">积分不足，去寻宝或做任务再赚一些吧</p>
                )}
              </div>
            </div>
            <div className="grid-2">
              <button className="btn btn-secondary" onClick={() => setPendingItem(null)}>
                取消
              </button>
              <button
                className="btn btn-primary"
                onClick={handleRedeem}
                disabled={Boolean(busy) || (user && user.points != null && user.points < pendingItem.cost)}
              >
                {busy ? '兑换中…' : '确认兑换'}
              </button>
            </div>
          </div>
        </div>
      )}

      {redeemResult && (
        <div className="modal-backdrop" onClick={() => setRedeemResult(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3 style={{ fontSize: '17px' }}>兑换成功</h3>
              <button className="modal-close" onClick={() => setRedeemResult(null)} aria-label="关闭">
                <Icon name="close" size={18} />
              </button>
            </div>
            <div className="redeem-success">
              <div className="redeem-success-code">{formatCode(redeemResult.code)}</div>
              <div className="redeem-qr">
                <QRCodeCanvas
                  value={redeemResult.code}
                  size={160}
                  bgColor="#ffffff"
                  fgColor="#0b0f0c"
                />
              </div>
              <p className="muted" style={{ fontSize: '13px', lineHeight: 1.6 }}>
                到店出示兑换码或二维码，由工作人员核销。
                {redeemResult.expiresAt
                  ? `有效期至 ${formatDate(redeemResult.expiresAt)}。`
                  : '长期有效。'}
              </p>
              {redeemResult.merchantName && (
                <p style={{ fontSize: '13px' }}>
                  兑换地点：<strong>{redeemResult.merchantName}</strong>
                </p>
              )}
              <button className="btn btn-primary" onClick={() => setRedeemResult(null)}>
                知道了
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default Shop
