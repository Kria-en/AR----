import Taro from '@tarojs/taro';
import { IS_WEAPP } from '../config';
import type { LoginResult, User } from '../types';
import { clearAuth, request, setAuth, updateStoredUser } from './request';
import mockLogin from '../data/login';
import mockMe from '../data/me';

export interface WxLoginResult extends LoginResult {
  isNewUser?: boolean;
}

export async function login(username: string, password: string): Promise<LoginResult> {
  if (!IS_WEAPP) {
    const result = mockLogin({ username });
    setAuth(result.token, result.user);
    return result;
  }
  // 后端登录接口返回 { token, user }，user.id 为字符串形式的用户 ID
  const result = await request<LoginResult>('/auth/login', {
    method: 'POST',
    data: { username, password }
  });
  setAuth(result.token, result.user);
  return result;
}

/**
 * 微信一键登录：wx.login 取 code，交给后端换 openid 并签发 token。
 * 首次登录会自动创建账号，服务端未配置 AppID/AppSecret 时抛 WX_NOT_CONFIGURED。
 */
export async function wxLogin(): Promise<WxLoginResult> {
  if (!IS_WEAPP) {
    const result = mockLogin({ username: 'wechat' });
    setAuth(result.token, result.user);
    return { ...result, isNewUser: false };
  }
  const { code } = await Taro.login();
  if (!code) throw new Error('微信登录未返回 code');
  const result = await request<WxLoginResult>('/auth/wx-login', {
    method: 'POST',
    data: { code }
  });
  setAuth(result.token, result.user);
  return result;
}

export async function fetchMe(): Promise<User> {
  if (!IS_WEAPP) {
    const user = mockMe();
    updateStoredUser(user);
    return user;
  }
  const user = await request<User & { _id: string }>('/users/me');
  const normalized: User = {
    id: user._id || user.id,
    username: user.username,
    nickname: user.nickname,
    points: user.points,
    studentId: user.studentId,
    schoolId: user.schoolId,
    role: user.role,
    unlockedTreasures: (user.unlockedTreasures || []).map(String)
  };
  updateStoredUser(normalized);
  return normalized;
}

export async function logout() {
  try {
    if (IS_WEAPP) await request('/auth/logout', { method: 'POST' });
  } catch (err) {
    console.error('[Auth] 退出登录接口失败，仍清理本地登录态', err);
  } finally {
    clearAuth();
  }
}
