import React, { useCallback, useState } from 'react';
import { View, Text } from '@tarojs/components';
import Taro, { useDidShow } from '@tarojs/taro';
import styles from './index.module.scss';
import TreasureCard from '@/components/TreasureCard';
import StatCard from '@/components/StatCard';
import { listTreasures } from '@/services/treasure';
import { fetchMe } from '@/services/auth';
import { getStoredUser, getToken } from '@/services/request';
import type { Treasure, User } from '@/types';

const IndexPage: React.FC = () => {
  const [user, setUser] = useState<User | null>(null);
  const [treasures, setTreasures] = useState<Treasure[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listTreasures();
      setTreasures(list);
      setUser(getStoredUser());
      if (getToken()) {
        const me = await fetchMe();
        setUser(me);
      }
    } catch (err) {
      console.error('[Home] 加载首页数据失败', err);
      Taro.showToast({ title: err instanceof Error ? err.message : '加载失败', icon: 'none' });
    } finally {
      setLoading(false);
    }
  }, []);

  useDidShow(() => {
    load();
  });

  const unlockedCount = user?.unlockedTreasures?.length ?? 0;
  const isUnlocked = (id: string) => Boolean(user?.unlockedTreasures?.includes(id));

  const goLogin = () => {
    Taro.navigateTo({ url: '/pages/login/index' });
  };

  const goScan = () => {
    Taro.switchTab({ url: '/pages/scan/index' });
  };

  return (
    <View className={styles.page}>
      <View className={styles.hero}>
        <Text className={styles.heroTitle}>校园 AR 寻宝</Text>
        <Text className={styles.heroSub}>举起手机，发现藏在校园里的宝藏</Text>
        <View className={styles.heroUser} onClick={goLogin}>
          <Text className={styles.heroUserText}>
            {user ? `你好，${user.nickname}` : '点击登录，同步寻宝进度'}
          </Text>
          <Text className={styles.heroUserArrow}>{user ? '›' : '登录 ›'}</Text>
        </View>
      </View>

      <View className={styles.stats}>
        <StatCard label="我的积分" value={user ? user.points : '--'} accent />
        <StatCard label="宝藏点位" value={treasures.length} />
        <StatCard label="已解锁" value={user ? unlockedCount : '--'} />
      </View>

      <View className={styles.scanEntry} onClick={goScan}>
        <View className={styles.scanIconWrap}>
          <Text className={styles.scanIcon}>◎</Text>
        </View>
        <View className={styles.scanTextWrap}>
          <Text className={styles.scanTitle}>开始 AR 识别</Text>
          <Text className={styles.scanDesc}>对准地标，识别成功即可开启宝箱</Text>
        </View>
        <Text className={styles.scanArrow}>›</Text>
      </View>

      <View className={styles.sectionHeader}>
        <Text className={styles.sectionTitle}>校园宝藏</Text>
        <Text className={styles.sectionCount}>{treasures.length} 个点位</Text>
      </View>

      {loading && treasures.length === 0 ? (
        <View className={styles.empty}>
          <Text className={styles.emptyText}>正在加载宝藏点位…</Text>
        </View>
      ) : (
        treasures.map((item) => (
          <TreasureCard key={item._id} treasure={item} unlocked={isUnlocked(item._id)} />
        ))
      )}

      {!loading && treasures.length === 0 && (
        <View className={styles.empty}>
          <Text className={styles.emptyText}>当前校区还没有宝藏点位</Text>
        </View>
      )}
    </View>
  );
};

export default IndexPage;
