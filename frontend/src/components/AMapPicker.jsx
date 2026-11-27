import { useEffect, useRef, useState } from 'react'
import { loadAMap } from '../services/amap'

/**
 * 高德地图选点：点击地图回填坐标（GCJ-02）。
 * 用于后台设置校园中心与宝藏位置。
 */
function AMapPicker({ amapKey, securityCode, center, zoom = 16, value, onChange, height = 240 }) {
  const containerRef = useRef(null)
  const mapRef = useRef(null)
  const markerRef = useRef(null)
  const onChangeRef = useRef(onChange)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    onChangeRef.current = onChange
  }, [onChange])

  useEffect(() => {
    if (!amapKey) return undefined
    let disposed = false
    setError('')

    loadAMap({ key: amapKey, securityCode })
      .then((AMap) => {
        if (disposed || !containerRef.current || mapRef.current) return
        const initial = value && typeof value.lat === 'number'
          ? [value.lng, value.lat]
          : center
            ? [center.lng, center.lat]
            : [116.39747, 39.908823]
        const map = new AMap.Map(containerRef.current, {
          zoom,
          center: initial,
          viewMode: '2D',
          resizeEnable: true
        })
        map.on('click', (event) => {
          const lng = event.lnglat.getLng()
          const lat = event.lnglat.getLat()
          onChangeRef.current?.({ lat, lng })
        })
        mapRef.current = map
        setReady(true)
      })
      .catch(() => {
        if (!disposed) setError('地图加载失败，请检查高德 Key 与安全密钥')
      })

    return () => {
      disposed = true
      if (mapRef.current) {
        mapRef.current.destroy()
        mapRef.current = null
      }
      markerRef.current = null
      setReady(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amapKey, securityCode])

  // 选点标记
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready || !window.AMap) return
    const AMap = window.AMap

    if (!value || typeof value.lat !== 'number' || typeof value.lng !== 'number') {
      if (markerRef.current) {
        markerRef.current.setMap(null)
        markerRef.current = null
      }
      return
    }

    if (!markerRef.current) {
      const content = document.createElement('div')
      content.className = 'campus-marker is-unlocked'
      const icon = document.createElement('span')
      icon.textContent = '★'
      content.appendChild(icon)
      markerRef.current = new AMap.Marker({
        position: [value.lng, value.lat],
        content,
        offset: new AMap.Pixel(-16, -16),
        zIndex: 120
      })
      markerRef.current.setMap(map)
    } else {
      markerRef.current.setPosition([value.lng, value.lat])
    }
  }, [ready, value])

  return (
    <div className="campus-map" style={{ height }}>
      <div ref={containerRef} className="campus-map-canvas" />
      {error && <div className="campus-map-tip">{error}</div>}
      {!error && ready && (
        <div className="campus-map-hint">点击地图选择坐标</div>
      )}
    </div>
  )
}

export default AMapPicker
