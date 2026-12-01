import type { User } from '../types';

export default function mockMe(): User {
  return {
    id: 'mock-user',
    username: 'demo',
    nickname: '寻宝新手',
    points: 128,
    studentId: '20240001',
    schoolId: 'mock-school',
    role: 'user'
  };
}
