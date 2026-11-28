import { useState, useEffect, useMemo, useRef } from 'react'
import { io } from 'socket.io-client'
import { api } from '../services/api'
import { useSchool } from '../context/SchoolContext'
import { distanceMeters, formatDistance } from '../services/geo'
import { wgs84ToGcj02 } from '../services/coord'
import CampusMap from '../components/CampusMap'
import Icon from '../components/Icon'
import ProgressRing from '../components/ProgressRing'
import AIGuide from '../components/AIGuide'
import Skeleton from '../components/Skeleton'
import EmptyState from '../components/EmptyState'
import { useToast } from '../components/Toast'

function formatCountdown(ms) {
  const total = Math.max(0, Math.floor(ms / 1000))
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

function Map({ user }) {
  const { show } = useToast()
  const { currentSchool } = useSchool()
  const [treasures, setTreasures] = useState([])
  const [unlockedTreasures, setUnlockedTreasures] = useState([])
  const [coords, setCoords] = useState(null)
  const [locating, setLocating] = useState(false)
  const [locateError, setLocateError] = useState('')
  const [locateTick, setLocateTick] = useState(0)
  const [loading, setLoading] = useState(true)
  const [guideTreasure, setGuideTreasure] = useState(null)
  const [teamActivity, setTeamActivity] = useState(null)
  const [team, setTeam] = useState(null)
  const [teammates, setTeammates] = useState([])
  const [teamName, setTeamName] = useState('')
  const [joinCode, setJoinCode] = useState('')
  const [teamBusy, setTeamBusy] = useState(false)
  const [raceSnapshot, setRaceSnapshot] = useState(null)
  const [clock, setClock] = useState(Date.now())
  const socketRef = useRef(null)
  const lastLocationRef = useRef(0)
  const schoolKey = currentSchool ? currentSchool._id : ''

  useEffect(() => {
    let watchId = null
    if (navigator.geolocation) {
      watchId = navigator.geolocation.watchPosition(
        (pos) =>
          setCoords({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy
          }),
        () => {},
        { enableHighAccuracy: true, maximumAge: 15000, timeout: 8000 }
      )
    }
    return () => {
      if (watchId !== null && navigator.geolocation) navigator.geolocation.clearWatch(watchId)
    }
  }, [])

  useEffect(() => {
    loadData()
    loadTeam()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolKey])

  const loadTeam = async () => {
    try {
      const list = await api.activities.active()
      const candidates = Array.isArray(list) ? list : []
      // 竞赛优先展示，其次普通组队活动
      const activity =
        candidates.find((item) => item.type === 'race') ||
        candidates.find((item) => item.type === 'team')
      setTeamActivity(activity || null)
      if (activity) {
        const data = await api.teams.current(activity._id)
        setTeam(data.team || null)
        if (activity.type === 'race') {
          try {
            setRaceSnapshot(await api.activities.result(activity._id))
          } catch (err) {
            setRaceSnapshot(null)
          }
        } else {
          setRaceSnapshot(null)
        }
      } else {
        setTeam(null)
        setTeammates([])
        setRaceSnapshot(null)
      }
    } catch (err) {
      setTeamActivity(null)
      setTeam(null)
      setRaceSnapshot(null)
    }
  }

  const loadData = async () => {
    try {
      const [treasureList, userData] = await Promise.all([api.treasures.list(), api.users.me()])
      setTreasures(treasureList)
      setUnlockedTreasures(userData.unlockedTreasures || [])
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  // 地图与宝库统一使用 GCJ-02，浏览器 GPS 需要先转换
  const coordsGcj = useMemo(
    () => (coords ? wgs84ToGcj02(coords.lat, coords.lng) : null),
    [coords]
  )

  // 主动定位：拿一次高精度位置并让地图居中到当前位置
  const locateMe = () => {
    if (!navigator.geolocation) {
      setLocateError('当前浏览器不支持定位')
      return
    }
    setLocating(true)
    setLocateError('')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy
        })
        setLocateTick((tick) => tick + 1)
        setLocating(false)
      },
      (err) => {
        setLocating(false)
        setLocateError(
          err && err.code === 1
            ? '定位权限被拒绝，请在浏览器地址栏允许本站获取位置'
            : '定位失败，请确认系统定位已开启后重试'
        )
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    )
  }

  const handleCreateTeam = async () => {
    if (!teamActivity) return
    setTeamBusy(true)
    try {
      const data = await api.teams.create({
        activityId: teamActivity._id,
        name: teamName.trim()
      })
      setTeam(data.team)
      setTeamName('')
      show('队伍创建成功，把队伍码发给同学吧', 'success')
    } catch (err) {
      show(err.message || '创建队伍失败', 'error')
    } finally {
      setTeamBusy(false)
    }
  }

  const handleJoinTeam = async () => {
    if (!joinCode.trim()) {
      show('请输入队伍码', 'error')
      return
    }
    setTeamBusy(true)
    try {
      const data = await api.teams.join(joinCode.trim().toUpperCase())
      setTeam(data.team)
      setJoinCode('')
      show('已加入队伍', 'success')
    } catch (err) {
      show(err.message || '加入队伍失败', 'error')
    } finally {
      setTeamBusy(false)
    }
  }

  const handleLeaveTeam = async () => {
    if (!team) return
    setTeamBusy(true)
    try {
      await api.teams.leave(team._id)
      setTeam(null)
      setTeammates([])
      show('已退出队伍', 'success')
    } catch (err) {
      show(err.message || '退出队伍失败', 'error')
    } finally {
      setTeamBusy(false)
    }
  }

  // 加入队伍后建立实时连接，接收队员位置
  useEffect(() => {
    if (!team || !team._id) {
      setTeammates([])
      return undefined
    }
    const socket = io()
    socketRef.current = socket
    const token = localStorage.getItem('token')

    const upsert = (entry) =>
      setTeammates((prev) => [
        ...prev.filter((member) => String(member.userId) !== String(entry.userId)),
        entry
      ])

    socket.on('team:members', (payload) => setTeammates(payload?.members || []))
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

  // 节流上报自己的位置，供同队成员在地图上看到
  useEffect(() => {
    const socket = socketRef.current
    if (!socket || !coordsGcj) return
    const now = Date.now()
    if (now - lastLocationRef.current < 4000) return
    lastLocationRef.current = now
    socket.emit('team:location', {
      lat: coordsGcj.lat,
      lng: coordsGcj.lng,
      accuracy: coords ? coords.accuracy : null
    })
  }, [coordsGcj, coords?.accuracy])

  // 竞赛房间：实时接收各队进度
  useEffect(() => {
    if (!teamActivity || teamActivity.type !== 'race') return undefined
    const socket = io()
    socket.emit('activity:join', {
      token: localStorage.getItem('token'),
      activityId: teamActivity._id
    })
    const handler = (snapshot) => setRaceSnapshot(snapshot)
    socket.on('activity:progress', handler)
    return () => {
      socket.off('activity:progress', handler)
      socket.disconnect()
    }
  }, [teamActivity?._id, teamActivity?.type])

  // 竞赛倒计时每秒刷新
  useEffect(() => {
    if (!teamActivity || teamActivity.type !== 'race') return undefined
    const timer = setInterval(() => setClock(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [teamActivity?._id, teamActivity?.type])

  const selfId = String(user?._id || user?.id || '')
  const otherTeammates = teammates.filter((member) => String(member.userId) !== selfId)

  const isUnlocked = (treasureId) =>
    unlockedTreasures.some((id) => id.toString() === treasureId.toString())

  const unlockedCount = unlockedTreasures.length
  const totalCount = treasures.length
  const progress = totalCount > 0 ? (unlockedCount / totalCount) * 100 : 0
  const hasAmapKey = Boolean(currentSchool && currentSchool.amapKey)

  return (
    <div className="page">
      <div className="page-head">
        <h1 className="page-title">校园地图</h1>
        <p className="page-sub">寻找校园中的宝藏点，靠近后用 AR 识别解锁</p>
      </div>

      {hasAmapKey ? (
        <div className="card">
          <div className="row between mb-8" style={{ alignItems: 'center' }}>
            <strong style={{ fontSize: '15px' }}>{currentSchool.name || '我的校园'}</strong>
            <div className="row" style={{ gap: '8px', alignItems: 'center' }}>
              <span className="muted" style={{ fontSize: '12px' }}>
                高德地图
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={locateMe}
                disabled={locating}
              >
                <Icon name="location" size={13} />
                {locating ? '定位中…' : '定位'}
              </button>
            </div>
          </div>
          <CampusMap
            amapKey={currentSchool.amapKey}
            securityCode={currentSchool.amapSecurityCode}
            center={currentSchool.center}
            zoom={currentSchool.zoom}
            treasures={treasures}
            unlockedIds={unlockedTreasures}
            userCoords={coordsGcj}
            focusSignal={locateTick}
            teammates={otherTeammates}
            onSelectTreasure={setGuideTreasure}
            height={320}
          />
          {locateError && (
            <p style={{ fontSize: '12px', color: 'var(--danger)', marginTop: '8px' }}>
              {locateError}
            </p>
          )}
        </div>
      ) : (
        <div className="card campus-map-empty">
          <Icon name="map" size={22} />
          <div>
            <strong>尚未接入真实校园地图</strong>
            <p className="muted" style={{ fontSize: '12.5px', marginTop: '4px' }}>
              管理员可在后台「校区管理」中填写高德地图 Key 与校园中心，保存后即可显示真实底图。
            </p>
          </div>
        </div>
      )}

      {teamActivity && (
        <div className="card team-card">
          <div className="row between" style={{ alignItems: 'center' }}>
            <strong style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Icon name="location" size={15} />
              {teamActivity.name}
            </strong>
            <span className="badge badge-primary">
              {teamActivity.type === 'race' ? '实时竞赛' : '组队寻宝'}
            </span>
          </div>
          {teamActivity.bannerText && (
            <p className="muted team-hint">{teamActivity.bannerText}</p>
          )}

          {teamActivity.type === 'race' && (
            <div className="race-board">
              <div className="race-board-head">
                <span className="muted" style={{ fontSize: '12px' }}>
                  队伍实时进度
                </span>
                <strong style={{ fontSize: '13px' }}>
                  {Math.max(0, new Date(teamActivity.endAt).getTime() - clock) > 0
                    ? `剩余 ${formatCountdown(
                        new Date(teamActivity.endAt).getTime() - clock
                      )}`
                    : '竞赛已结束'}
                </strong>
              </div>
              {raceSnapshot && raceSnapshot.teams && raceSnapshot.teams.length > 0 ? (
                <div className="race-ranks">
                  {raceSnapshot.teams.map((item) => {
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
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={teamBusy}
                  onClick={handleCreateTeam}
                >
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
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={teamBusy}
                  onClick={handleJoinTeam}
                >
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
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={teamBusy}
                  onClick={handleLeaveTeam}
                >
                  退出
                </button>
              </div>
              <div className="team-members">
                {team.members.map((member) => {
                  const located = teammates.some(
                    (item) => String(item.userId) === String(member.id)
                  )
                  return (
                    <span
                      key={member.id}
                      className={`team-member ${located ? 'located' : ''}`}
                    >
                      {member.nickname}
                      {located ? ' · 已共享位置' : ''}
                    </span>
                  )
                })}
              </div>
              <p className="muted team-hint">
                地图会实时显示队友位置；需要允许定位并保持页面打开。
              </p>
            </>
          )}
        </div>
      )}

      <div className="card" style={{ display: 'flex', alignItems: 'center', gap: '18px' }}>
        <ProgressRing value={progress} size={104} label="已解锁" />
        <div className="grow">
          <div className="home-stat-row">
            <span className="muted">进度</span>
            <strong>
              {unlockedCount}/{totalCount}
            </strong>
          </div>
          <div className="home-stat-row">
            <span className="muted">剩余</span>
            <strong style={{ color: 'var(--warning)' }}>{Math.max(0, totalCount - unlockedCount)}</strong>
          </div>
          <div className="home-stat-row">
            <span className="muted">定位</span>
            <span className={`badge ${coords ? 'badge-success' : 'badge-warn'}`}>
              {locating ? '定位中…' : coords ? '已开启' : '未开启'}
            </span>
          </div>
        </div>
      </div>

      {loading ? (
        <Skeleton rows={4} />
      ) : treasures.length === 0 ? (
        <div className="card">
          <EmptyState icon="map" title="暂无宝藏点" text="管理员发布后即可在地图上看到" />
        </div>
      ) : (
        treasures.map((treasure) => {
          const unlocked = isUnlocked(treasure._id)
          const dist =
            coordsGcj && treasure.location ? distanceMeters(coordsGcj, treasure.location) : null
          const cover =
            treasure.image ||
            `https://trae-api-cn.mchost.guru/api/ide/v1/text_to_image?prompt=${encodeURIComponent(
              treasure.name + ' campus landmark'
            )}&image_size=square`
          return (
            <div
              key={treasure._id}
              className={`map-item ${unlocked ? 'unlocked' : ''}`}
              role="button"
              tabIndex={0}
              style={{ cursor: 'pointer' }}
              onClick={() => setGuideTreasure(treasure)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') setGuideTreasure(treasure)
              }}
            >
              <img
                className="map-thumb"
                src={cover}
                alt={treasure.name}
                loading="lazy"
                onError={(e) => {
                  e.currentTarget.style.visibility = 'hidden'
                }}
              />
              <div className="map-main">
                <div className="row between" style={{ alignItems: 'flex-start' }}>
                  <div className="map-name">{treasure.name}</div>
                  {unlocked && <span className="badge badge-success">已解锁</span>}
                </div>
                <div className="map-desc">{treasure.description}</div>
                <div className="meta-row">
                  <span>
                    <Icon name="star" size={13} /> 难度 {treasure.difficulty || 1}
                  </span>
                  <span style={{ color: 'var(--success)' }}>+{treasure.rewardPoints} 积分</span>
                  {dist !== null && (
                    <span>
                      <Icon name="location" size={13} /> {formatDistance(dist)}
                    </span>
                  )}
                  <span style={{ color: 'var(--accent)' }}>
                    <Icon name="sparkles" size={13} /> AI 向导
                  </span>
                </div>
              </div>
            </div>
          )
        })
      )}

      <AIGuide
        open={Boolean(guideTreasure)}
        treasure={guideTreasure}
        onClose={() => setGuideTreasure(null)}
      />
    </div>
  )
}

export default Map
