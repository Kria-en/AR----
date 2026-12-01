import { IS_WEAPP } from '../config';
import type { VisionResult, VisionStatus } from '../types';
import { request } from './request';
import mockStatus from '../data/visionStatus';
import mockRecognize from '../data/recognize';

export async function fetchVisionStatus(): Promise<VisionStatus> {
  if (!IS_WEAPP) return mockStatus();
  return request<VisionStatus>('/vision/status');
}

/**
 * 上传一帧画面做服务端识别。
 * @param image dataURL 形式的图片帧
 * @param candidateIds 地理围栏内的候选宝藏 ID，缺省则按当前校区全量识别
 */
export async function recognizeFrame(
  image: string,
  candidateIds?: string[]
): Promise<VisionResult> {
  if (!IS_WEAPP) return mockRecognize();
  return request<VisionResult>(
    '/vision/recognize',
    {
      method: 'POST',
      data: candidateIds && candidateIds.length > 0 ? { image, candidateIds } : { image },
      timeout: 30000
    }
  );
}
