import { useState, useEffect, useMemo, useRef } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { io } from 'socket.io-client'
import { api } from '../services/api'
import { getToken } from '../services/authStorage'
import { useSchool } from '../context/SchoolContext'
import { distanceMeters, formatDistance } from '../services/geo'
import { wgs84ToGcj02 } from '../services/coord'
import CampusMap from '../components/CampusMap'
import CampusSketchMap from '../components/CampusSketchMap'
import Icon from '../components/Icon'
import AIGuide from '../components/AIGuide'
import MemoryPanel from '../components/MemoryPanel'
import Skeleton from '../components/Skeleton'
import EmptyState from '../components/EmptyState'
import { applyImageFallback, landmarkFallback } from '../utils/image'
import '../styles/exploration.css'

function Map() {
  const navigate = useNavigate()
  const location = useLocation()
  const { id: routeActivityId = '' } = useParams()
  // 活动地图复用同一页面：/activities/:id/map 只展示该活动的宝藏
  const activityMode = Boolean(routeActivityId)
  const { currentSchool } = useSchool()
  const [treasures, setTreasures] = useState([])
  const [activity, setActivity] = useState(null)
  // 进行中的活动：用于给活动限定宝藏加「限时」标记并置顶
  const [activeActivities, setActiveActivities] = useState([])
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
  // 地图默认只突出当前选中的地标名称，避免小屏标签重叠；列表默认收起，可展开查看
  const [activeId, setActiveId] = useState('')
  const [listOpen, setListOpen] = useState(false)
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
  }, [schoolKey, routeActivityId])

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
    setActiveId(String(treasure._id))
    if (!getToken()) {
      navigate(`/login?redirect=${encodeURIComponent('/map')}`)
      return
    }
    setMemoryTreasure(treasure)
  }

  const loadData = async () => {
    try {
      const [treasureList, activityList] = await Promise.all([
        activityMode ? api.activities.treasures(routeActivityId) : api.treasures.list(),
        api.activities.active().catch(() => [])
      ])
      // 游客不请求个人信息，解锁态按空处理
      const userData = getToken() ? await api.users.me().catch(() => null) : null
      const activities = Array.isArray(activityList) ? activityList : []
      setTreasures(Array.isArray(treasureList) ? treasureList : [])
      setActiveActivities(activityMode ? [] : activities)
      setActivity(
        activityMode
          ? activities.find((item) => String(item._id) === String(routeActivityId)) || null
          : null
      )
      // 优先使用当前刷新周期内有效的解锁，历史解锁只用于统计
      setUnlockedTreasures(
        userData?.activeUnlockedTreasures || userData?.unlockedTreasures || []
      )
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
  const hasAmapKey = Boolean(currentSchool && currentSchool.amapKey)
  // 路线目标优先作为地图上唯一显示名称的地标
  const mapActiveId = routeTarget ? String(routeTarget._id) : activeId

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

  // 活动 ID → 进行中活动，宝藏列表用它判断是否为限时活动的专属宝藏
  const activityMap = useMemo(
    // 组件名 Map 会遮蔽全局 Map 构造器，这里显式取内置 Map
    () => new globalThis.Map(activeActivities.map((activity) => [String(activity._id), activity])),
    [activeActivities]
  )
  // 宝藏 ID → 限定它的进行中活动：包含宝藏自带的 activityId 与活动配置的适用宝藏
  const limitedTreasureMap = useMemo(() => {
    const map = new globalThis.Map()
    activeActivities.forEach((activity) => {
      ;(activity.treasureIds || []).forEach((id) => {
        const key = String(id)
        if (!map.has(key)) map.set(key, activity)
      })
    })
    return map
  }, [activeActivities])

  // 宝藏是否属于进行中的限时活动，返回对应活动用于展示名称与截止时间
  const limitedActivityOf = (treasure) => {
    if (treasure.activityId) {
      const own = activityMap.get(String(treasure.activityId))
      if (own) return own
    }
    return limitedTreasureMap.get(String(treasure._id)) || null
  }

  // 宝藏点搜索：输入即按名称/描述过滤，学「找教室」式快速定位
  const queryTrim = query.trim().toLowerCase()
  const filteredTreasures = useMemo(() => {
    const list = queryTrim
      ? treasures.filter(
          (treasure) =>
            String(treasure.name || '').toLowerCase().includes(queryTrim) ||
            String(treasure.description || '').toLowerCase().includes(queryTrim)
        )
      : treasures
    // 活动限定宝藏排在常驻宝藏前面；活动结束后自动恢复原顺序
    const isLimited = (treasure) => {
      if (treasure.activityId && activityMap.has(String(treasure.activityId))) return true
      return limitedTreasureMap.has(String(treasure._id))
    }
    return [...list].sort((a, b) => Number(isLimited(b)) - Number(isLimited(a)))
  }, [treasures, queryTrim, activityMap, limitedTreasureMap])

  // 一旦开始搜索就展开下方列表，匹配结果不用再多点一次
  useEffect(() => {
    if (query.trim()) setListOpen(true)
  }, [query])

  return (
    <div className="page exploration exploration-map">
      <div className="ex-map-top">
        <div className="ex-map-row">
          {activityMode && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => navigate(`/activities/${routeActivityId}`)}
            >
              返回活动
            </button>
          )}
          <div className="ex-map-school">
            <strong>
              {activityMode
                ? activity?.name || '活动地图'
                : currentSchool?.name || '我的校园'}
            </strong>
            <span>
              {activityMode
                ? activity
                  ? `活动宝藏 · 截止 ${new Date(activity.endAt).toLocaleDateString('zh-CN')}`
                  : '活动限定宝藏'
                : hasAmapKey
                  ? '高德实景地图'
                  : '示意地图 · 未配置高德 Key'}
            </span>
          </div>
          <button
            type="button"
            className="ex-locate"
            onClick={locateMe}
            disabled={locating}
            aria-label="定位到我的位置"
          >
            <Icon name="location" size={16} />
            {locating ? '定位中…' : '定位'}
          </button>
        </div>

        <div className="ex-search">
          <Icon name="search" size={17} />
          <input
            value={query}
            placeholder="搜索宝藏点（名称 / 描述）"
            onChange={(event) => setQuery(event.target.value)}
            aria-label="搜索宝藏点"
          />
          {query && (
            <button type="button" className="ex-search-clear" onClick={() => setQuery('')}>
              清除
            </button>
          )}
        </div>

        <p className="ex-map-status">
          <span className={`ex-dot${coords ? ' is-on' : ''}`} aria-hidden="true" />
          {locating ? '定位中…' : coords ? '定位已开启' : '定位未开启'}
          <span className="ex-sep">·</span>
          已解锁 {unlockedCount}/{totalCount}
          {locateError && <em className="ex-map-error">{locateError}</em>}
        </p>
      </div>

      <div className="ex-map-body" ref={mapCardRef}>
        {hasAmapKey ? (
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
            activeId={mapActiveId}
            routeTarget={routeTarget}
            routeOrigin={routeOrigin}
            routeSeq={routeSeq}
            onRouteState={setRouteState}
            height="100%"
          />
        ) : (
          <CampusSketchMap
            treasures={treasures}
            unlockedIds={unlockedTreasures}
            userCoords={coordsGcj}
            userName={selfName}
            center={currentSchool ? currentSchool.center : null}
            onSelectTreasure={openTreasure}
            height="100%"
          />
        )}

        {!hasAmapKey && (
          <p className="ex-map-note">
            {routeTarget
              ? '当前为示意地图，配置高德 Key 后可显示步行路线。'
              : '当前为示意地图，配置高德 Key 后可显示真实校园地图。'}
          </p>
        )}

        {routeBar && <div className="ex-map-route">{routeBar}</div>}

        <div className={`ex-sheet${listOpen ? ' is-open' : ''}`}>
          <button
            type="button"
            className="ex-sheet-handle"
            onClick={() => setListOpen((open) => !open)}
            aria-expanded={listOpen}
          >
            <span className="ex-sheet-title">{activityMode ? '活动宝藏点' : '附近宝藏'}</span>
            <span className="ex-sheet-count">
              {queryTrim
                ? `${filteredTreasures.length}/${totalCount} 匹配`
                : `${totalCount} 处 · 点开看名称`}
            </span>
            <Icon name="chevron" size={14} />
          </button>

          {listOpen && (
            <div className="ex-sheet-body">
              {!hasAmapKey && (
                <div className="sketch-legend ex-sketch-legend">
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
                </div>
              )}

              {loading ? (
                <Skeleton rows={3} />
              ) : treasures.length === 0 ? (
                <EmptyState
                  icon="map"
                  title={activityMode ? '该活动暂无宝藏点' : '暂无宝藏点'}
                  text={
                    activityMode
                      ? '活动管理员尚未配置活动宝藏，稍后再来看看'
                      : '管理员发布后即可在地图上看到'
                  }
                />
              ) : filteredTreasures.length === 0 ? (
                <EmptyState
                  icon="search"
                  title="没找到匹配的宝藏点"
                  text="换个关键词，或点「清除」查看全部"
                />
              ) : (
                filteredTreasures.map((treasure) => {
                  const unlocked = isUnlocked(treasure._id)
                  const limitedActivity = limitedActivityOf(treasure)
                  const dist =
                    coordsGcj && treasure.location
                      ? distanceMeters(coordsGcj, treasure.location)
                      : null
                  const cover = treasure.image || landmarkFallback(treasure.name)
                  const active = String(treasure._id) === String(mapActiveId)
                  return (
                    <div
                      key={treasure._id}
                      className={`map-item${unlocked ? ' unlocked' : ''}${active ? ' is-active' : ''}`}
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
                          <div className="map-name">
                            {treasure.name}
                            {limitedActivity && (
                              <span className="badge badge-warn map-limited">限时</span>
                            )}
                          </div>
                          {unlocked && <span className="badge badge-success">已解锁</span>}
                        </div>
                        <div className="map-desc">{treasure.description}</div>
                        <div className="meta-row">
                          {limitedActivity && (
                            <span className="ex-limited">
                              {limitedActivity.name} · 截止{' '}
                              {new Date(limitedActivity.endAt).toLocaleDateString('zh-CN', {
                                month: 'numeric',
                                day: 'numeric'
                              })}
                            </span>
                          )}
                          <span>
                            <Icon name="star" size={13} /> 难度 {treasure.difficulty || 1}
                          </span>
                          <span className="ex-gold">+{treasure.rewardPoints} 积分</span>
                          {dist !== null && (
                            <span>
                              <Icon name="location" size={13} /> {formatDistance(dist)}
                            </span>
                          )}
                          <span>
                            <Icon name="sparkles" size={13} /> AI 向导
                          </span>
                        </div>
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          )}
        </div>
      </div>

      <MemoryPanel
        open={Boolean(memoryTreasure)}
        treasure={memoryTreasure}
        activityId={activityMode ? routeActivityId : ''}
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
