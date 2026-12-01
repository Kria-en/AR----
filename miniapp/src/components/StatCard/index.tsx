import React from 'react';
import { View, Text } from '@tarojs/components';
import styles from './index.module.scss';

interface StatCardProps {
  label: string;
  value: string | number;
  accent?: boolean;
}

const StatCard: React.FC<StatCardProps> = ({ label, value, accent = false }) => {
  return (
    <View className={styles.card}>
      <Text className={accent ? styles.valueAccent : styles.value}>{value}</Text>
      <Text className={styles.label}>{label}</Text>
    </View>
  );
};

export default StatCard;
