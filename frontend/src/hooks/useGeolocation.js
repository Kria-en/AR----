import { useEffect, useState } from 'react'

// 定位与罗盘：返回浏览器原始 GPS（WGS-84）与设备朝向
export function useGeolocation() {
  const [coords, setCoords] = useState(null)
  const [heading, setHeading] = useState(null)

  useEffect(() => {
    let watchId = null
    if (navigator.geolocation) {
      watchId = navigator.geolocation.watchPosition(
        (pos) => setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        () => {},
        { enableHighAccuracy: true, maximumAge: 10000, timeout: 8000 }
      )
    }

    const onOrient = (e) => {
      let h = null
      if (typeof e.webkitCompassHeading === 'number') h = e.webkitCompassHeading
      else if (typeof e.alpha === 'number') h = (360 - e.alpha) % 360
      if (h !== null && !Number.isNaN(h)) setHeading(h)
    }
    window.addEventListener('deviceorientationabsolute', onOrient, true)
    window.addEventListener('deviceorientation', onOrient, true)

    return () => {
      if (watchId !== null && navigator.geolocation) navigator.geolocation.clearWatch(watchId)
      window.removeEventListener('deviceorientationabsolute', onOrient, true)
      window.removeEventListener('deviceorientation', onOrient, true)
    }
  }, [])

  return { coords, heading }
}
