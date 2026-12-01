import { IS_WEAPP } from '../config';
import type { Treasure, UnlockResult } from '../types';
import { request } from './request';
import mockTreasures from '../data/treasures';

export async function listTreasures(): Promise<Treasure[]> {
  if (!IS_WEAPP) return mockTreasures();
  return request<Treasure[]>('/treasures');
}

/**
 * 解锁宝藏：坐标用于后端距离校验，重复领取会返回 alreadyUnlocked。
 */
export async function unlockTreasure(
  treasureId: string,
  coords?: { lat: number; lng: number } | null
): Promise<UnlockResult> {
  if (!IS_WEAPP) {
    return {
      message: '解锁成功',
      alreadyUnlocked: false,
      points: 158,
      awardedPoints: 30,
      multiplier: 1,
      distance: 12,
      newAchievements: []
    };
  }
  return request<UnlockResult>(`/treasures/${treasureId}/unlock`, {
    method: 'POST',
    data: coords ? { lat: coords.lat, lng: coords.lng } : {}
  });
}
