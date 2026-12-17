import { useEffect, useState } from 'react'
import { api } from '../../services/api'
import { PROVINCES } from '../../utils/provinces'
import Icon from '../Icon'
import { useToast } from '../Toast'

const PAGE_SIZE = 20

// 高校名录：全国高校检索与「一键建校」，仅超级管理员可见
export default function CatalogPanel() {
  const { show } = useToast()
  const [stats, setStats] = useState(null)
  const [query, setQuery] = useState('')
  const [provinceFilter, setProvinceFilter] = useState('')
  const [levelFilter, setLevelFilter] = useState('')
  const [page, setPage] = useState(0)
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [creatingId, setCreatingId] = useState('')

  const loadStats = async () => {
    try {
      const data = await api.universities.stats()
      setStats(data)
    } catch (err) {
      // 统计失败不影响检索，面板照常可用
      setStats(null)
    }
  }

  const loadList = async ({ keyword = query, province = provinceFilter, level = levelFilter, offset = page * PAGE_SIZE } = {}) => {
    setLoading(true)
    try {
      const data = await api.universities.search({
        q: keyword.trim(),
        province,
        level,
        limit: PAGE_SIZE,
        offset
      })
      setRows(Array.isArray(data.items) ? data.items : [])
      setTotal(Number(data.total) || 0)
    } catch (err) {
      setRows([])
      setTotal(0)
      show(err.message || '加载高校名录失败', 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadStats()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 关键词/筛选变化后回到第一页，并做防抖，避免每次输入都请求
  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(0)
      loadList({ offset: 0 })
    }, 300)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, provinceFilter, levelFilter])

  useEffect(() => {
    loadList({ offset: page * PAGE_SIZE })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page])

  const handleCreate = async (item) => {
    setCreatingId(item._id)
    try {
      const result = await api.schools.fromUniversity(item._id)
      show(
        result.created
          ? `已创建校区「${result.school.name}」，可在「校区管理」补管理员与内容`
          : `「${result.school.name}」已存在，已直接复用`,
        'success'
      )
      await Promise.all([loadList(), loadStats()])
    } catch (err) {
      show(err.message || '创建校区失败', 'error')
    } finally {
      setCreatingId('')
    }
  }

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <>
      <div className="admin-head">
        <h3 style={{ fontSize: '16px' }}>高校名录</h3>
        <button className="btn btn-secondary btn-sm" onClick={() => { loadStats(); loadList() }}>
          <Icon name="refresh" size={16} /> 刷新
        </button>
      </div>

      <div className="card">
        <p className="upload-hint">
          全国高校名录只用于注册选校：学生选中后才会为其创建正式校区，名录本身不影响现有校区列表与排行榜。
          {stats ? `当前共 ${stats.total} 所学校，其中 ${stats.linked} 所已建校区。` : ''}
        </p>
        <div className="field-row">
          <div className="input-group">
            <label>搜索学校</label>
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="输入学校名称关键词"
            />
          </div>
          <div className="input-group">
            <label>省份</label>
            <select value={provinceFilter} onChange={(e) => setProvinceFilter(e.target.value)}>
              <option value="">全部省份</option>
              {PROVINCES.map((province) => (
                <option key={province} value={province}>
                  {province}
                </option>
              ))}
            </select>
          </div>
          <div className="input-group">
            <label>层次</label>
            <select value={levelFilter} onChange={(e) => setLevelFilter(e.target.value)}>
              <option value="">全部</option>
              <option value="本科">本科</option>
              <option value="专科">专科</option>
            </select>
          </div>
        </div>
      </div>

      {loading ? (
        <p className="upload-hint">加载中…</p>
      ) : rows.length === 0 ? (
        <p className="upload-hint">没有匹配的学校，换个关键词或省份试试。</p>
      ) : (
        <div>
          {rows.map((item) => (
            <div key={item._id} className="admin-item">
              <div className="admin-item-head">
                <div className="grow">
                  <div style={{ fontWeight: 700, fontSize: '15px' }}>
                    {item.name}
                    {item.hasSchool ? (
                      <span className="badge badge-primary" style={{ marginLeft: 8 }}>已建校</span>
                    ) : (
                      <span className="badge badge-muted" style={{ marginLeft: 8 }}>未建校</span>
                    )}
                  </div>
                  <div className="admin-meta">
                    {item.province || '省份未识别'}
                    {item.city ? ` · ${item.city}` : ''}
                    {item.level && item.level !== '未知' ? ` · ${item.level}` : ''}
                  </div>
                </div>
                <div className="admin-item-actions">
                  <button
                    className="btn btn-primary btn-sm"
                    onClick={() => handleCreate(item)}
                    disabled={creatingId === item._id}
                  >
                    {creatingId === item._id
                      ? '创建中…'
                      : item.hasSchool
                        ? '复用校区'
                        : '创建校区'}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="row" style={{ gap: '8px', alignItems: 'center', marginTop: '12px' }}>
        <button
          className="btn btn-secondary btn-sm"
          onClick={() => setPage((prev) => Math.max(0, prev - 1))}
          disabled={page === 0 || loading}
        >
          上一页
        </button>
        <span className="upload-hint">
          第 {page + 1} / {pageCount} 页 · 共 {total} 所
        </span>
        <button
          className="btn btn-secondary btn-sm"
          onClick={() => setPage((prev) => (prev + 1 < pageCount ? prev + 1 : prev))}
          disabled={page + 1 >= pageCount || loading}
        >
          下一页
        </button>
      </div>
    </>
  )
}
