import { useEffect, useState } from 'react'
import { api } from '../services/api'
import Icon from '../components/Icon'
import Skeleton from '../components/Skeleton'
import EmptyState from '../components/EmptyState'
import { useToast } from '../components/Toast'

const STATUS_TEXT = {
  pending: '待发放',
  fulfilled: '已发放',
  rejected: '已驳回'
}

// 积分商城：商品兑换 + 我的兑换记录
function Shop({ user, refreshUser }) {
  const { show } = useToast()
  const [items, setItems] = useState([])
  const [redemptions, setRedemptions] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')

  const load = async () => {
    try {
      const [itemList, records] = await Promise.all([
        api.shop.items(),
        api.shop.myRedemptions()
      ])
      setItems(Array.isArray(itemList) ? itemList : [])
      setRedemptions(Array.isArray(records) ? records : [])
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

  const handleRedeem = async (item) => {
    if (!window.confirm(`确认使用 ${item.cost} 积分兑换「${item.name}」吗？`)) return
    setBusy(item._id)
    try {
      const result = await api.shop.redeem(item._id)
      show(`兑换成功，剩余 ${result.points} 积分`, 'success')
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
        <p className="page-sub">用寻宝积分兑换校园限定奖品</p>
      </div>

      <div className="card shop-balance">
        <div>
          <div className="muted" style={{ fontSize: '12px' }}>
            可用积分
          </div>
          <div className="shop-balance-value">{user.points || 0}</div>
        </div>
        <Icon name="gift" size={34} />
      </div>

      {loading ? (
        <Skeleton rows={4} />
      ) : items.length === 0 ? (
        <div className="card">
          <EmptyState icon="gift" title="商城暂无商品" text="管理员上架商品后即可兑换" />
        </div>
      ) : (
        <div className="shop-grid">
          {items.map((item) => {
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
                      {item.remainingLimit !== null ? ` · 还可兑 ${item.remainingLimit} 次` : ''}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={disabled}
                    onClick={() => handleRedeem(item)}
                  >
                    {soldOut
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
      {redemptions.length === 0 ? (
        <div className="card">
          <EmptyState icon="gift" title="还没有兑换记录" text="兑换成功后可在这里查看发放状态" />
        </div>
      ) : (
        redemptions.map((row) => (
          <div key={row._id} className="admin-item">
            <div className="admin-item-head">
              <div className="grow">
                <div style={{ fontWeight: 700 }}>{row.itemName || '已下架商品'}</div>
                <div className="admin-meta">
                  {new Date(row.createdAt).toLocaleString()} · 消耗 {row.cost} 积分
                </div>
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
    </div>
  )
}

export default Shop
