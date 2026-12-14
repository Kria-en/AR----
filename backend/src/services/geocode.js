// 后端地理编码：使用平台「Web 服务」Key 调用高德 REST，不向前端暴露 Key。
const SystemConfig = require('../models/SystemConfig');

class GeocodeError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

async function geocodeAddress(address) {
  const text = String(address || '').trim();
  if (text.length < 2) {
    throw new GeocodeError('INVALID_ADDRESS', '请填写完整的学校地址');
  }

  const config = await SystemConfig.findOne({ key: 'default' }).lean();
  const key = (config && config.webServiceKey) || '';
  if (!key) {
    throw new GeocodeError(
      'GEOCODE_NOT_CONFIGURED',
      '尚未配置高德 Web 服务 Key，请先在「校区管理」的平台设置中填写'
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const url = new URL('https://restapi.amap.com/v3/geocode/geo');
    url.searchParams.set('key', key);
    url.searchParams.set('address', text);

    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      throw new GeocodeError('GEOCODE_FAILED', '地址解析服务暂不可用');
    }
    const data = await response.json();
    if (data.status !== '1' || !Array.isArray(data.geocodes) || data.geocodes.length === 0) {
      throw new GeocodeError('GEOCODE_FAILED', data.info || '未找到该地址对应的坐标');
    }

    const [lngText, latText] = String(data.geocodes[0].location || '').split(',');
    const lng = Number(lngText);
    const lat = Number(latText);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      throw new GeocodeError('GEOCODE_FAILED', '地址解析结果不合法');
    }
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      throw new GeocodeError('GEOCODE_FAILED', '地址解析结果超出范围');
    }

    return {
      lat,
      lng,
      address: data.geocodes[0].formatted_address || text,
      // 高德地理编码结果自带省份，用于校区按省管理；识别不到时给空字符串
      province: String(data.geocodes[0].province || '').trim().slice(0, 20)
    };
  } catch (error) {
    if (error instanceof GeocodeError) throw error;
    if (error.name === 'AbortError') {
      throw new GeocodeError('GEOCODE_TIMEOUT', '地址解析超时，请稍后重试');
    }
    throw new GeocodeError('GEOCODE_FAILED', '地址解析失败，请检查地址或网络');
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { geocodeAddress, GeocodeError };
