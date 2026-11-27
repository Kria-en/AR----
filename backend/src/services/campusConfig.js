// 校园/校区配置参数清洗：供 /api/campus/config 与后续多校区接口复用。
const DEFAULT_CENTER = { lat: 39.908823, lng: 116.39747 };
const DEFAULT_NAME = '我的校园';

function toNumber(value) {
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

/**
 * 校验并清洗校区配置。
 * 返回 { ok:true, value } 或 { ok:false, code, message }。
 */
function sanitizeCampusConfig(body = {}) {
  const lat = toNumber(body.center && body.center.lat);
  const lng = toNumber(body.center && body.center.lng);
  const zoom = toNumber(body.zoom);

  if (lat === null || lat < -90 || lat > 90) {
    return { ok: false, code: 'INVALID_LAT', message: '纬度不合法' };
  }
  if (lng === null || lng < -180 || lng > 180) {
    return { ok: false, code: 'INVALID_LNG', message: '经度不合法' };
  }
  if (zoom === null || zoom < 3 || zoom > 20) {
    return { ok: false, code: 'INVALID_ZOOM', message: '缩放级别需在 3-20 之间' };
  }

  return {
    ok: true,
    value: {
      name: String(body.name || '').trim().slice(0, 40) || DEFAULT_NAME,
      center: { lat, lng },
      zoom: Math.round(zoom),
      amapKey: String(body.amapKey || '').trim(),
      amapSecurityCode: String(body.amapSecurityCode || '').trim()
    }
  };
}

module.exports = { sanitizeCampusConfig, DEFAULT_CENTER, DEFAULT_NAME };
