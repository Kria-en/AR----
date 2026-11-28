import { useEffect, useState } from 'react'
import { api } from '../../services/api'
import Icon from '../Icon'
import { useToast } from '../Toast'

const emptyForm = {
  id: '',
  name: '',
  description: '',
  image: '',
  cost: 100,
  stock: 10,
  limitPerUser: 1,
  isActive: true
}

const STATUS_TEXT = { pending: '待发放', fulfilled: '已发放', rejected: '已驳回' }

// 后台：商城商品维护与兑换核销
function ShopPanel() {
  const { show } = useToast()
  const [items, setItems] = useState([])
  const [redemptions, setRedemptions] = useState([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState(emptyForm)
  const [showForm, setShowForm] = useState(false)
  const [saving, setSaving] = useState(false)

  const load = async () => {
    try {
      const [itemList, records] = await Promise.all([
        api.shop.adminItems(),
        api.shop.adminRedemptions()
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

  const startCreate = () => {
    setForm(emptyForm)
    setShowForm(true)
  }

  const startEdit = (item) => {
    setForm({
      id: item._id,
      name: item.name || '',
      description: item.description || '',
      image: item.image || '',
      cost: item.cost || 1,
      stock: item.stock || 0,
      limitPerUser: item.limitPerUser || 0,
      isActive: item.isActive !== false
    })
    setShowForm(true)
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    const payload = {
      name: form.name,
      description: form.description,
      image: form.image,
      cost: Number(form.cost),
      stock: Number(form.stock),
      limitPerUser: Number(form.limitPerUser),
      isActive: form.isActive
    }
    setSaving(true)
    try {
      if (form.id) {
        await api.shop.updateItem(form.id, payload)
        show('商品已更新', 'success')
      } else {
        await api.shop.createItem(payload)
        show('商品已上架', 'success')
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
    if (!window.confirm('确定删除该商品吗？已有兑换记录会保留。')) return
    try {
      await api.shop.deleteItem(id)
      show('已删除', 'success')
      await load()
    } catch (err) {
      show(err.message || '删除失败', 'error')
    }
  }

  const handleReview = async (id, action) => {
    try {
      if (action === 'fulfill') await api.shop.fulfill(id)
      else await api.shop.reject(id)
      show(action === 'fulfill' ? '已核销发放' : '已驳回并返还积分', 'success')
      await load()
    } catch (err) {
      show(err.message || '操作失败', 'error')
    }
  }

  return (
    <>
      <div className="admin-head">
        <h3 style={{ fontSize: '16px' }}>积分商城</h3>
        <button className="btn btn-primary btn-sm" onClick={startCreate}>
          <Icon name="plus" size={16} /> 上架商品
        </button>
      </div>

      {showForm && (
        <div className="card">
          <h3 className="card-title">{form.id ? '编辑商品' : '上架商品'}</h3>
          <form onSubmit={handleSubmit}>
            <div className="input-group">
              <label>商品名称 *</label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
                maxLength={60}
                placeholder="如 校园限定徽章"
              />
            </div>
            <div className="input-group">
              <label>商品说明</label>
              <input
                type="text"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                maxLength={200}
              />
            </div>
            <div className="input-group">
              <label>图片地址（可选）</label>
              <input
                type="text"
                value={form.image}
                onChange={(e) => setForm({ ...form, image: e.target.value })}
                placeholder="https://…"
              />
            </div>
            <div className="field-row">
              <div className="input-group">
                <label>所需积分</label>
                <input
                  type="number"
                  min="1"
                  max="100000"
                  value={form.cost}
                  onChange={(e) => setForm({ ...form, cost: e.target.value })}
                />
              </div>
              <div className="input-group">
                <label>库存</label>
                <input
                  type="number"
                  min="0"
                  max="100000"
                  value={form.stock}
                  onChange={(e) => setForm({ ...form, stock: e.target.value })}
                />
              </div>
            </div>
            <div className="field-row">
              <div className="input-group">
                <label>每人限兑（0 不限）</label>
                <input
                  type="number"
                  min="0"
                  max="99"
                  value={form.limitPerUser}
                  onChange={(e) => setForm({ ...form, limitPerUser: e.target.value })}
                />
              </div>
              <div className="input-group">
                <label>状态</label>
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={form.isActive}
                    onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                  />
                  <span>{form.isActive ? '上架' : '下架'}</span>
                </label>
              </div>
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
      )}

      {loading ? (
        <div className="card muted">加载中…</div>
      ) : items.length === 0 ? (
        <div className="card">
          <p className="muted" style={{ fontSize: '13px' }}>
            当前校区还没有上架商品。
          </p>
        </div>
      ) : (
        items.map((item) => (
          <div key={item._id} className="admin-item">
            <div className="admin-item-head">
              <div className="grow">
                <div style={{ fontWeight: 700, fontSize: '15px' }}>
                  {item.name}
                  {item.isActive === false && (
                    <span className="badge badge-muted" style={{ marginLeft: 8 }}>
                      已下架
                    </span>
                  )}
                  {Number(item.stock) <= 0 && (
                    <span className="badge badge-warn" style={{ marginLeft: 8 }}>
                      售罄
                    </span>
                  )}
                </div>
                <div className="admin-meta">
                  {item.cost} 积分 · 库存 {item.stock}
                  {item.limitPerUser > 0 ? ` · 每人限 ${item.limitPerUser}` : ''}
                  {item.description ? ` · ${item.description}` : ''}
                </div>
              </div>
              <div className="admin-item-actions">
                <button className="btn btn-secondary btn-sm" onClick={() => startEdit(item)}>
                  编辑
                </button>
                <button className="btn btn-danger btn-sm" onClick={() => handleDelete(item._id)}>
                  删除
                </button>
              </div>
            </div>
          </div>
        ))
      )}

      <div className="row between" style={{ margin: '18px 0 10px' }}>
        <h3 style={{ fontSize: '16px' }}>兑换记录</h3>
        <span className="muted" style={{ fontSize: '12px' }}>
          共 {redemptions.length} 条
        </span>
      </div>
      {redemptions.length === 0 ? (
        <div className="card">
          <p className="muted" style={{ fontSize: '13px' }}>
            还没有学生兑换商品。
          </p>
        </div>
      ) : (
        redemptions.map((row) => (
          <div key={row._id} className="admin-item">
            <div className="admin-item-head">
              <div className="grow">
                <div style={{ fontWeight: 700 }}>
                  {row.itemName || '已删除商品'}
                  <span
                    className={`badge ${
                      row.status === 'fulfilled'
                        ? 'badge-success'
                        : row.status === 'rejected'
                          ? 'badge-danger'
                          : 'badge-warn'
                    }`}
                    style={{ marginLeft: 8 }}
                  >
                    {STATUS_TEXT[row.status] || row.status}
                  </span>
                </div>
                <div className="admin-meta">
                  {row.userId ? row.userId.nickname || row.userId.username : '未知用户'} ·{' '}
                  {row.cost} 积分 · {new Date(row.createdAt).toLocaleString()}
                </div>
              </div>
              {row.status === 'pending' && (
                <div className="admin-item-actions">
                  <button
                    className="btn btn-success btn-sm"
                    onClick={() => handleReview(row._id, 'fulfill')}
                  >
                    发放
                  </button>
                  <button
                    className="btn btn-danger btn-sm"
                    onClick={() => handleReview(row._id, 'reject')}
                  >
                    驳回
                  </button>
                </div>
              )}
            </div>
          </div>
        ))
      )}
    </>
  )
}

export default ShopPanel
