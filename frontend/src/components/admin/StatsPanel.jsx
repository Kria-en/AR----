import { useCallback, useEffect, useState } from 'react'
import { api } from '../../services/api'
import { useSchool } from '../../context/SchoolContext'
import { downloadFromApi } from '../../utils/download'
import { useToast } from '../Toast'
import Skeleton from '../Skeleton'

const AUDIT_ACTIONS = { create: '新增', update: '修改', delete: '删除' }
const AUDIT_TARGETS = {
  treasure: '宝藏',
  task: '任务',
  activity: '活动',
  school: '校区',
  admin: '管理员',
  'admin-content': '内容',
  ai: 'AI 内容',
  system: '系统配置'
}

function Overview({ label, value, tone }) {
  return (
    <div className="stat">
      <div className="stat-value" style={{ color: tone }}>
        {value}
      </div>
      <div className="stat-label">{label}</div>
    </div>
  )
}

// 运营看板：概览、近 N 天趋势、热门地标与活跃用户
function StatsPanel({ isSuperAdmin = false }) {
  const { currentSchool } = useSchool()
  const { show } = useToast()
  const [days, setDays] = useState(7)
  const [allSchools, setAllSchools] = useState(false)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [auditLogs, setAuditLogs] = useState([])
  const [exportType, setExportType] = useState('events')
  const [exporting, setExporting] = useState(false)
  const schoolKey = currentSchool ? currentSchool._id : ''

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const result = await api.admin.stats(days, allSchools ? 'all' : undefined)
      setData(result)
    } catch (err) {
      setError(err.message || '加载统计失败')
    } finally {
      setLoading(false)
    }
  }, [days, allSchools, schoolKey])

  useEffect(() => {
    load()
  }, [load])

  // 操作记录单独加载，失败不影响主看板
  useEffect(() => {
    api.admin
      .audit(days, allSchools ? 'all' : undefined)
      .then((logs) => setAuditLogs(Array.isArray(logs) ? logs : []))
      .catch(() => setAuditLogs([]))
  }, [days, allSchools, schoolKey])

  const handleExport = async () => {
    setExporting(true)
    try {
      const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '')
      const labels = { events: '事件', users: '用户', leaderboard: '排行榜' }
      const scope = isSuperAdmin && allSchools ? '&schoolId=all' : ''
      await downloadFromApi(
        `/admin/export?type=${exportType}&days=${days}${scope}`,
        `校园${labels[exportType]}-${stamp}.csv`
      )
      show('已开始下载报表', 'success')
    } catch (err) {
      show(err.message || '导出失败', 'error')
    } finally {
      setExporting(false)
    }
  }

  if (loading) return <Skeleton rows={4} />
  if (error) return <div className="card error">{error}</div>
  if (!data) return null

  const { overview, daily, topTreasures, topUsers, bySchool } = data
  const maxDaily = Math.max(1, ...daily.map((d) => Math.max(d.unlocks, d.answers)))

  return (
    <>
      <div className="admin-head">
        <h3 style={{ fontSize: '16px' }}>数据看板</h3>
        <div className="row gap-8">
          <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
            <option value={7}>近 7 天</option>
            <option value={30}>近 30 天</option>
          </select>
          <label className="switch">
            <input
              type="checkbox"
              checked={isSuperAdmin ? allSchools : false}
              disabled={!isSuperAdmin}
              onChange={(e) => setAllSchools(e.target.checked)}
            />
            <span>{isSuperAdmin ? '全部校区' : '本校数据'}</span>
          </label>
          <select value={exportType} onChange={(e) => setExportType(e.target.value)}>
            <option value="events">事件明细</option>
            <option value="users">用户</option>
            <option value="leaderboard">排行榜</option>
          </select>
          <button className="btn btn-secondary btn-sm" onClick={handleExport} disabled={exporting}>
            {exporting ? '导出中…' : '导出 CSV'}
          </button>
        </div>
      </div>

      <div className="stat-grid mb-16">
        <Overview label="用户数" value={overview.users} tone="var(--primary)" />
        <Overview label="宝藏数" value={overview.treasures} tone="var(--success)" />
        <Overview label="解锁次数" value={overview.unlocks} tone="var(--warning)" />
        <Overview label="答题总数" value={overview.answers} tone="var(--accent)" />
        <Overview label="答对次数" value={overview.correctAnswers} tone="var(--success)" />
        <Overview label="发放积分" value={overview.pointsAwarded} tone="var(--warning)" />
      </div>

      <div className="card">
        <h3 className="card-title">每日趋势</h3>
        <div className="trend-legend">
          <span><i className="dot unlock" /> 解锁</span>
          <span><i className="dot answer" /> 答题</span>
        </div>
        <div className="trend-chart">
          {daily.map((item) => (
            <div key={item.date} className="trend-col" title={`${item.date} 解锁 ${item.unlocks} / 答题 ${item.answers}`}>
              <div className="trend-bars">
                <span
                  className="trend-bar unlock"
                  style={{ height: `${Math.max(2, (item.unlocks / maxDaily) * 100)}%` }}
                />
                <span
                  className="trend-bar answer"
                  style={{ height: `${Math.max(2, (item.answers / maxDaily) * 100)}%` }}
                />
              </div>
              <div className="trend-label">{item.date.slice(5)}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="card">
        <h3 className="card-title">热门地标 Top5</h3>
        {topTreasures.length === 0 ? (
          <p className="muted" style={{ fontSize: '13px' }}>暂无解锁数据</p>
        ) : (
          topTreasures.map((item) => (
            <div key={String(item.treasureId)} className="rank-row">
              <span className="grow">{item.name}</span>
              <strong>{item.count}</strong>
            </div>
          ))
        )}
      </div>

      <div className="card">
        <h3 className="card-title">活跃用户 Top5</h3>
        {topUsers.length === 0 ? (
          <p className="muted" style={{ fontSize: '13px' }}>暂无活跃数据</p>
        ) : (
          topUsers.map((item) => (
            <div key={String(item.userId)} className="rank-row">
              <span className="grow">{item.nickname}</span>
              <strong>{item.count}</strong>
            </div>
          ))
        )}
      </div>

      <div className="card">
        <h3 className="card-title">操作记录</h3>
        {auditLogs.length === 0 ? (
          <p className="muted" style={{ fontSize: '13px' }}>暂无管理操作</p>
        ) : (
          auditLogs.slice(0, 50).map((item) => (
            <div key={String(item._id)} className="rank-row">
              <span className="grow" style={{ fontSize: '13px' }}>
                {item.actorName || '管理员'} · {AUDIT_ACTIONS[item.action] || item.action}
                {item.targetType ? ` ${AUDIT_TARGETS[item.targetType] || item.targetType}` : ''}
                <span className="muted" style={{ marginLeft: '8px', fontSize: '12px' }}>
                  {new Date(item.createdAt).toLocaleString('zh-CN')}
                </span>
              </span>
            </div>
          ))
        )}
      </div>

      {bySchool && bySchool.length > 0 && (
        <div className="card">
          <h3 className="card-title">校区对比</h3>
          {bySchool.map((item) => (
            <div key={String(item.schoolId)} className="rank-row">
              <span className="grow">{item.name}</span>
              <span className="muted" style={{ fontSize: '12.5px' }}>
                解锁 {item.unlocks} · 答题 {item.answers}
              </span>
            </div>
          ))}
        </div>
      )}
    </>
  )
}

export default StatsPanel
