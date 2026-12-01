import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, Camera, Button } from '@tarojs/components';
import Taro, { useDidHide, useDidShow } from '@tarojs/taro';
import styles from './index.module.scss';
import RewardModal from '@/components/RewardModal';
import { IS_WEAPP } from '@/config';
import { recognizeFrame } from '@/services/vision';
import { listTreasures, unlockTreasure } from '@/services/treasure';
import { getCoords } from '@/services/location';
import { fetchMe } from '@/services/auth';
import { getToken } from '@/services/request';
import { distanceMeters, type Coords } from '@/utils/geo';
import type { Treasure, UnlockResult, VisionResult } from '@/types';

// 取帧间隔：服务端单帧约 0.4s，留出上传与网络余量
const FRAME_INTERVAL = 1500;
// 未配置 recognitionRadius 时的默认识别围栏
const DEFAULT_RADIUS = 150;

const ScanPage: React.FC = () => {
  const [loggedIn, setLoggedIn] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [locating, setLocating] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [result, setResult] = useState<VisionResult | null>(null);
  const [nearbyCount, setNearbyCount] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [frames, setFrames] = useState(0);
  const [cost, setCost] = useState(0);
  const [reward, setReward] = useState<UnlockResult | null>(null);
  const [rewardName, setRewardName] = useState('');

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const busyRef = useRef(false);
  const cameraCtxRef = useRef<any>(null);
  const coordsRef = useRef<Coords | null>(null);
  const candidateIdsRef = useRef<string[]>([]);
  const treasuresRef = useRef<Treasure[]>([]);

  const stopScan = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setScanning(false);
  }, []);

  // 微信端：拍照取帧 → base64 → 上传服务端识别
  const captureFrame = useCallback((): Promise<string> => {
    return new Promise((resolve, reject) => {
      if (!cameraCtxRef.current) {
        reject(new Error('相机尚未就绪'));
        return;
      }
      cameraCtxRef.current.takePhoto({
        quality: 'low',
        success: (res: { tempImagePath: string }) => {
          Taro.getFileSystemManager().readFile({
            filePath: res.tempImagePath,
            encoding: 'base64',
            success: (file) => resolve(`data:image/jpeg;base64,${String(file.data)}`),
            fail: (err) => {
              console.error('[Scan] 读取照片失败', err);
              reject(new Error('读取画面失败'));
            }
          });
        },
        fail: (err) => {
          console.error('[Scan] 拍照失败', err);
          reject(new Error('无法获取摄像头画面'));
        }
      });
    });
  }, []);

  const handleUnlock = useCallback(async (treasureId: string, name: string) => {
    setUnlocking(true);
    setError('');
    try {
      const res = await unlockTreasure(treasureId, coordsRef.current);
      console.info('[Scan] 解锁结果', name, res.alreadyUnlocked ? '已领取' : `+${res.awardedPoints}`);
      setReward(res);
      setRewardName(name);
      if (!res.alreadyUnlocked && getToken()) {
        fetchMe().catch((err) => console.error('[Scan] 刷新积分失败', err));
      }
    } catch (err) {
      console.error('[Scan] 解锁失败', err);
      setError(err instanceof Error ? err.message : '解锁失败');
    } finally {
      setUnlocking(false);
    }
  }, []);

  const runOnce = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    try {
      const image = await captureFrame();
      const res = await recognizeFrame(image, candidateIdsRef.current);
      setResult(res);
      setCost(res.costMs);
      setFrames((prev) => prev + 1);
      setError('');
      if (res.best) {
        stopScan();
        try {
          Taro.vibrateShort({ type: 'medium' });
        } catch (err) {
          // 部分设备不支持震动，忽略
        }
        await handleUnlock(res.best.treasureId, res.best.name);
      }
    } catch (err) {
      console.error('[Scan] 识别请求失败', err);
      setError(err instanceof Error ? err.message : '识别失败');
    } finally {
      busyRef.current = false;
    }
  }, [captureFrame, handleUnlock, stopScan]);

  const startScan = useCallback(async () => {
    if (!getToken()) {
      Taro.navigateTo({ url: '/pages/login/index' });
      return;
    }
    // 首次进入时申请摄像头授权，拒绝则给出明确提示
    try {
      await Taro.authorize({ scope: 'scope.camera' });
    } catch (err) {
      console.error('[Scan] 摄像头授权失败', err);
      setError('需要摄像头权限才能识别地标，请在设置中开启');
      return;
    }

    setError('');
    setLocating(true);
    const coords = await getCoords();
    coordsRef.current = coords;

    try {
      const treasures = await listTreasures();
      treasuresRef.current = treasures;
      if (coords) {
        // 地理围栏：只把当前位置附近的地标作为识别候选
        const nearby = treasures.filter(
          (item) =>
            item.location &&
            typeof item.location.lat === 'number' &&
            typeof item.location.lng === 'number' &&
            distanceMeters(coords, item.location) <=
              (item.recognitionRadius || DEFAULT_RADIUS)
        );
        candidateIdsRef.current = nearby.map((item) => item._id);
        setNearbyCount(nearby.length);
      } else {
        // 定位失败时不启用围栏，交由服务端按校区全量识别
        candidateIdsRef.current = [];
        setNearbyCount(null);
      }
    } catch (err) {
      console.error('[Scan] 加载宝藏点位失败', err);
      setError('加载宝藏点位失败，请稍后重试');
      setLocating(false);
      return;
    }
    setLocating(false);

    if (coords && candidateIdsRef.current.length === 0) {
      setError('当前位置附近没有宝藏点位，请靠近地标后重试');
      return;
    }

    if (IS_WEAPP) {
      cameraCtxRef.current = Taro.createCameraContext();
    }
    setResult(null);
    setFrames(0);
    setScanning(true);
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(runOnce, FRAME_INTERVAL);
    runOnce();
  }, [runOnce]);

  // 预览环境（H5）不支持 camera 组件，用模拟结果验证界面
  const simulateScan = useCallback(async () => {
    setScanning(true);
    setError('');
    setResult(null);
    try {
      const res = await recognizeFrame('');
      setResult(res);
      setCost(res.costMs);
      setFrames((prev) => prev + 1);
      if (res.best) {
        await handleUnlock(res.best.treasureId, res.best.name);
      }
    } catch (err) {
      console.error('[Scan] 模拟识别失败', err);
      setError(err instanceof Error ? err.message : '识别失败');
    } finally {
      setScanning(false);
    }
  }, [handleUnlock]);

  useDidHide(() => {
    stopScan();
  });

  // 从登录页返回后需要刷新登录态
  useDidShow(() => {
    setLoggedIn(Boolean(getToken()));
  });

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const best = result?.best || null;
  const confidence = best ? Math.min(100, Math.round(best.score * 100)) : 0;
  const statusText = scanning ? '扫描中' : unlocking ? '解锁中' : '待机';

  return (
    <View className={styles.page}>
      <View className={styles.cameraWrap}>
        {IS_WEAPP ? (
          <Camera className={styles.camera} devicePosition="back" flash="off" />
        ) : (
          <View className={styles.previewPlaceholder}>
            <Text className={styles.placeholderIcon}>◎</Text>
            <Text className={styles.placeholderTitle}>预览环境不支持摄像头</Text>
            <Text className={styles.placeholderDesc}>在微信小程序中可调用摄像头实时识别</Text>
            <Button className={styles.simulateBtn} onClick={simulateScan}>
              模拟一次识别
            </Button>
          </View>
        )}

        {/* 扫描框叠在相机之上，不依赖 camera 同层渲染 */}
        {(IS_WEAPP || scanning) && (
          <View className={styles.frame}>
            <View className={styles.cornerTL} />
            <View className={styles.cornerTR} />
            <View className={styles.cornerBL} />
            <View className={styles.cornerBR} />
            {scanning && <View className={styles.scanLine} />}
          </View>
        )}

        <View className={styles.hud}>
          <View className={styles.hudItem}>
            <Text className={styles.hudValue}>
              {nearbyCount === null ? '--' : nearbyCount}
            </Text>
            <Text className={styles.hudLabel}>附近点位</Text>
          </View>
          <View className={styles.hudItem}>
            <Text className={styles.hudValue}>{frames}</Text>
            <Text className={styles.hudLabel}>已识别帧</Text>
          </View>
          <View className={styles.hudItem}>
            <Text className={styles.hudValue}>{cost ? `${cost}ms` : '--'}</Text>
            <Text className={styles.hudLabel}>服务端耗时</Text>
          </View>
          <View className={styles.hudItem}>
            <Text className={styles.hudValue}>{statusText}</Text>
            <Text className={styles.hudLabel}>状态</Text>
          </View>
        </View>
      </View>

      <View className={styles.panel}>
        {!loggedIn && (
          <View className={styles.tipBar}>
            <Text className={styles.tipText}>登录后才能调用识别接口</Text>
            <Text
              className={styles.tipAction}
              onClick={() => Taro.navigateTo({ url: '/pages/login/index' })}
            >
              去登录
            </Text>
          </View>
        )}

        {locating && <Text className={styles.notice}>正在获取定位，用于筛选附近的宝藏点…</Text>}
        {!IS_WEAPP && (
          <Text className={styles.notice}>预览环境不做定位，识别按当前校区全量候选模拟</Text>
        )}

        {error !== '' && <Text className={styles.error}>{error}</Text>}

        {best ? (
          <View className={styles.resultCard}>
            <View className={styles.resultHead}>
              <Text className={styles.resultLabel}>{unlocking ? '识别成功，正在解锁' : '识别成功'}</Text>
              <Text className={styles.resultScore}>{confidence}%</Text>
            </View>
            <Text className={styles.resultName}>{best.name}</Text>
            <View className={styles.barTrack}>
              <View className={styles.barFill} style={{ width: `${confidence}%` }} />
            </View>
            <Text className={styles.resultMeta}>
              相似度 {best.score} · 阈值 {best.threshold}
            </Text>
          </View>
        ) : (
          <View className={styles.resultCard}>
            <Text className={styles.resultLabelEmpty}>
              {scanning ? '正在识别画面…' : '对准地标建筑后开始扫描'}
            </Text>
          </View>
        )}

        {result && result.top3.length > 0 && (
          <View className={styles.candidates}>
            {result.top3.map((item) => (
              <View key={item.treasureId} className={styles.candidateRow}>
                <Text className={styles.candidateName}>{item.name}</Text>
                <Text className={styles.candidateScore}>{item.score}</Text>
              </View>
            ))}
          </View>
        )}

        <Button
          className={scanning ? styles.stopBtn : styles.startBtn}
          onClick={IS_WEAPP ? (scanning ? stopScan : startScan) : simulateScan}
        >
          {scanning ? '停止识别' : IS_WEAPP ? '开始识别' : '模拟识别'}
        </Button>
      </View>

      <RewardModal
        visible={Boolean(reward)}
        treasureName={rewardName}
        awardedPoints={reward?.awardedPoints || 0}
        multiplier={reward?.multiplier || 1}
        alreadyUnlocked={Boolean(reward?.alreadyUnlocked)}
        newAchievements={reward?.newAchievements || []}
        onClose={() => {
          setReward(null);
          setResult(null);
        }}
      />
    </View>
  );
};

export default ScanPage;
