import Taro from '@tarojs/taro';
import { API_BASE } from '../config';
import type { User } from '../types';

const TOKEN_KEY = 'token';
const USER_KEY = 'user';
const SCHOOL_KEY = 'schoolId';

export function getToken(): string {
  return Taro.getStorageSync(TOKEN_KEY) || '';
}

export function getStoredUser(): User | null {
  return Taro.getStorageSync(USER_KEY) || null;
}

export function setAuth(token: string, user: User) {
  Taro.setStorageSync(TOKEN_KEY, token);
  Taro.setStorageSync(USER_KEY, user);
  if (user.schoolId) Taro.setStorageSync(SCHOOL_KEY, user.schoolId);
}

export function updateStoredUser(user: User) {
  Taro.setStorageSync(USER_KEY, user);
}

export function clearAuth() {
  Taro.removeStorageSync(TOKEN_KEY);
  Taro.removeStorageSync(USER_KEY);
  Taro.removeStorageSync(SCHOOL_KEY);
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  data?: Record<string, any>;
  timeout?: number;
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const header: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) header.Authorization = `Bearer ${token}`;
  const schoolId = Taro.getStorageSync(SCHOOL_KEY);
  if (schoolId) header['X-School-Id'] = String(schoolId);

  let res: any;
  try {
    res = await Taro.request({
      url: `${API_BASE}${path}`,
      method: options.method || 'GET',
      data: options.data,
      header,
      timeout: options.timeout || 20000
    });
  } catch (err) {
    console.error('[API] 网络异常', path, err);
    throw new Error('网络连接失败，请确认后端已启动');
  }

  if (res.statusCode === 401) {
    clearAuth();
    Taro.reLaunch({ url: '/pages/login/index' });
    throw new Error('登录已失效，请重新登录');
  }

  if (res.statusCode >= 400) {
    console.error('[API] 请求失败', path, res.statusCode, res.data);
    const error = new Error((res.data && res.data.error) || '请求失败') as Error & {
      code?: string;
    };
    error.code = res.data && res.data.code;
    throw error;
  }

  return res.data as T;
}
