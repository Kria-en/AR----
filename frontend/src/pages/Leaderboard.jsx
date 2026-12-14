import { useState, useEffect, useCallback, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { io } from 'socket.io-client'
import { api } from '../services/api'
import { getToken } from '../services/authStorage'
import { useSchool } from '../context/SchoolContext'
import Icon from '../components/Icon'
import Skeleton from '../components/Skeleton'
import EmptyState from '../components/EmptyState'
import UserInfoModal from '../components/UserInfoModal'
import { provinceOptions, PROVINCES } from '../utils/provinces'

const SCOPES = [
  { key: 'school', label: '本校' },
  { key: 'province', label: '全省' },
  { key: 'national', label: '全国' }
]

function Leaderboard() {
  const { currentSchool, schools } = useSchool()
  const [scope, setScope] = useState('school')
  const [province, setProvince] = useState('')
  const [leaderboard, setLeaderboard] = useState([])
  const [userRank, setUserRank] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [peerId, setPeerId] = useState(null)
  const schoolKey = currentSchool ? currentSchool._id : ''
  const ownProvince = (currentSchool && currentSchool.province) || ''
  const usedProvinces = useMemo(() => provinceOptions(schools), [schools])
  // 库里校区还没设省份时回退到完整省份列表，避免下拉无选项、无从下手
  const provinceChoices = usedProvinces.length > 0 ? usedProvinces : PROVINCES
  const activeProvince = scope === 'province' ? province || ownProvince : ''

  // 省榜默认选中当前浏览校区所在省
  useEffect(() => {
    if (!ownProvince) return
    setProvince((prev) => (prev && provinceChoices.includes(prev) ? prev : ownProvince))
  }, [ownProvince, provinceChoices])

  const loadData = useCallback(async () => {
    // 省榜未选省份时不发请求，直接给友好提示，避免被后端 400 打断
    if (scope === 'province' && !activeProvince) {
      setLeaderboard([])
      setUserRank(null)
      setLoadError('')
      setLoading(false)
      return
    }
    try {
      const params =
        scope === 'province'
          ? { scope, province: activeProvince }
          : { scope }
      const listData = await api.leaderboard.list(params)
      // 游客不请求个人名次
      const rankData = getToken()
        ? await api.leaderboard.rank(params).catch(() => null)
        : null
      setLeaderboard(Array.isArray(listData) ? listData : [])
      setUserRank(rankData)
      setLoadError('')
    } catch (err) {
      setLeaderboard([])
      setUserRank(null)
      setLoadError(
        err.code === 'PROVINCE_REQUIRED' ? '' : err.message || '加载排行榜失败'
      )
    } finally {
      setLoading(false)
    }
  }, [scope, activeProvince])

  // 切换范围先清空旧数据，避免把上一范围的列表误认为新范围
  const switchScope = (next) => {
    if (next === scope) return
    setLeaderboard([])
    setUserRank(null)
    setLoadError('')
    setLoading(true)
    setScope(next)
  }

  const switchProvince = (next) => {
    if (next === province) return
    setLeaderboard([])
    setUserRank(null)
    setLoadError('')
    setLoading(true)
    setProvince(next)
  }

  useEffect(() => {
    loadData()
  }, [loadData])

  // 本校榜沿用 Socket 实时刷新（省/全国榜不新增广播房间）
  useEffect(() => {
    if (scope !== 'school' || !getToken()) return undefined
    const socket = io()
    // 携带 token 加入本校排行榜房间，避免跨校刷新
    socket.emit('join_leaderboard', {
      token: getToken(),
      schoolId: schoolKey
    })
    const handler = () => loadData()
    socket.on('leaderboard:update', handler)
    return () => {
      socket.off('leaderboard:update', handler)
      socket.disconnect()
    }
  }, [scope, schoolKey, loadData])

  // 三个范围统一 60 秒轮询兜底，Socket 不可用时也能更新
  useEffect(() => {
    const timer = setInterval(() => {
      loadData()
    }, 60000)
    return () => clearInterval(timer)
  }, [loadData])

  const podium = leaderboard.slice(0, 3)
  const rest = leaderboard.slice(3, 50)
  const podiumClass = ['first', 'second', 'third']
  const showSchool = scope !== 'school'

  const title =
    scope === 'school'
      ? '全校寻宝高手实时排名'
      : scope === 'province'
        ? `${activeProvince || '本省'}高校寻宝高手排名`
        : '全国高校寻宝高手排名'

  return (
    <div className="page">
      <div className="page-head">
        <h1 className="page-title">排行榜</h1>
        <p className="page-sub">{title}</p>
      </div>

      <div className="tabs">
        {SCOPES.map((item) => (
          <button
            key={item.key}
            type="button"
            className={`tab ${scope === item.key ? 'active' : ''}`}
            onClick={() => switchScope(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {scope === 'province' && (
        <div className="card">
          <div className="row between" style={{ alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <span className="muted" style={{ fontSize: '12.5px' }}>
              按账号归属学校的省份统计，换省查看其他省份排名
            </span>
            <select
              value={activeProvince}
              onChange={(event) => switchProvince(event.target.value)}
              aria-label="选择省份"
              style={{ maxWidth: '200px' }}
            >
              <option value="">选择省份</option>
              {provinceChoices.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>
          {!activeProvince && (
            <p className="upload-hint" style={{ marginBottom: 0 }}>
              先选一个省份，就能看到该省高校的积分排名。
            </p>
          )}
          {usedProvinces.length === 0 && (
            <p className="upload-hint" style={{ marginBottom: 0 }}>
              校区还没设置省份，省榜暂时没有数据；超管可在「校区管理」里一键补齐省份。
            </p>
          )}
        </div>
      )}

      {!getToken() && (
        <div className="card">
          <p className="muted" style={{ fontSize: '12.5px', margin: 0 }}>
            当前为游客浏览，<Link to="/login?redirect=%2Fleaderboard">登录</Link>后可参与排名
          </p>
        </div>
      )}

      {userRank?.isAdmin && (
        <div className="card">
          <p className="muted" style={{ fontSize: '12.5px', margin: 0 }}>
            管理员账号不参与排行榜排名
          </p>
        </div>
      )}

      {userRank?.outOfScope && (
        <div className="card">
          <p className="muted" style={{ fontSize: '12.5px', margin: 0 }}>
            你的本校不在当前排名范围内，切换回本校或选择自己学校所在省份即可查看名次
          </p>
        </div>
      )}

      {userRank?.rank != null && (
        <div
          className="card"
          style={{
            background: 'linear-gradient(140deg, rgba(124,92,255,.35), rgba(34,211,238,.15))',
            borderColor: 'var(--border-strong)'
          }}
        >
          <div className="row between">
            <div>
              <div className="muted" style={{ fontSize: '12px' }}>
                {scope === 'school' ? '我的排名' : scope === 'province' ? '我的全省排名' : '我的全国排名'}
              </div>
              <div style={{ fontSize: '32px', fontWeight: 800 }}>#{userRank.rank}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="muted" style={{ fontSize: '12px' }}>
                当前积分
              </div>
              <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--warning)' }}>
                {userRank.points}
              </div>
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <Skeleton rows={5} />
      ) : loadError ? (
        <div className="card">
          <EmptyState
            icon="alert"
            title="排行榜加载失败"
            text={loadError}
          />
          <button type="button" className="btn btn-secondary btn-sm" onClick={loadData}>
            重试
          </button>
        </div>
      ) : leaderboard.length === 0 ? (
        <div className="card">
          <EmptyState
            icon="trophy"
            title="暂无排行数据"
            text={
              scope === 'school'
                ? '完成寻宝后即可上榜'
                : scope === 'province'
                  ? activeProvince
                    ? '该省份暂无上榜用户，或该校区的同学还没开始寻宝'
                    : '先在上方选择省份，再查看全省排名'
                  : '全国榜单暂无上榜用户'
            }
          />
        </div>
      ) : (
        <>
          <div className="podium">
            {podium.map((u, i) => (
              <div key={u._id} className={`podium-item ${podiumClass[i]}`}>
                <button
                  type="button"
                  className="podium-avatar clickable"
                  onClick={() => setPeerId(String(u._id))}
                  aria-label={`查看 ${u.nickname || '用户'} 的信息`}
                >
                  {u.nickname?.charAt(0).toUpperCase() || '?'}
                </button>
                <div className="podium-name">{u.nickname}</div>
                {showSchool && <div className="podium-school">{u.school?.name || '未归属学校'}</div>}
                <div className="podium-points">{u.points}</div>
              </div>
            ))}
          </div>

          {rest.map((u, i) => (
            <div key={u._id} className="list-row">
              <div className="rank-no">#{i + 4}</div>
              <button
                type="button"
                className="avatar clickable"
                style={{ width: 38, height: 38, fontSize: 15 }}
                onClick={() => setPeerId(String(u._id))}
                aria-label={`查看 ${u.nickname || '用户'} 的信息`}
              >
                {u.nickname?.charAt(0).toUpperCase() || '?'}
              </button>
              <div className="grow">
                <div className="rank-name">{u.nickname}</div>
                <div className="rank-sub">
                  {showSchool && u.school?.name ? `${u.school.name} · ` : ''}
                  已解锁 {u.unlockedTreasures?.length || 0} 个宝藏
                </div>
              </div>
              <div className="rank-points">
                <b>{u.points}</b>
                <div className="rank-sub">积分</div>
              </div>
            </div>
          ))}

          {rest.length === 0 && podium.length > 0 && (
            <p className="text-center muted" style={{ fontSize: '12.5px', marginTop: '8px' }}>
              <Icon name="trophy" size={14} /> 仅展示前三名
            </p>
          )}
        </>
      )}

      {peerId && <UserInfoModal userId={peerId} onClose={() => setPeerId(null)} />}
    </div>
  )
}

export default Leaderboard
