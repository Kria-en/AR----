// 地理距离工具：Haversine 公式，返回米
const EARTH_RADIUS = 6371000;

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

function hasCoords(point) {
  return (
    point &&
    typeof point.lat === 'number' &&
    typeof point.lng === 'number' &&
    !Number.isNaN(point.lat) &&
    !Number.isNaN(point.lng)
  );
}

function haversine(lat1, lng1, lat2, lng2) {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS * c;
}

/**
 * 计算两点距离（米）。任一点无效时返回 null。
 */
function distanceMeters(from, to) {
  if (!hasCoords(from) || !hasCoords(to)) return null;
  return haversine(from.lat, from.lng, to.lat, to.lng);
}

module.exports = { haversine, distanceMeters, hasCoords };
