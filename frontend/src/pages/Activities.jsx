import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { io } from 'socket.io-client'
import { api } from '../services/api'
import { getToken } from '../services/authStorage'
import { useToast } from '../components/Toast'
import Icon from '../components/Icon'
import Skeleton from '../components/Skeleton'
import EmptyState from '../components/EmptyState'

function formatCountdown(ms) {
  const total = Math.max(0, Math.floor(ms / 1000))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(
      seconds
    ).padStart(2, '0')}`
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

function typeText(type) {
  if (type === 'race') return '实时竞赛'
  if (type === 'team') return '组队活动'
  return '积分活动'
}

// 活动卡片封面：优先使用活动自带封面，未配置时回退到江农东区默认图
function activityCover(activity) {
  if (activity.coverImage) return activity.coverImage
  if (/定向|竞赛|香樟杯/.test(activity.name)) return '/landmarks/gym_1.jpg'
  if (/寝室|组队/.test(activity.name)) return '/landmarks/cherry_1.jpg'
  if (/新生/.test(activity.name)) return '/landmarks/library_1.jpg'
  if (/寻宝/.test(activity.name)) return '/landmarks/statue_1.jpg'
  return '/landmarks/admin_1.jpg'
}

function ActivityMeta({ activity }) {
  return (
    <div className="activity-meta">
      <span className="activity-chip">积分 x{activity.rewardMultiplier}</span>
      {activity.bonusPoints > 0 && (
        <span className="activity-chip">额外 +{activity.bonusPoints}</span>
      )}
      {activity.scope === 'treasures' && <span className="activity-chip">指定宝藏</span>}
      {activity.audience === 'new' && <span className="activity-chip">仅新用户</span>}
      <span className="activity-chip">
        截止 {new Date(activity.endAt).toLocaleDateString()}
      </span>
    </div>
  )
}

// 单人活动操作：签到 + 去寻宝
function SoloActions({ activity, busy, onCheckin }) {
  return (
    <div className="activity-actions">
      <Link to="/map" className="btn btn-secondary btn-sm">
        <Icon name="map" size={14} /> 去寻宝
      </Link>
      {activity.checkinEnabled && (
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={activity.checkedInToday || busy === activity._id}
          onClick={() => onCheckin(activity)}
        >
          {activity.checkedInToday
            ? '今日已签到'
            : busy === activity._id
              ? '签到中…'
              : `签到 +${activity.checkinPoints}`}
        </button>
      )}
    </div>
  )
}

// 组队/竞赛操作：队伍、成员与实时进度
function TeamPanel({ activity, user, onRequireLogin }) {
  const { show } = useToast()
  const [team, setTeam] = useState(null)
  const [teammates, setTeammates] = useState([])
  const [teamName, setTeamName] = useState('')
  const [joinCode, setJoinCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [snapshot, setSnapshot] = useState(null)
  const [clock, setClock] = useState(Date.now())
  const socketRef = useRef(null)

  const loadTeam = async () => {
    // 游客不请求队伍信息
    if (!getToken()) {
      setTeam(null)
      return
    }
    try {
      const data = await api.teams.current(activity._id)
      setTeam(data.team || null)
      if (activity.type === 'race') {
        try {
          setSnapshot(await api.activities.result(activity._id))
        } catch (err) {
          setSnapshot(null)
        }
      }
    } catch (err) {
      setTeam(null)
    }
  }

  useEffect(() => {
    loadTeam()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activity._id])

  useEffect(() => {
    if (!team || !team._id) {
      setTeammates([])
      return undefined
    }
    const socket = io()
    socketRef.current = socket
    const token = getToken()
    const upsert = (entry) =>
      setTeammates((prev) => [
        ...prev.filter((member) => String(member.userId) !== String(entry.userId)),
        entry
      ])
    const onSnapshot = (payload) => setTeammates(payload?.members || [])
    socket.on('team:members', onSnapshot)
    socket.on('team:joined', onSnapshot)
    socket.on('team:location', upsert)
    socket.on('team:left', ({ userId }) =>
      setTeammates((prev) => prev.filter((member) => String(member.userId) !== String(userId)))
    )
    socket.emit('team:join', { token, teamId: team._id })
    return () => {
      socket.disconnect()
      socketRef.current = null
    }
  }, [team?._id])

  useEffect(() => {
    if (activity.type !== 'race') return undefined
    if (!getToken()) return undefined
    const socket = io()
    socket.emit('activity:join', {
      token: getToken(),
      activityId: activity._id
    })
    const handler = (data) => setSnapshot(data)
    socket.on('activity:progress', handler)
    return () => {
      socket.off('activity:progress', handler)
      socket.disconnect()
    }
  }, [activity._id, activity.type])

  useEffect(() => {
    if (activity.type !== 'race') return undefined
    const timer = setInterval(() => setClock(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [activity._id, activity.type])

  const handleCreate = async () => {
    if (!getToken()) {
      onRequireLogin && onRequireLogin()
      return
    }
    setBusy(true)
    try {
      const data = await api.teams.create({ activityId: activity._id, name: teamName.trim() })
      setTeam(data.team)
      setTeamName('')
      show('队伍创建成功，把队伍码发给同学吧', 'success')
    } catch (err) {
      show(err.message || '创建队伍失败', 'error')
    } finally {
      setBusy(false)
    }
  }

  const handleJoin = async () => {
    if (!getToken()) {
      onRequireLogin && onRequireLogin()
      return
    }
    if (!joinCode.trim()) {
      show('请输入队伍码', 'error')
      return
    }
    setBusy(true)
    try {
      const data = await api.teams.join(joinCode.trim().toUpperCase())
      setTeam(data.team)
      setJoinCode('')
      show('已加入队伍', 'success')
    } catch (err) {
      show(err.message || '加入队伍失败', 'error')
    } finally {
      setBusy(false)
    }
  }

  const handleLeave = async () => {
    if (!team) return
    if (!getToken()) {
      onRequireLogin && onRequireLogin()
      return
    }
    setBusy(true)
    try {
      await api.teams.leave(team._id)
      setTeam(null)
      setTeammates([])
      show('已退出队伍', 'success')
    } catch (err) {
      show(err.message || '退出队伍失败', 'error')
    } finally {
      setBusy(false)
    }
  }

  const locatedIds = new Set(teammates.map((member) => String(member.userId)))
  const remaining = Math.max(0, new Date(activity.endAt).getTime() - clock)

  if (!getToken()) {
    return (
      <div className="team-panel">
        <div className="row between" style={{ alignItems: 'center' }}>
          <span className="muted" style={{ fontSize: '12px' }}>
            队伍与实时进度
          </span>
        </div>
        <p className="muted" style={{ marginTop: '10px', fontSize: '13px' }}>
          登录后可创建或加入队伍，参与实时竞赛。
        </p>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          style={{ marginTop: '10px' }}
          onClick={() => onRequireLogin && onRequireLogin()}
        >
          去登录
        </button>
      </div>
    )
  }

  return (
    <div className="team-panel">
      <div className="row between" style={{ alignItems: 'center' }}>
        <span className="muted" style={{ fontSize: '12px' }}>
          队伍与实时进度
        </span>
        {activity.type === 'race' && (
          <strong className="activity-countdown">
            {remaining > 0 ? formatCountdown(remaining) : '已结束'}
          </strong>
        )}
      </div>

      {activity.type === 'race' && (
        <div className="race-board">
          <div className="race-board-head">
            <span className="muted" style={{ fontSize: '12px' }}>
              队伍排名
            </span>
            <span className="muted" style={{ fontSize: '12px' }}>
              {snapshot?.teams?.length || 0} 支队伍
            </span>
          </div>
          {snapshot && snapshot.teams && snapshot.teams.length > 0 ? (
            <div className="race-ranks">
              {snapshot.teams.map((item) => {
                const mine = team && String(team._id) === String(item.teamId)
                return (
                  <div key={item.teamId} className={`race-rank ${mine ? 'mine' : ''}`}>
                    <span className="race-rank-no">#{item.rank}</span>
                    <span className="grow">
                      {item.name}
                      {mine ? ' · 我的队伍' : ''}
                    </span>
                    <span className="muted" style={{ fontSize: '12px' }}>
                      {item.unlocks} 个 · {item.points} 分
                    </span>
                  </div>
                )
              })}
            </div>
          ) : (
            <p className="muted team-hint">暂无队伍，创建队伍后开始竞赛。</p>
          )}
        </div>
      )}

      {!team ? (
        <>
          <div className="team-join-row">
            <input
              type="text"
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              placeholder="队伍名称（可选）"
              maxLength={30}
            />
            <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={handleCreate}>
              创建队伍
            </button>
          </div>
          <div className="team-join-row">
            <input
              type="text"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="输入队伍码加入"
              maxLength={6}
            />
            <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={handleJoin}>
              加入队伍
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="team-code-row">
            <span className="muted">队伍码</span>
            <strong className="team-code">{team.code}</strong>
            <span className="muted">
              {team.members.length} 人
              {team.maxMembers > 0 ? ` / ${team.maxMembers}` : ''}
            </span>
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={handleLeave}>
              退出
            </button>
          </div>
          <div className="team-members">
            {team.members.map((member) => (
              <span
                key={member.id}
                className={`team-member ${locatedIds.has(String(member.id)) ? 'located' : ''}`}
              >
                {member.nickname}
                {locatedIds.has(String(member.id)) ? ' · 已共享位置' : ''}
              </span>
            ))}
          </div>
          <div className="activity-actions">
            <Link
              to={
                activity.type === 'race'
                  ? `/activities/${activity._id}/race`
                  : '/map'
              }
              className="btn btn-primary btn-sm"
            >
              <Icon name={activity.type === 'race' ? 'zap' : 'map'} size={14} />{' '}
              {activity.type === 'race' ? '进入竞赛赛场' : '去地图寻宝'}
            </Link>
            <span className="muted" style={{ fontSize: '11.5px' }}>
              队友位置在校园地图中实时显示
            </span>
          </div>
        </>
      )}
      {!team && (
        <p className="muted team-hint" style={{ marginTop: '8px' }}>
          组队后到校园地图完成地标解锁，队伍进度会实时更新。
        </p>
      )}
    </div>
  )
}

function Activities({ user, refreshUser }) {
  const { show } = useToast()
  const { id } = useParams()
  const navigate = useNavigate()
  // 登录回跳：带上当前活动页地址
  const goLogin = () =>
    navigate(`/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`)
  const [activities, setActivities] = useState([])
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState('')

  const load = async () => {
    try {
      const list = await api.activities.active()
      setActivities(Array.isArray(list) ? list : [])
    } catch (err) {
      setMessage(err.message || '加载活动失败')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleCheckin = async (activity) => {
    if (!user) {
      goLogin()
      return
    }
    setBusy(activity._id)
    try {
      const result = await api.activities.checkin(activity._id)
      show(`签到成功，积分 +${result.awardedPoints}`, 'success')
      await Promise.all([load(), refreshUser ? refreshUser() : null])
    } catch (err) {
      show(err.message || '签到失败', 'error')
    } finally {
      setBusy('')
    }
  }

  const selected = id ? activities.find((item) => String(item._id) === String(id)) : null

  if (id) {
    if (loading) {
      return (
        <div className="page activities-page">
          <Skeleton rows={5} />
        </div>
      )
    }
    if (!selected) {
      return (
        <div className="page activities-page">
          <div className="card">
            <EmptyState icon="zap" title="活动不存在或已结束" text="返回活动列表看看其他活动吧" />
            <Link to="/activities" className="btn btn-secondary btn-block">
              返回活动列表
            </Link>
          </div>
        </div>
      )
    }
    return (
      <div className="page activities-page">
        <div
          className="activity-detail-hero"
          style={{ backgroundImage: `url(${activityCover(selected)})` }}
        >
          <div className="activity-detail-shade" />
          <div className="activity-detail-info">
            <span
              className="activity-type"
              style={{ background: selected.themeColor || undefined }}
            >
              {typeText(selected.type)}
            </span>
            <h1>{selected.name}</h1>
            <p>{selected.bannerText || selected.description}</p>
          </div>
        </div>

        <ActivityMeta activity={selected} />
        <p className="activity-detail-desc">{selected.description}</p>

        {selected.type === 'race' && (
          <Link
            to={`/activities/${selected._id}/race`}
            className="btn btn-primary btn-block"
            style={{ marginBottom: '12px' }}
          >
            <Icon name="zap" size={16} /> 进入竞赛专属赛场
          </Link>
        )}

        {selected.type === 'solo' ? (
          <SoloActions activity={selected} busy={busy} onCheckin={handleCheckin} />
        ) : (
          <TeamPanel activity={selected} user={user} onRequireLogin={goLogin} />
        )}

        <Link to="/activities" className="btn btn-secondary btn-block" style={{ marginTop: '14px' }}>
          返回活动列表
        </Link>
      </div>
    )
  }

  return (
    <div className="page activities-page">
      <div className="page-head">
        <h1 className="page-title">校园活动</h1>
        <p className="page-sub">限时活动、组队挑战与定向赛，点击卡片查看详情</p>
      </div>

      {loading ? (
        <Skeleton rows={4} />
      ) : activities.length === 0 ? (
        <div className="card">
          <EmptyState icon="zap" title="暂无进行中的活动" text="管理员发布活动后会在这里展示" />
        </div>
      ) : (
        <div className="activity-grid">
          {activities.map((activity) => (
            <button
              key={activity._id}
              type="button"
              className="activity-grid-card"
              onClick={() => navigate(`/activities/${activity._id}`)}
            >
              <div
                className="activity-grid-cover"
                style={{ backgroundImage: `url(${activityCover(activity)})` }}
              >
                <span
                  className="activity-grid-badge"
                  style={{ background: activity.themeColor || undefined }}
                >
                  {typeText(activity.type)}
                </span>
              </div>
              <div className="activity-grid-body">
                <div className="activity-grid-title">{activity.name}</div>
                <div className="activity-grid-meta">
                  积分 x{activity.rewardMultiplier}
                  {activity.bonusPoints > 0 ? ` · 额外 +${activity.bonusPoints}` : ''}
                </div>
                <div className="activity-grid-foot">
                  <span>截止 {new Date(activity.endAt).toLocaleDateString()}</span>
                  <Icon name="chevron" size={13} />
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {message && <p className="muted">{message}</p>}
    </div>
  )
}

export default Activities
