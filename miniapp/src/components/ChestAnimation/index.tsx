import React from 'react';
import { View } from '@tarojs/components';
import styles from './index.module.scss';

interface ChestAnimationProps {
  open: boolean;
  locked?: boolean;
}

// 程序化木质宝箱：箱盖沿后铰链翻开 + 内部金光上浮，不依赖外部 3D 模型
const ChestAnimation: React.FC<ChestAnimationProps> = ({ open, locked = false }) => {
  return (
    <View className={styles.wrap}>
      <View className={open && !locked ? styles.glowActive : styles.glow} />

      <View className={open && !locked ? styles.lidOpen : styles.lid}>
        <View className={styles.lidBand} />
        <View className={styles.lidSheen} />
      </View>

      <View className={styles.body}>
        <View className={styles.bodyBand} />
        <View className={locked ? styles.lockBody : styles.lockOpen} />
      </View>

      {open && !locked && (
        <View className={styles.particles}>
          <View className={styles.particle} />
          <View className={styles.particle} />
          <View className={styles.particle} />
          <View className={styles.particle} />
          <View className={styles.particle} />
          <View className={styles.particle} />
        </View>
      )}
    </View>
  );
};

export default ChestAnimation;
