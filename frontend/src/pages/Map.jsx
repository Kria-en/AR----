import { useState, useEffect, useMemo, useRef } from 'react'
import { io } from 'socket.io-client'
import { api } from '../services/api'
import { useSchool } from '../context/SchoolContext'
import { distanceMeters, formatDistance } from '../services/geo'
import { wgs84ToGcj02 } from '../services/coord'
import CampusMap from '../components/CampusMap'
import CampusSketchMap from '../components/CampusSketchMap'
import Icon from '../components/Icon'
import ProgressRing from '../components/ProgressRing'
import AIGuide from '../components/AIGuide'
import MemoryPanel from '../components/MemoryPanel'
import Skeleton from '../components/Skeleton'
import EmptyState from '../components/EmptyState'

function Map() {
  const { currentSchool } = useSchool()
  const [treasures, setTreasures] = useState([])
  const [unlockedTreasures, setUnlockedTreasures] = useState([])
  const [coords, setCoords] = useState(null)
  const [locating, setLocating] = useState(false)
  const [locateError, setLocateError] = useState('')
  const [locateTick, setLocateTick] = useState(0)
  const [loading, setLoading] = useState(true)
  const [guideTreasure, setGuideTreasure] = useState(null)
  const [memoryTreasure, setMemoryTreasure] = useState(null)
  const [teammates, setTeammates] = useState([])
  const [teamId, setTeamId] = useState('')
  const [selfId, setSelfId] = useState('')
  const [selfName, setSelfName] = useState('')
  const socketRef = useRef(null)
  const coordsRef = useRef(null)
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolKey])

  const loadData = async () => {
    try {
      const [treasureList, userData] = await Promise.all([api.treasures.list(), api.users.me()])
      setTreasures(treasureList)
      setUnlockedTreasures(userData.unlockedTreasures || [])
      setSelfId(String(userData._id || userData.id || ''))
      setSelfName(userData.nickname || '我')
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  // 仅连接当前队伍用于显示队友位置，活动面板已独立到 /activities
  useEffect(() => {
    let active = true
    const connect = async () => {
      try {
        const list = await api.activities.active()
        const candidates = (Array.isArray(list) ? list : []).filter(
          (item) => item.type === 'race' || item.type === 'team'
        )
        let currentTeam = null
        for (const activity of candidates) {
          const data = await api.teams.current(activity._id)
          if (data.team) {
            currentTeam = data.team
            break
          }
        }
        if (!active) return
        if (!currentTeam) {
          setTeamId('')
          return
        }
        setTeamId(String(currentTeam._id))
        const socket = io()
        socketRef.current = socket
        const upsert = (entry) =>
          setTeammates((prev) => [
            ...prev.filter((member) => String(member.userId) !== String(entry.userId)),
            entry
          ])
        socket.on('team:members', (payload) => setTeammates(payload?.members || []))
        socket.on('team:joined', (payload) => {
          setTeammates(payload?.members || [])
          // 入队成功后再上报一次当前位置，避免 join 未完成时被服务端丢弃
          const current = coordsRef.current
          if (current) {
            socket.emit('team:location', current)
          }
        })
        socket.on('team:location', upsert)
        socket.on('team:left', ({ userId }) =>
          setTeammates((prev) =>
            prev.filter((member) => String(member.userId) !== String(userId))
          )
        )
        socket.emit('team:join', {
          token: localStorage.getItem('token'),
          teamId: currentTeam._id
        })
      } catch (err) {
        // 未组队或活动已结束时忽略
      }
    }
    connect()
    return () => {
      active = false
      if (socketRef.current) {
        socketRef.current.disconnect()
        socketRef.current = null
      }
    }
  }, [schoolKey])

  // 地图与宝库统一使用 GCJ-02，浏览器 GPS 需要先转换
  const coordsGcj = useMemo(
    () => (coords ? wgs84ToGcj02(coords.lat, coords.lng) : null),
    [coords]
  )

  // 缓存最新坐标，供入队回执与心跳上报使用
  useEffect(() => {
    coordsRef.current = coordsGcj
      ? {
          lat: coordsGcj.lat,
          lng: coordsGcj.lng,
          accuracy: coords ? coords.accuracy : null
        }
      : null
  }, [coordsGcj, coords?.accuracy])

  // 位置变化时立即上报（Socket 实时 + HTTP 落库兜底）
  useEffect(() => {
    if (!coordsRef.current) return
    if (teamId) api.teams.reportLocation(teamId, coordsRef.current).catch(() => {})
    const socket = socketRef.current
    if (!socket) return
    const now = Date.now()
    if (now - lastLocationRef.current < 2000) return
    lastLocationRef.current = now
    socket.emit('team:location', coordsRef.current)
  }, [coordsGcj, coords?.accuracy, teamId])

  // 3 秒轮询队友位置：多实例部署下 Socket 房间不互通，落库轮询保证先进入的人也能看到后加入的人
  useEffect(() => {
    if (!teamId) return undefined
    let alive = true
    const sync = async () => {
      const current = coordsRef.current
      if (current) api.teams.reportLocation(teamId, current).catch(() => {})
      try {
        const rows = await api.teams.locations(teamId)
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
  }, [teamId])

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

  const isUnlocked = (treasureId) =>
    unlockedTreasures.some((id) => id.toString() === treasureId.toString())

  // 只统计当前校区宝藏的解锁数：unlockedTreasures 是跨校区的全局记录
  const unlockedCount = treasures.filter((treasure) => isUnlocked(treasure._id)).length
  const totalCount = treasures.length
  const progress = totalCount > 0 ? (unlockedCount / totalCount) * 100 : 0
  const hasAmapKey = Boolean(currentSchool && currentSchool.amapKey)

  return (
    <div className="page map-page">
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
            userName={selfName}
            focusSignal={locateTick}
            teammates={teammates.filter((member) => String(member.userId) !== selfId)}
            onSelectTreasure={setMemoryTreasure}
            height={320}
          />
          {locateError && (
            <p style={{ fontSize: '12px', color: 'var(--danger)', marginTop: '8px' }}>
              {locateError}
            </p>
          )}
        </div>
      ) : (
        <div className="card">
          <div className="row between mb-8" style={{ alignItems: 'center' }}>
            <strong style={{ fontSize: '15px' }}>{currentSchool?.name || '我的校园'}</strong>
            <div className="row" style={{ gap: '8px', alignItems: 'center' }}>
              <span className="muted" style={{ fontSize: '12px' }}>
                示意地图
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
          <CampusSketchMap
            treasures={treasures}
            unlockedIds={unlockedTreasures}
            userCoords={coordsGcj}
            userName={selfName}
            onSelectTreasure={setMemoryTreasure}
            height={360}
          />
          <div className="sketch-legend">
            <span>
              <i className="locked" />
              未解锁
            </span>
            <span>
              <i className="unlocked" />
              已解锁
            </span>
            <span>
              <i className="me" />
              我的位置
            </span>
            <span className="sketch-note">示意地图 · 非精确比例</span>
          </div>
          {locateError && (
            <p style={{ fontSize: '12px', color: 'var(--danger)', marginTop: '8px' }}>
              {locateError}
            </p>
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

      <div className="row between home-section-head">
        <h3>附近宝藏</h3>
        <span className="muted" style={{ fontSize: '12px' }}>
          {treasures.length} 个
        </span>
      </div>

      {loading ? (
        <Skeleton rows={4} />
      ) : treasures.length === 0 ? (
        <div className="card">
          <EmptyState icon="map" title="暂无宝藏点" text="管理员发布后即可在地图上看到" />
        </div>
      ) : (
        <div className="map-treasure-strip">
          {treasures.map((treasure) => {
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
              onClick={() => setMemoryTreasure(treasure)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') setMemoryTreasure(treasure)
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
        })}
        </div>
      )}

      <MemoryPanel
        open={Boolean(memoryTreasure)}
        treasure={memoryTreasure}
        onClose={() => setMemoryTreasure(null)}
        onOpenGuide={() => {
          setGuideTreasure(memoryTreasure)
          setMemoryTreasure(null)
        }}
      />

      <AIGuide
        open={Boolean(guideTreasure)}
        treasure={guideTreasure}
        userCoords={coordsGcj}
        onClose={() => setGuideTreasure(null)}
      />
    </div>
  )
}

export default Map
