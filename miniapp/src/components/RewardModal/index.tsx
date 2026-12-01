import React from 'react';
import { View, Text, Button } from '@tarojs/components';
import ChestAnimation from '../ChestAnimation';
import styles from './index.module.scss';

interface RewardModalProps {
  visible: boolean;
  treasureName: string;
  awardedPoints: number;
  multiplier: number;
  alreadyUnlocked: boolean;
  newAchievements?: Array<{ name: string }>;
  onClose: () => void;
}

const RewardModal: React.FC<RewardModalProps> = ({
  visible,
  treasureName,
  awardedPoints,
  multiplier,
  alreadyUnlocked,
  newAchievements = [],
  onClose
}) => {
  if (!visible) return null;

  return (
    <View className={styles.mask}>
      <View className={styles.card}>
        <ChestAnimation open={!alreadyUnlocked} locked={alreadyUnlocked} />

        <Text className={styles.title}>{alreadyUnlocked ? '已经领取过' : '开箱成功'}</Text>
        <Text className={styles.treasureName}>{treasureName}</Text>

        {alreadyUnlocked ? (
          <Text className={styles.tip}>这个宝藏的积分不会重复发放</Text>
        ) : (
          <>
            <View className={styles.pointsRow}>
              <Text className={styles.pointsSign}>+</Text>
              <Text className={styles.pointsValue}>{awardedPoints}</Text>
              <Text className={styles.pointsUnit}>积分</Text>
            </View>
            {multiplier > 1 && (
              <Text className={styles.tip}>活动加成 ×{multiplier}</Text>
            )}
            {newAchievements.length > 0 && (
              <View className={styles.achievements}>
                {newAchievements.map((item) => (
                  <Text key={item.name} className={styles.achievementItem}>
                    解锁成就 · {item.name}
                  </Text>
                ))}
              </View>
            )}
          </>
        )}

        <Button className={styles.closeBtn} onClick={onClose}>
          继续寻宝
        </Button>
      </View>
    </View>
  );
};

export default RewardModal;
