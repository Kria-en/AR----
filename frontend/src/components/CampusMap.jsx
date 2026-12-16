import { useEffect, useRef, useState } from 'react'
import { loadAMap } from '../services/amap'

/**
 * 高德真实校园地图：展示宝藏点与用户位置。
 * 坐标均为 GCJ-02。
 */
function CampusMap({
  amapKey,
  securityCode,
  center,
  zoom = 16,
  treasures = [],
  unlockedIds = [],
  userCoords = null,
  userName = '',
  focusSignal = 0,
  teammates = [],
  onSelectTreasure,
  // 当前选中的宝藏：只有它的名称会显示在地图上，避免小屏标签互相重叠
  activeId = '',
  // 步行路线：路线目标点、起点快照、请求序号（序号变化即重新规划）
  routeTarget = null,
  routeOrigin = null,
  routeSeq = 0,
  onRouteState,
  height = 320
}) {
  const containerRef = useRef(null)
  const mapRef = useRef(null)
  const markersRef = useRef([])
  const walkingRef = useRef(null)
  const onSelectRef = useRef(onSelectTreasure)
  const onRouteStateRef = useRef(onRouteState)
  const autoCenteredRef = useRef(false)
  const lastFocusRef = useRef(0)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    onSelectRef.current = onSelectTreasure
  }, [onSelectTreasure])

  useEffect(() => {
    onRouteStateRef.current = onRouteState
  }, [onRouteState])

  // 初始化地图（Key 变化时重建）
  useEffect(() => {
    if (!amapKey) return undefined
    let disposed = false
    setError('')

    loadAMap({ key: amapKey, securityCode })
      .then((AMap) => {
        if (disposed || !containerRef.current || mapRef.current) return
        const map = new AMap.Map(containerRef.current, {
          zoom,
          center: [center.lng, center.lat],
          viewMode: '2D',
          resizeEnable: true
        })
        try {
          map.addControl(new AMap.Scale())
          // 缩放控件抬高到「附近宝藏」抽屉(handle 56px + 间距 16px)上方，避免被遮挡；
          // 放左侧是为了避开右侧悬浮的消息/通知按钮（固定 right:16px、bottom:nav-h+16/72px）
          map.addControl(new AMap.ToolBar({ position: { bottom: '72px', left: '10px' } }))
        } catch (err) {
          // 控件加载失败不影响地图主体
        }
        mapRef.current = map
        autoCenteredRef.current = false
        lastFocusRef.current = 0
        setReady(true)
      })
      .catch(() => {
        if (!disposed) {
          setError('地图加载失败，请检查高德 Key、安全密钥与域名白名单')
        }
      })

    return () => {
      disposed = true
      if (mapRef.current) {
        mapRef.current.destroy()
        mapRef.current = null
      }
      markersRef.current = []
      walkingRef.current = null
      setReady(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amapKey, securityCode])

  // 宝藏点与用户位置标记
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready || !window.AMap) return undefined
    const AMap = window.AMap
    const unlockedSet = new Set((unlockedIds || []).map(String))

    markersRef.current.forEach((marker) => marker.setMap(null))
    markersRef.current = []

    treasures.forEach((treasure) => {
      const loc = treasure.location
      if (!loc || typeof loc.lat !== 'number' || typeof loc.lng !== 'number') return
      const unlocked = unlockedSet.has(String(treasure._id))
      const active = activeId !== '' && String(treasure._id) === String(activeId)

      const content = document.createElement('div')
      content.className = `campus-marker${unlocked ? ' is-unlocked' : ''}${active ? ' is-active' : ''}`
      const icon = document.createElement('span')
      icon.textContent = unlocked ? '✓' : '★'
      content.append(icon)
      // 默认不显示名称：小屏多个标签会互相遮挡，名称在下方列表中查看
      if (active) {
        const label = document.createElement('em')
        label.textContent = treasure.name
        content.append(label)
      }

      const marker = new AMap.Marker({
        position: [loc.lng, loc.lat],
        content,
        offset: new AMap.Pixel(-16, -16),
        zIndex: active ? 130 : unlocked ? 110 : 100,
        title: treasure.name
      })
      marker.on('click', () => onSelectRef.current?.(treasure))
      marker.setMap(map)
      markersRef.current.push(marker)
    })

    if (userCoords && typeof userCoords.lat === 'number' && typeof userCoords.lng === 'number') {
      const dot = document.createElement('div')
      dot.className = 'campus-user-dot'
      if (userName) {
        const name = document.createElement('em')
        name.textContent = userName
        dot.append(name)
      }
      const marker = new AMap.Marker({
        position: [userCoords.lng, userCoords.lat],
        content: dot,
        offset: new AMap.Pixel(-10, -10),
        zIndex: 120
      })
      marker.setMap(map)
      markersRef.current.push(marker)
    }

    // 同队队员位置
    teammates.forEach((mate) => {
      if (typeof mate.lat !== 'number' || typeof mate.lng !== 'number') return
      const dot = document.createElement('div')
      dot.className = 'campus-mate-dot'
      const label = document.createElement('em')
      label.textContent = mate.nickname || '队友'
      dot.append(label)
      const marker = new AMap.Marker({
        position: [mate.lng, mate.lat],
        content: dot,
        offset: new AMap.Pixel(-10, -10),
        zIndex: 125,
        title: mate.nickname || '队友'
      })
      marker.setMap(map)
      markersRef.current.push(marker)
    })

    return () => {
      markersRef.current.forEach((marker) => marker.setMap(null))
      markersRef.current = []
    }
  }, [ready, treasures, unlockedIds, userCoords, userName, teammates, activeId])

  // 首次获得定位时自动居中；点击“定位”按钮时通过 focusSignal 再次居中
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready || !userCoords) return
    if (typeof userCoords.lat !== 'number' || typeof userCoords.lng !== 'number') return
    const target = [userCoords.lng, userCoords.lat]
    const triggered = focusSignal > 0 && focusSignal !== lastFocusRef.current
    if (triggered) {
      lastFocusRef.current = focusSignal
      map.setZoomAndCenter(17, target)
      autoCenteredRef.current = true
      return
    }
    if (!autoCenteredRef.current) {
      autoCenteredRef.current = true
      map.setZoomAndCenter(17, target)
    }
  }, [ready, userCoords, focusSignal])

  // 步行路线：地图就绪后按需加载 AMap.Walking，起点使用点击导航时的定位快照
  useEffect(() => {
    const map = mapRef.current
    const clearWalking = () => {
      if (walkingRef.current) {
        try {
          walkingRef.current.clear()
        } catch (err) {
          // 地图实例已销毁时忽略
        }
        walkingRef.current = null
      }
    }
    if (!map || !ready || !window.AMap) return undefined

    const target = routeTarget && routeTarget.location
    const hasRoute =
      Boolean(routeTarget) &&
      Boolean(routeOrigin) &&
      target &&
      typeof target.lat === 'number' &&
      typeof target.lng === 'number'
    if (!hasRoute) {
      clearWalking()
      return undefined
    }

    let disposed = false
    const AMap = window.AMap
    const notify = (state) => {
      if (!disposed) onRouteStateRef.current?.(state)
    }
    notify({ status: 'loading', text: '正在规划步行路线…' })

    const plan = (Walking) => {
      if (disposed) return
      clearWalking()
      const walking = new Walking({ map, autoFitView: true })
      walkingRef.current = walking
      // 起终点均为 GCJ-02，与地图、宝藏坐标一致
      walking.search(
        [routeOrigin.lng, routeOrigin.lat],
        [target.lng, target.lat],
        (status, result) => {
          if (disposed) return
          const route = status === 'complete' && result && result.routes ? result.routes[0] : null
          if (!route) {
            notify({ status: 'error', text: '步行路线规划失败，请重试' })
            return
          }
          notify({
            status: 'ok',
            distance: typeof route.distance === 'number' ? route.distance : null,
            time: typeof route.time === 'number' ? route.time : null
          })
        }
      )
    }

    if (AMap.Walking) {
      plan(AMap.Walking)
    } else {
      // JS API 单例按需加载插件，不重新注入脚本
      AMap.plugin('AMap.Walking', () => {
        if (disposed) return
        if (AMap.Walking) plan(AMap.Walking)
        else notify({ status: 'error', text: '路线服务加载失败，请重试' })
      })
    }

    return () => {
      disposed = true
      clearWalking()
    }
  }, [ready, routeTarget, routeOrigin, routeSeq])

  return (
    <div className="campus-map" style={{ height }}>
      <div ref={containerRef} className="campus-map-canvas" />
      {error && <div className="campus-map-tip">{error}</div>}
    </div>
  )
}

export default CampusMap
