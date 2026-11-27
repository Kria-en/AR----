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
  onSelectTreasure,
  height = 320
}) {
  const containerRef = useRef(null)
  const mapRef = useRef(null)
  const markersRef = useRef([])
  const onSelectRef = useRef(onSelectTreasure)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    onSelectRef.current = onSelectTreasure
  }, [onSelectTreasure])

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
          map.addControl(new AMap.ToolBar({ position: 'RB' }))
        } catch (err) {
          // 控件加载失败不影响地图主体
        }
        mapRef.current = map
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

      const content = document.createElement('div')
      content.className = `campus-marker ${unlocked ? 'is-unlocked' : ''}`
      const icon = document.createElement('span')
      icon.textContent = unlocked ? '✓' : '★'
      const label = document.createElement('em')
      label.textContent = treasure.name
      content.append(icon, label)

      const marker = new AMap.Marker({
        position: [loc.lng, loc.lat],
        content,
        offset: new AMap.Pixel(-16, -16),
        zIndex: unlocked ? 110 : 100,
        title: treasure.name
      })
      marker.on('click', () => onSelectRef.current?.(treasure))
      marker.setMap(map)
      markersRef.current.push(marker)
    })

    if (userCoords && typeof userCoords.lat === 'number' && typeof userCoords.lng === 'number') {
      const dot = document.createElement('div')
      dot.className = 'campus-user-dot'
      const marker = new AMap.Marker({
        position: [userCoords.lng, userCoords.lat],
        content: dot,
        offset: new AMap.Pixel(-10, -10),
        zIndex: 120
      })
      marker.setMap(map)
      markersRef.current.push(marker)
    }

    return () => {
      markersRef.current.forEach((marker) => marker.setMap(null))
      markersRef.current = []
    }
  }, [ready, treasures, unlockedIds, userCoords])

  return (
    <div className="campus-map" style={{ height }}>
      <div ref={containerRef} className="campus-map-canvas" />
      {error && <div className="campus-map-tip">{error}</div>}
    </div>
  )
}

export default CampusMap
