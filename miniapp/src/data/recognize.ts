import type { VisionResult } from '../types';

// 模拟服务端识别：预览环境固定命中图书馆，便于查看识别结果界面
export default function mockRecognize(): Promise<VisionResult> {
  return new Promise((resolve) => {
    setTimeout(() => {
      resolve({
        best: {
          treasureId: 't-001',
          name: '图书馆',
          score: 0.9132,
          threshold: 0.72
        },
        top3: [
          { treasureId: 't-001', name: '图书馆', score: 0.9132, threshold: 0.72 },
          { treasureId: 't-003', name: '校史馆', score: 0.5712, threshold: 0.72 },
          { treasureId: 't-005', name: '综合楼', score: 0.4388, threshold: 0.72 }
        ],
        candidates: 10,
        costMs: 412
      });
    }, 600);
  });
}
