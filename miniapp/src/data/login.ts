import type { LoginResult, User } from '../types';

const mockUser: User = {
  id: 'mock-user',
  username: 'demo',
  nickname: '寻宝新手',
  points: 128,
  studentId: '20240001',
  schoolId: 'mock-school',
  role: 'user'
};

export default function mockLogin(params: Record<string, any> = {}): LoginResult {
  return {
    token: 'mock-token',
    user: {
      ...mockUser,
      username: String(params.username || mockUser.username)
    }
  };
}
