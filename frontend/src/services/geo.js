const EARTH_RADIUS = 6371000

const toRad = (deg) => (deg * Math.PI) / 180

export function haversine(lat1, lng1, lat2, lng2) {
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return EARTH_RADIUS * c
}

export function distanceMeters(from, to) {
  if (!from || !to) return null
  if (typeof from.lat !== 'number' || typeof from.lng !== 'number') return null
  if (typeof to.lat !== 'number' || typeof to.lng !== 'number') return null
  return haversine(from.lat, from.lng, to.lat, to.lng)
}

export function formatDistance(meters) {
  if (meters === null || meters === undefined || Number.isNaN(meters)) return '--'
  if (meters < 1000) return `${Math.round(meters)} m`
  return `${(meters / 1000).toFixed(1)} km`
}

// 从起点指向终点的方位角（0-360，正北为 0）
export function bearing(from, to) {
  if (!from || !to) return null
  const lat1 = toRad(from.lat)
  const lat2 = toRad(to.lat)
  const dLng = toRad(to.lng - from.lng)
  const y = Math.sin(dLng) * Math.cos(lat2)
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng)
  const deg = (Math.atan2(y, x) * 180) / Math.PI
  return (deg + 360) % 360
}
