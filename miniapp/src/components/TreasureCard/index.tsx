import React from 'react';
import { View, Text, Image } from '@tarojs/components';
import type { Treasure } from '../../types';
import styles from './index.module.scss';

interface TreasureCardProps {
  treasure: Treasure;
  unlocked?: boolean;
}

const TreasureCard: React.FC<TreasureCardProps> = ({ treasure, unlocked = false }) => {
  return (
    <View className={styles.card}>
      <Image className={styles.cover} src={treasure.image} mode="aspectFill" />
      <View className={styles.body}>
        <View className={styles.titleRow}>
          <Text className={styles.name}>{treasure.name}</Text>
          <Text className={unlocked ? styles.badgeDone : styles.badge}>
            {unlocked ? '已解锁' : `+${treasure.rewardPoints || 0}`}
          </Text>
        </View>
        <Text className={styles.desc}>{treasure.description}</Text>
        <View className={styles.meta}>
          <Text className={styles.metaText}>难度</Text>
          {[1, 2, 3].map((level) => (
            <View
              key={level}
              className={(treasure.difficulty || 1) >= level ? styles.dotActive : styles.dot}
            />
          ))}
        </View>
      </View>
    </View>
  );
};

export default TreasureCard;
