import React, { useState } from 'react';
import { View, Text, Input, Button } from '@tarojs/components';
import Taro from '@tarojs/taro';
import styles from './index.module.scss';
import { login, wxLogin } from '@/services/auth';

const LoginPage: React.FC = () => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [wxLoading, setWxLoading] = useState(false);

  const finish = (title: string) => {
    Taro.showToast({ title, icon: 'success' });
    setTimeout(() => {
      Taro.switchTab({ url: '/pages/index/index' });
    }, 600);
  };

  const handleWxLogin = async () => {
    setWxLoading(true);
    try {
      const result = await wxLogin();
      console.info('[Login] 微信登录成功', result.user.nickname);
      finish(result.isNewUser ? '已创建账号' : '登录成功');
    } catch (err) {
      console.error('[Login] 微信登录失败', err);
      const error = err as Error & { code?: string };
      Taro.showToast({
        title:
          error.code === 'WX_NOT_CONFIGURED'
            ? '服务端未配置微信登录，请用账号密码登录'
            : error.message || '微信登录失败',
        icon: 'none'
      });
    } finally {
      setWxLoading(false);
    }
  };

  const submit = async () => {
    if (!username.trim() || !password) {
      Taro.showToast({ title: '请填写账号和密码', icon: 'none' });
      return;
    }
    setLoading(true);
    try {
      const result = await login(username.trim(), password);
      console.info('[Login] 登录成功，当前用户', result.user.nickname);
      finish('登录成功');
    } catch (err) {
      console.error('[Login] 登录失败', err);
      Taro.showToast({
        title: err instanceof Error ? err.message : '登录失败',
        icon: 'none'
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <View className={styles.page}>
      <View className={styles.header}>
        <Text className={styles.title}>登录寻宝账号</Text>
        <Text className={styles.subtitle}>使用 Web 站已注册的账号，进度与积分互通</Text>
      </View>

      <View className={styles.form}>
        <View className={styles.field}>
          <Text className={styles.label}>账号</Text>
          <Input
            className={styles.input}
            type="text"
            placeholder="用户名"
            placeholderClass={styles.placeholder}
            value={username}
            onInput={(e) => setUsername(e.detail.value)}
          />
        </View>
        <View className={styles.field}>
          <Text className={styles.label}>密码</Text>
          <Input
            className={styles.input}
            type="text"
            password
            placeholder="至少 6 位"
            placeholderClass={styles.placeholder}
            value={password}
            onInput={(e) => setPassword(e.detail.value)}
          />
        </View>
      </View>

      <Button className={styles.submitBtn} loading={loading} disabled={loading} onClick={submit}>
        登录
      </Button>

      <Button
        className={styles.wxBtn}
        loading={wxLoading}
        disabled={wxLoading}
        onClick={handleWxLogin}
      >
        微信一键登录
      </Button>

      <Text className={styles.footerTip}>账号由学校管理员或 Web 端注册产生</Text>
    </View>
  );
};

export default LoginPage;
