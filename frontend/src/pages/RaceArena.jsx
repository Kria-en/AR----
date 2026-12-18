import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { io } from 'socket.io-client'
import { api } from '../services/api'
import { getToken } from '../services/authStorage'
import { useSchool } from '../context/SchoolContext'
import { useGeolocation } from '../hooks/useGeolocation'
import { wgs84ToGcj02 } from '../services/coord'
import { distanceMeters, formatDistance } from '../services/geo'
import CampusMap from '../components/CampusMap'
import Icon from '../components/Icon'
import Skeleton from '../components/Skeleton'
import EmptyState from '../components/EmptyState'

function formatCountdown(ms) {
  const total = Math.max(0, Math.floor(ms / 1000))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(
    seconds
  ).padStart(2, '0')}`
}

function formatDuration(ms) {
  if (ms === null || ms === undefined) return '—'
  const total = Math.max(0, Math.floor(ms / 1000))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  const mmss = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
  return hours > 0 ? `${hours}:${mmss}` : mmss
}

// 竞赛独立赛场：专属打卡点 + 实时排名，不复用常规地图页
function RaceArena() {
  const { id } = useParams()
  const { currentSchool } = useSchool()
  const { coords } = useGeolocation()
  const [activity, setActivity] = useState(null)
  const [points, setPoints] = useState([])
  const [unlocked, setUnlocked] = useState([])
  const [team, setTeam] = useState(null)
  const [snapshot, setSnapshot] = useState(null)
  const [me, setMe] = useState(null)
  const [teammates, setTeammates] = useState([])
  const [loading, setLoading] = useState(true)
  const [clock, setClock] = useState(Date.now())
  const coordsRef = useRef(null)
  const socketRef = useRef(null)

  const coordsGcj = useMemo(
    () => (coords ? wgs84ToGcj02(coords.lat, coords.lng) : null),
    [coords]
  )

  // 最新坐标供入队回执与心跳上报
  useEffect(() => {
    coordsRef.current = coordsGcj
      ? { lat: coordsGcj.lat, lng: coordsGcj.lng, accuracy: coords ? coords.accuracy : null }
      : null
  }, [coordsGcj, coords?.accuracy])

  useEffect(() => {
    let active = true
    Promise.all([
      api.activities.active(),
      api.activities.treasures(id),
      api.users.me(),
      api.teams.current(id).catch(() => ({ team: null }))
    ])
      .then(([list, pointList, me, teamData]) => {
        if (!active) return
        const found = (Array.isArray(list) ? list : []).find(
          (item) => String(item._id) === String(id)
        )
        setActivity(found || null)
        setPoints(Array.isArray(pointList) ? pointList : [])
        setUnlocked((me && (me.activeUnlockedTreasures || me.unlockedTreasures)) || [])
        setMe(me || null)
        setTeam(teamData && teamData.team ? teamData.team : null)
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [id])

  useEffect(() => {
    if (!activity) return undefined
    const socket = io()
    socketRef.current = socket
    socket.emit('activity:join', { token: getToken(), activityId: activity._id })
    const handler = (data) => setSnapshot(data)
    socket.on('activity:progress', handler)
    api.activities.result(activity._id).then(setSnapshot).catch(() => {})

    // 队伍实时位置：入队后回执再上报，避免位置被服务端丢弃
    const upsert = (entry) =>
      setTeammates((prev) => [
        ...prev.filter((member) => String(member.userId) !== String(entry.userId)),
        entry
      ])
    const onJoined = (payload) => {
      setTeammates(payload?.members || [])
      if (coordsRef.current) socket.emit('team:location', coordsRef.current)
    }
    socket.on('team:joined', onJoined)
    socket.on('team:location', upsert)
    socket.on('team:left', ({ userId }) =>
      setTeammates((prev) => prev.filter((member) => String(member.userId) !== String(userId)))
    )
    if (team) {
      socket.emit('team:join', { token: getToken(), teamId: team._id })
    }

    return () => {
      socket.off('activity:progress', handler)
      socket.off('team:joined', onJoined)
      socket.off('team:location', upsert)
      socketRef.current = null
      socket.disconnect()
    }
  }, [activity?._id, team?._id])

  // 位置变化时立即同步（Socket 实时 + HTTP 落库兜底）
  useEffect(() => {
    if (!coordsRef.current) return
    if (team) api.teams.reportLocation(team._id, coordsRef.current).catch(() => {})
    const socket = socketRef.current
    if (socket) socket.emit('team:location', coordsRef.current)
  }, [coordsGcj, coords?.accuracy, team?._id])

  // 3 秒轮询队友位置：多实例部署下 Socket 房间不互通，保证先进入的人也能看到后加入的人
  useEffect(() => {
    if (!team) return undefined
    let alive = true
    const sync = async () => {
      const current = coordsRef.current
      if (current) api.teams.reportLocation(team._id, current).catch(() => {})
      try {
        const rows = await api.teams.locations(team._id)
        if (alive && Array.isArray(rows)) setTeammates(rows)
      } catch (err) {
        // 网络波动时忽略，下一轮继续
      }
    }
    sync()
    const timer = setInterval(sync, 3000)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [team?._id])

  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])

  const isDone = (point) =>
    unlocked.some((treasureId) => String(treasureId) === String(point._id))

  const doneCount = points.filter(isDone).length
  // 竞赛结束时间以后端快照为准：配置了竞赛时长时会早于活动本身的结束时间
  const endsAt = snapshot?.endAt || (activity ? activity.endAt : null)
  const remaining = endsAt ? Math.max(0, new Date(endsAt).getTime() - clock) : 0
  const myRank = (snapshot?.teams || []).find(
    (row) => team && String(row.teamId) === String(team._id)
  )
  const mineCount = (snapshot?.teams || []).find(
    (row) => team && String(row.teamId) === String(team._id)
  )?.unlocks
  // 未完赛队伍按开始时间实时计时，完赛队伍显示最终用时
  const elapsedOf = (row) => {
    if (!row) return null
    if (row.finished && row.elapsedMs !== null && row.elapsedMs !== undefined) {
      return row.elapsedMs
    }
    if (!snapshot?.startAt) return null
    return Math.max(0, clock - new Date(snapshot.startAt).getTime())
  }
  if (loading) {
    return (
      <div className="page race-page">
        <Skeleton rows={6} />
      </div>
    )
  }

  if (!activity) {
    return (
      <div className="page race-page">
        <div className="card">
          <EmptyState icon="zap" title="竞赛不存在或已结束" text="返回活动列表查看其他活动" />
          <Link to="/activities" className="btn btn-secondary btn-block">
            返回活动列表
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="page race-page">
      <div className="race-arena-head">
        <span className="activity-type">实时竞赛 · 专属赛场</span>
        <h1>{activity.name}</h1>
        <p>{activity.bannerText || activity.description}</p>
        <div className="race-arena-stats">
          <span className="activity-chip">剩余 {remaining > 0 ? formatCountdown(remaining) : '已结束'}</span>
          <span className="activity-chip">
            我的打卡 {doneCount}/{points.length}
          </span>
          <span className="activity-chip">
            {team ? `队伍 ${team.code} · ${team.members.length} 人` : '尚未组队'}
          </span>
        </div>
      </div>

      <div className="card race-arena-board">
        <div className="row between" style={{ alignItems: 'baseline' }}>
          <h3 className="card-title" style={{ margin: 0 }}>
            <Icon name="award" size={17} /> 实时排名
          </h3>
          <span className="muted" style={{ fontSize: '12px' }}>
            按完赛用时排名 · {snapshot?.teams?.length || 0} 支队伍
          </span>
        </div>
        {snapshot && snapshot.teams && snapshot.teams.length > 0 ? (
          <div className="race-ranks">
            {snapshot.teams.map((row) => {
              const mine = team && String(row.teamId) === String(team._id)
              return (
                <div key={row.teamId} className={`race-rank ${mine ? 'mine' : ''}`}>
                  <span className="race-rank-no">#{row.rank}</span>
                  <span className="grow">
                    {row.name}
                    {mine ? ' · 我的队伍' : ''}
                  </span>
                  <span className="muted" style={{ fontSize: '12px' }}>
                    {row.finished
                      ? `完赛 · 用时 ${formatDuration(row.elapsedMs)}`
                      : `未完赛 ${row.covered}/${row.checkpointCount || 0} · 用时 ${formatDuration(elapsedOf(row))}`}
                  </span>
                </div>
              )
            })}
          </div>
        ) : (
          <p className="muted team-hint" style={{ marginTop: '8px' }}>
            暂无队伍成绩，完成首个打卡点后即可上榜。
          </p>
        )}
        {team && (
          <div className="race-arena-my">
            <span>
              我的队伍排名 <strong>{myRank ? `#${myRank.rank}` : '—'}</strong>
            </span>
            <span>
              队伍打卡 <strong>{mineCount || 0}</strong> 个
            </span>
            {myRank && (
              <span className="badge badge-primary">
                用时 {formatDuration(elapsedOf(myRank))}
              </span>
            )}
          </div>
        )}
        {team && myRank?.members?.length > 0 && (
          <div className="race-arena-my" style={{ marginTop: '8px' }}>
            <span>我的队友</span>
            <span style={{ fontSize: '12.5px' }}>
              {myRank.members.map((member) => member.nickname).join('、')}
            </span>
          </div>
        )}
        {!team && (
          <p className="muted team-hint" style={{ marginTop: '8px' }}>
            先回到活动详情创建或加入队伍，打卡成绩才会计入排名。
          </p>
        )}
      </div>

      <div className="row between home-section-head">
        <h3>竞赛打卡点</h3>
        <span className="muted" style={{ fontSize: '12px' }}>
          {points.length} 个专属点位
        </span>
      </div>

      <div className="card race-map-card">
        <CampusMap
          amapKey={currentSchool && currentSchool.amapKey}
          securityCode={currentSchool && currentSchool.amapSecurityCode}
          center={currentSchool && currentSchool.center}
          zoom={currentSchool && currentSchool.zoom}
          treasures={points}
          unlockedIds={unlocked}
          userCoords={coordsGcj}
          userName={me?.nickname || ''}
          teammates={teammates.filter(
            (member) => String(member.userId) !== String(me && me._id)
          )}
          height={280}
        />
        <div className="race-map-legend">
          <span>
            <i className="dot done" /> 已打卡
          </span>
          <span>
            <i className="dot" /> 待打卡
          </span>
          <span className="muted">
            {team
              ? teammates.filter(
                  (member) => String(member.userId) !== String(me && me._id)
                ).length > 0
                ? '队友位置已同步'
                : '等待队友开启定位'
              : '仅显示本场竞赛点位'}
          </span>
        </div>
      </div>

      <div className="race-checkpoint-list">
        {points.map((point, index) => {
          const done = isDone(point)
          const distance =
            coordsGcj && point.location
              ? distanceMeters(point.location, coordsGcj)
              : null
          return (
            <div key={point._id} className={`race-checkpoint ${done ? 'done' : ''}`}>
              <div className="race-checkpoint-index">{done ? '✓' : index + 1}</div>
              <div className="grow">
                <div className="race-checkpoint-name">{point.name}</div>
                <div className="race-checkpoint-meta">
                  +{point.rewardPoints || 0} 积分
                  {distance !== null ? ` · 距你 ${formatDistance(distance)}` : ''}
                </div>
              </div>
              <Link
                to={`/ar?race=${activity._id}`}
                className={`btn btn-sm ${done ? 'btn-secondary' : 'btn-primary'}`}
              >
                {done ? '已打卡' : '去识别'}
              </Link>
            </div>
          )
        })}
      </div>

      <div className="activity-actions" style={{ marginTop: '14px' }}>
        <Link to={`/activities/${activity._id}`} className="btn btn-secondary btn-block">
          返回活动详情
        </Link>
      </div>
    </div>
  )
}

export default RaceArena
