import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../services/api'
import Icon from '../components/Icon'
import Skeleton from '../components/Skeleton'
import EmptyState from '../components/EmptyState'
import { useToast } from '../components/Toast'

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
  const [merchant, setMerchant] = useState(null)
  const [loading, setLoading] = useState(true)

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
  const navUrl = hasLocation
    ? `https://uri.amap.com/marker?position=${lng},${lat}&name=${encodeURIComponent(merchant.name)}`
    : ''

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
          {navUrl && (
            <a className="btn btn-secondary btn-sm" href={navUrl} target="_blank" rel="noreferrer">
              到店导航
            </a>
          )}
        </div>
      </div>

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
