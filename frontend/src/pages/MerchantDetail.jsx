import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../services/api'
import Icon from '../components/Icon'
import Skeleton from '../components/Skeleton'
import EmptyState from '../components/EmptyState'
import CampusMap from '../components/CampusMap'
import { useToast } from '../components/Toast'
import { useSchool } from '../context/SchoolContext'
import { wgs84ToGcj02 } from '../services/coord'
import { formatDistance } from '../services/geo'

const CATEGORY_TEXT = {
  food: '餐饮',
  drink: '饮品',
  print: '打印复印',
  retail: '零售',
  service: '服务',
  other: '商户'
}

// 商户详情：广告落地页 + 在售兑换 + 到店导航
function MerchantDetail() {
  const { id } = useParams()
  const { show } = useToast()
  const { currentSchool } = useSchool()
  const [merchant, setMerchant] = useState(null)
  const [loading, setLoading] = useState(true)
  // 站内导航：展开地图、用户定位快照（GCJ-02）、路线起点与请求序号
  const [navOpen, setNavOpen] = useState(false)
  const [coords, setCoords] = useState(null)
  const [routeOrigin, setRouteOrigin] = useState(null)
  const [routeSeq, setRouteSeq] = useState(0)
  const [routeState, setRouteState] = useState(null)

  useEffect(() => {
    let active = true
    const load = async () => {
      try {
        const data = await api.merchants.get(id)
        if (active) setMerchant(data)
        // 点击统计失败不影响页面
        api.merchants.click(id).catch(() => {})
      } catch (err) {
        if (active) show(err.message || '加载商户失败', 'error')
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  // 商户坐标是 GCJ-02，可直接交给高德地图做地标
  const merchantPoint = useMemo(() => {
    const loc = merchant && merchant.location
    if (!loc || typeof loc.lat !== 'number' || typeof loc.lng !== 'number') return null
    return { _id: merchant._id, name: merchant.name, location: { lat: loc.lat, lng: loc.lng } }
  }, [merchant])
  const navPoints = useMemo(() => (merchantPoint ? [merchantPoint] : []), [merchantPoint])

  if (loading) {
    return (
      <div className="page">
        <Skeleton rows={4} />
      </div>
    )
  }

  if (!merchant) {
    return (
      <div className="page">
        <div className="card">
          <EmptyState icon="location" title="商户不存在" text="该商户可能已停止合作" />
        </div>
      </div>
    )
  }

  const lat = merchant.location && merchant.location.lat
  const lng = merchant.location && merchant.location.lng
  const hasLocation = typeof lat === 'number' && typeof lng === 'number'
  // 校区配置了高德 Key 时在站内展示地图与步行路线，否则退回高德外链
  const hasAmapKey = Boolean(currentSchool && currentSchool.amapKey)
  const navUrl = hasLocation
    ? `https://uri.amap.com/marker?position=${lng},${lat}&name=${encodeURIComponent(merchant.name)}`
    : ''

  // 浏览器 GPS 是 WGS-84，先转成高德使用的 GCJ-02
  const readPosition = () =>
    new Promise((resolve) => {
      if (!navigator.geolocation) {
        resolve(null)
        return
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve(wgs84ToGcj02(pos.coords.latitude, pos.coords.longitude)),
        () => resolve(null),
        { enableHighAccuracy: true, maximumAge: 15000, timeout: 8000 }
      )
    })

  // 用当前定位快照作为起点，在本站地图里规划步行路线
  const planRoute = async () => {
    setRouteState({ status: 'loading', text: '正在获取当前定位…' })
    const origin = await readPosition()
    if (!origin) {
      setRouteState({ status: 'error', text: '没拿到当前位置，请允许浏览器定位后重试' })
      return
    }
    setCoords(origin)
    setRouteOrigin(origin)
    setRouteSeq((seq) => seq + 1)
  }

  const toggleNavigation = () => {
    if (navOpen) {
      setNavOpen(false)
      return
    }
    setNavOpen(true)
    planRoute()
  }

  const routeSummary = (() => {
    if (!routeState) return ''
    if (routeState.status === 'ok') {
      const parts = []
      if (routeState.distance != null) parts.push(`步行约 ${formatDistance(routeState.distance)}`)
      if (routeState.time != null) parts.push(`预计 ${Math.max(1, Math.round(routeState.time / 60))} 分钟`)
      return `${parts.join(' · ')} · 前往 ${merchant.name}`
    }
    return routeState.text || ''
  })()

  return (
    <div className="page">
      <div className="merchant-hero">
        <div className="merchant-hero-logo">
          {merchant.logo ? (
            <img src={merchant.logo} alt={merchant.name} />
          ) : (
            <span>{merchant.name.slice(0, 1)}</span>
          )}
        </div>
        <div className="grow">
          <h1 className="page-title" style={{ fontSize: '20px' }}>
            {merchant.name}
          </h1>
          <div className="muted" style={{ fontSize: '12.5px' }}>
            {CATEGORY_TEXT[merchant.category] || '校园商户'} · 曝光 {merchant.viewCount || 0} · 点击{' '}
            {merchant.clickCount || 0}
          </div>
          {Array.isArray(merchant.tags) && merchant.tags.length > 0 && (
            <div className="merchant-tags">
              {merchant.tags.map((tag) => (
                <span key={tag} className="badge badge-muted">
                  {tag}
                </span>
              ))}
            </div>
          )}
        </div>
        {/* 驿站戳记：商户在手册世界观里的身份，而不是一个外挂的广告位 */}
        <span className="merchant-stamp" aria-hidden="true">
          驿站
        </span>
      </div>

      {merchant.description && (
        <div className="card" style={{ marginTop: '12px' }}>
          <p style={{ fontSize: '13.5px', lineHeight: 1.7 }}>{merchant.description}</p>
        </div>
      )}

      <div className="card" style={{ marginTop: '12px' }}>
        <div className="row between">
          <div className="grow">
            <div style={{ fontWeight: 700, fontSize: '14px' }}>
              <Icon name="location" size={15} /> {merchant.address || '校内商户'}
            </div>
            {merchant.phone && (
              <div className="muted" style={{ fontSize: '12.5px', marginTop: '4px' }}>
                <Icon name="chat" size={13} /> {merchant.phone}
              </div>
            )}
          </div>
          {hasLocation &&
            (hasAmapKey ? (
              <button type="button" className="btn btn-secondary btn-sm" onClick={toggleNavigation}>
                {navOpen ? '收起导航' : '到店导航'}
              </button>
            ) : (
              <a className="btn btn-secondary btn-sm" href={navUrl} target="_blank" rel="noreferrer">
                到店导航
              </a>
            ))}
        </div>
      </div>

      {navOpen && merchantPoint && (
        <div className="card merchant-nav">
          <CampusMap
            amapKey={currentSchool.amapKey}
            securityCode={currentSchool.amapSecurityCode}
            center={{ lat: merchantPoint.location.lat, lng: merchantPoint.location.lng }}
            zoom={17}
            treasures={navPoints}
            activeId={String(merchant._id)}
            userCoords={coords}
            routeTarget={merchantPoint}
            routeOrigin={routeOrigin}
            routeSeq={routeSeq}
            onRouteState={setRouteState}
            height={260}
          />
          {routeState && (
            <div className={`route-bar ${routeState.status}`}>
              <Icon
                name={routeState.status === 'error' ? 'alert' : routeState.status === 'ok' ? 'check' : 'compass'}
                size={15}
              />
              <span className="grow">{routeSummary}</span>
              {routeState.status === 'error' && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={planRoute}>
                  重试
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <div className="row between" style={{ margin: '18px 0 10px' }}>
        <h3 style={{ fontSize: '16px' }}>在售兑换</h3>
        <span className="muted" style={{ fontSize: '12px' }}>
          {merchant.items?.length || 0} 个
        </span>
      </div>

      {!merchant.items || merchant.items.length === 0 ? (
        <div className="card">
          <EmptyState icon="gift" title="暂无可兑换商品" text="该商户正在准备优惠，敬请期待" />
        </div>
      ) : (
        <div className="shop-grid">
          {merchant.items.map((item) => (
            <div key={item._id} className="shop-item">
              <div className="shop-item-cover">
                {item.image ? (
                  <img src={item.image} alt={item.name} loading="lazy" />
                ) : (
                  <Icon name="gift" size={30} />
                )}
              </div>
              <div className="shop-item-body">
                <div className="shop-item-name">{item.name}</div>
                {item.description && <div className="shop-item-desc">{item.description}</div>}
                <div className="shop-item-meta">
                  <span className="shop-cost">
                    <Icon name="star" size={13} /> {item.cost}
                  </span>
                  <span className="muted" style={{ fontSize: '12px' }}>
                    库存 {item.stock}
                  </span>
                </div>
                <Link to="/shop" className="btn btn-primary btn-sm">
                  去兑换
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default MerchantDetail
