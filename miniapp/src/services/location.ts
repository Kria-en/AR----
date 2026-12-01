import Taro from '@tarojs/taro';
import { IS_WEAPP } from '../config';
import type { Coords } from '../utils/geo';

let cached: { coords: Coords; at: number } | null = null;
const CACHE_TTL = 30 * 1000;

/**
 * 获取当前定位：type 固定为 gcj02，与后端宝藏坐标（GCJ-02）保持同一坐标系。
 * 未授权或获取失败返回 null，由调用方降级为不启用围栏。
 */
export async function getCoords(force = false): Promise<Coords | null> {
  if (!IS_WEAPP) return null;
  if (!force && cached && Date.now() - cached.at < CACHE_TTL) return cached.coords;

  try {
    const res = await Taro.getLocation({ type: 'gcj02', isHighAccuracy: true });
    const coords = { lat: res.latitude, lng: res.longitude };
    cached = { coords, at: Date.now() };
    return coords;
  } catch (err) {
    console.error('[Location] 获取定位失败', err);
    return null;
  }
}

export function clearLocationCache() {
  cached = null;
}
