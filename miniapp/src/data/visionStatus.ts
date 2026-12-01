import type { VisionStatus } from '../types';

export default function mockStatus(): VisionStatus {
  return {
    model: 'mobilenet-v2-1.0',
    backend: 'cpu',
    vectors: 45
  };
}
