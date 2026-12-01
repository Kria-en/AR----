import React, { useCallback, useState } from 'react';
import { View, Text, Button } from '@tarojs/components';
import Taro, { useDidShow } from '@tarojs/taro';
import styles from './index.module.scss';
import { fetchMe, logout } from '@/services/auth';
import { fetchVisionStatus } from '@/services/vision';
import { getStoredUser, getToken } from '@/services/request';
import type { User, VisionStatus } from '@/types';

const MinePage: React.FC = () => {
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<VisionStatus | null>(null);

  const load = useCallback(async () => {
    setUser(getStoredUser());
    if (getToken()) {
      try {
        const me = await fetchMe();
        setUser(me);
      } catch (err) {
        console.error('[Mine] 获取用户信息失败', err);
      }
    }
    try {
      const visionStatus = await fetchVisionStatus();
      setStatus(visionStatus);
    } catch (err) {
      console.error('[Mine] 获取识别服务状态失败', err);
    }
  }, []);

  useDidShow(() => {
    load();
  });

  const goLogin = () => {
    Taro.navigateTo({ url: '/pages/login/index' });
  };

  const handleLogout = async () => {
    const res = await Taro.showModal({
      title: '退出登录',
      content: '退出后需要重新登录才能继续寻宝',
      confirmColor: '#f0b429'
    });
    if (!res.confirm) return;
    await logout();
    setUser(null);
    Taro.showToast({ title: '已退出登录', icon: 'none' });
    Taro.switchTab({ url: '/pages/index/index' });
  };

  return (
    <View className={styles.page}>
      <View className={styles.profile}>
        <View className={styles.avatar}>
          <Text className={styles.avatarText}>{user ? user.nickname.slice(0, 1) : '?'}</Text>
        </View>
        <View className={styles.profileBody}>
          <Text className={styles.nickname}>{user ? user.nickname : '未登录'}</Text>
          <Text className={styles.account}>
            {user ? `@${user.username}` : '登录后同步积分与解锁进度'}
          </Text>
        </View>
        {user ? (
          <View className={styles.pointsBox}>
            <Text className={styles.pointsValue}>{user.points}</Text>
            <Text className={styles.pointsLabel}>积分</Text>
          </View>
        ) : (
          <Text className={styles.loginLink} onClick={goLogin}>
            去登录
          </Text>
        )}
      </View>

      <View className={styles.card}>
        <View className={styles.cardHeader}>
          <Text className={styles.cardTitle}>识别服务</Text>
          <Text className={status ? styles.tagOnline : styles.tagOffline}>
            {status ? '在线' : '离线'}
          </Text>
        </View>
        <View className={styles.row}>
          <Text className={styles.rowLabel}>识别模型</Text>
          <Text className={styles.rowValue}>{status ? status.model : '--'}</Text>
        </View>
        <View className={styles.row}>
          <Text className={styles.rowLabel}>推理后端</Text>
          <Text className={styles.rowValue}>{status ? status.backend : '--'}</Text>
        </View>
        <View className={styles.row}>
          <Text className={styles.rowLabel}>已缓存特征</Text>
          <Text className={styles.rowValue}>{status ? `${status.vectors} 条` : '--'}</Text>
        </View>
      </View>

      <View className={styles.card}>
        <View className={styles.row}>
          <Text className={styles.rowLabel}>已解锁宝藏</Text>
          <Text className={styles.rowValue}>{user ? user.unlockedTreasures?.length || 0 : '--'}</Text>
        </View>
        <View className={styles.row}>
          <Text className={styles.rowLabel}>学号</Text>
          <Text className={styles.rowValue}>{user?.studentId || '--'}</Text>
        </View>
      </View>

      {user ? (
        <Button className={styles.logoutBtn} onClick={handleLogout}>
          退出登录
        </Button>
      ) : (
        <Button className={styles.loginBtn} onClick={goLogin}>
          登录账号
        </Button>
      )}
    </View>
  );
};

export default MinePage;
