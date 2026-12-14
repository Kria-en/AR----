import { useState, useEffect, useMemo, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { io } from 'socket.io-client'
import { api } from '../services/api'
import { getToken } from '../services/authStorage'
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
import { applyImageFallback, landmarkFallback } from '../utils/image'

function Map() {
  const navigate = useNavigate()
  const location = useLocation()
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
  // 站内步行路线：目标宝藏、起点快照、请求序号与状态
  const [routeTarget, setRouteTarget] = useState(null)
  const [routeOrigin, setRouteOrigin] = useState(null)
  const [routeSeq, setRouteSeq] = useState(0)
  const [routeState, setRouteState] = useState(null)
  // 从 AI 向导跳转过来时的导航请求（宝藏 ID），等数据与定位就绪后自动规划
  const [pendingRouteId, setPendingRouteId] = useState('')
  const [teamId, setTeamId] = useState('')
  const [selfId, setSelfId] = useState('')
  const [selfName, setSelfName] = useState('')
  const [query, setQuery] = useState('')
  const socketRef = useRef(null)
  const coordsRef = useRef(null)
  const lastLocationRef = useRef(0)
  // 地图卡片：规划路线后自动滚回可视区，避免用户还要手动往上划
  const mapCardRef = useRef(null)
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

  // 切换校区时清掉旧路线，避免路线指向另一个校区的地标
  useEffect(() => {
    setRouteTarget(null)
    setRouteOrigin(null)
    setRouteState(null)
  }, [schoolKey])

  // 把地图卡片带到可视区顶部（从 AI 向导或宝藏列表触发导航时用）
  const scrollToMap = () => {
    const node = mapCardRef.current
    if (!node || typeof node.scrollIntoView !== 'function') return
    try {
      node.scrollIntoView({ behavior: 'smooth', block: 'start' })
    } catch (err) {
      node.scrollIntoView()
    }
  }

  // AI 向导点「导航」：关掉抽屉，用当前定位快照在本站地图规划步行路线
  const startRoute = (treasure) => {
    setGuideTreasure(null)
    setMemoryTreasure(null)
    requestAnimationFrame(scrollToMap)
    const origin = coordsRef.current
    if (!origin) {
      setRouteTarget(null)
      setRouteState({ status: 'error', text: '还没拿到定位，请先点右上角「定位」再规划路线' })
      return
    }
    setRouteTarget(treasure)
    setRouteOrigin({ lat: origin.lat, lng: origin.lng })
    setRouteSeq((seq) => seq + 1)
    setRouteState({ status: 'loading', text: '正在规划步行路线…' })
  }

  const retryRoute = () => {
    if (!routeTarget) return
    const origin = coordsRef.current
    if (origin) setRouteOrigin({ lat: origin.lat, lng: origin.lng })
    setRouteSeq((seq) => seq + 1)
    setRouteState({ status: 'loading', text: '正在重新规划步行路线…' })
  }

  const clearRoute = () => {
    setRouteTarget(null)
    setRouteOrigin(null)
    setRouteState(null)
    setRouteSeq((seq) => seq + 1)
  }

  // 接收到 AI 向导的导航请求后立刻消费掉 history state，刷新页面不会重复规划
  useEffect(() => {
    const intentId = location.state && location.state.routeTreasureId
    if (!intentId) return
    setPendingRouteId(String(intentId))
    navigate(location.pathname, { replace: true, state: null })
  }, [location.state, location.pathname, navigate])

  // 12 秒内没等到定位或宝藏不在当前校区时，给出可操作提示
  useEffect(() => {
    if (!pendingRouteId) return undefined
    const timer = setTimeout(() => {
      const found = treasures.some((item) => String(item._id) === String(pendingRouteId))
      setRouteState({
        status: 'error',
        text: found ? '还没拿到定位，请点右上角「定位」后再规划' : '没找到这个宝藏点，可能不在当前校区'
      })
      setPendingRouteId('')
    }, 12000)
    return () => clearTimeout(timer)
  }, [pendingRouteId, treasures])

  // 宝藏详情依赖登录态接口：游客点击时先登录并回跳地图
  const openTreasure = (treasure) => {
    if (!getToken()) {
      navigate(`/login?redirect=${encodeURIComponent('/map')}`)
      return
    }
    setMemoryTreasure(treasure)
  }

  const loadData = async () => {    try {
      const treasureList = await api.treasures.list()
      // 游客不请求个人信息，解锁态按空处理
      const userData = getToken() ? await api.users.me().catch(() => null) : null
      setTreasures(treasureList)
      setUnlockedTreasures(userData?.unlockedTreasures || [])
      setSelfId(userData ? String(userData._id || userData.id || '') : '')
      setSelfName(userData?.nickname || '我')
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
      // 游客不连接队伍实时通道
      if (!getToken()) return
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
          token: getToken(),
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

  // 宝藏与定位都就绪后自动规划路线；缺实时定位时沿用上次定位快照
  // 必须放在 coordsGcj 声明之后，否则依赖数组会在渲染时读到未初始化的变量
  useEffect(() => {
    if (!pendingRouteId) return
    const treasure = treasures.find((item) => String(item._id) === String(pendingRouteId))
    if (!treasure) return
    if (!coordsRef.current) return
    startRoute(treasure)
    setPendingRouteId('')
  }, [pendingRouteId, treasures, coordsGcj])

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

  const routeSummary = (() => {
    if (!routeState) return ''
    if (routeState.status === 'ok') {
      const parts = []
      if (routeState.distance != null) parts.push(`步行约 ${formatDistance(routeState.distance)}`)
      if (routeState.time != null) parts.push(`预计 ${Math.max(1, Math.round(routeState.time / 60))} 分钟`)
      const name = routeTarget ? routeTarget.name : ''
      return `${parts.join(' · ')}${name ? ` · 前往 ${name}` : ''}`
    }
    return routeState.text || ''
  })()

  const routeBar = routeState && (
    <div className={`route-bar ${routeState.status}`}>
      <Icon
        name={routeState.status === 'error' ? 'alert' : routeState.status === 'ok' ? 'check' : 'compass'}
        size={15}
      />
      <span className="grow">{routeSummary}</span>
      {routeState.status === 'error' && routeTarget && (
        <button type="button" className="btn btn-secondary btn-sm" onClick={retryRoute}>
          重试
        </button>
      )}
      <button type="button" className="btn btn-ghost btn-sm" onClick={clearRoute}>
        清除路线
      </button>
    </div>
  )

  // 宝藏点搜索：输入即按名称/描述过滤，学「找教室」式快速定位
  const queryTrim = query.trim().toLowerCase()
  const filteredTreasures = useMemo(() => {
    if (!queryTrim) return treasures
    return treasures.filter(
      (treasure) =>
        String(treasure.name || '').toLowerCase().includes(queryTrim) ||
        String(treasure.description || '').toLowerCase().includes(queryTrim)
    )
  }, [treasures, queryTrim])

  return (
    <div className="page map-page">
      <div className="page-head">
        <h1 className="page-title">校园地图</h1>
        <p className="page-sub">寻找校园中的宝藏点，靠近后用 AR 识别解锁</p>
      </div>

      {hasAmapKey ? (
        <div className="card" ref={mapCardRef}>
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
          {routeBar}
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
            onSelectTreasure={openTreasure}
            routeTarget={routeTarget}
            routeOrigin={routeOrigin}
            routeSeq={routeSeq}
            onRouteState={setRouteState}
            height={320}
          />
          {locateError && (
            <p style={{ fontSize: '12px', color: 'var(--danger)', marginTop: '8px' }}>
              {locateError}
            </p>
          )}
        </div>
      ) : (
        <div className="card" ref={mapCardRef}>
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
          <p className="muted" style={{ fontSize: '12px', margin: '0 0 8px' }}>
            {routeTarget
              ? '当前为示意地图，配置高德 Key 后可显示步行路线。'
              : '当前为示意地图，配置高德 Key 后可显示真实校园地图。'}
          </p>
          <CampusSketchMap
            treasures={treasures}
            unlockedIds={unlockedTreasures}
            userCoords={coordsGcj}
            userName={selfName}
            onSelectTreasure={openTreasure}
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
          {queryTrim ? `${filteredTreasures.length}/${treasures.length} 匹配` : `${treasures.length} 个`}
        </span>
      </div>

      <div className="qq-search">
        <input
          value={query}
          placeholder="搜索宝藏点（名称 / 描述）"
          onChange={(event) => setQuery(event.target.value)}
          aria-label="搜索宝藏点"
        />
        {query && (
          <button type="button" className="qq-search-btn" onClick={() => setQuery('')}>
            清除
          </button>
        )}
      </div>

      {loading ? (
        <Skeleton rows={4} />
      ) : treasures.length === 0 ? (
        <div className="card">
          <EmptyState icon="map" title="暂无宝藏点" text="管理员发布后即可在地图上看到" />
        </div>
      ) : filteredTreasures.length === 0 ? (
        <div className="card">
          <EmptyState icon="search" title="没找到匹配的宝藏点" text="换个关键词，或点「清除」查看全部" />
        </div>
      ) : (
        <div className="map-treasure-strip">
          {filteredTreasures.map((treasure) => {
          const unlocked = isUnlocked(treasure._id)
          const dist =
            coordsGcj && treasure.location ? distanceMeters(coordsGcj, treasure.location) : null
          const cover = treasure.image || landmarkFallback(treasure.name)
          return (
            <div
              key={treasure._id}
              className={`map-item ${unlocked ? 'unlocked' : ''}`}
              role="button"
              tabIndex={0}
              style={{ cursor: 'pointer' }}
              onClick={() => openTreasure(treasure)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') openTreasure(treasure)
              }}
            >
              <img
                className="map-thumb"
                src={cover}
                alt={treasure.name}
                loading="lazy"
                onError={(e) => applyImageFallback(e, treasure.name)}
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
        onNavigate={startRoute}
        onClose={() => setGuideTreasure(null)}
      />
    </div>
  )
}

export default Map
