import { useCallback, useRef } from 'react'
import { api } from '../services/api'
import { distanceMeters } from '../services/geo'
import { LandmarkMatcher, centerCropToCanvas } from '../services/landmarkRecognizer'
import { sfx } from '../services/audio'

const SCAN_INTERVAL = 700
const SCAN_INTERVAL_LOW = 1200
const STABLE_HITS = 2

// 给 AI 复核加超时，避免网络异常时卡在识别中
function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('AI_TIMEOUT')), ms)
    promise.then(
      (value) => {
        window.clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        window.clearTimeout(timer)
        reject(error)
      }
    )
  })
}

// 地标识别循环：围栏过滤、稳定命中、可选 AI 视觉复核
export function useLandmarkScanner({
  videoRef,
  canvasRef,
  coordsRef,
  landmarksRef,
  stageRef,
  lowModeRef,
  visionEnabledRef,
  onCandidates,
  onNearbyEmpty,
  onMatched
}) {
  const matcherRef = useRef(null)
  const timerRef = useRef(null)
  const hitsRef = useRef(0)
  const hitTreasureRef = useRef(null)
  const processingRef = useRef(false)
  const lastTickRef = useRef(0)
  const lastAiAtRef = useRef(0)
  const noNearbyRef = useRef(false)
  const scanTokenRef = useRef(0)

  const stopLoop = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
    processingRef.current = false
  }, [])

  const resetHits = useCallback(() => {
    hitsRef.current = 0
    hitTreasureRef.current = null
  }, [])

  const bumpToken = useCallback(() => {
    scanTokenRef.current += 1
  }, [])

  const resetNearby = useCallback(() => {
    noNearbyRef.current = false
    if (onNearbyEmpty) onNearbyEmpty(false)
  }, [onNearbyEmpty])

  const dispose = useCallback(() => {
    if (matcherRef.current) {
      matcherRef.current.dispose()
      matcherRef.current = null
    }
  }, [])

  const prepare = useCallback(async (landmarks, onProgress) => {
    if (matcherRef.current) return { ready: 1 }
    const matcher = new LandmarkMatcher(landmarks)
    const result = await matcher.prepare(onProgress)
    matcherRef.current = matcher
    return result
  }, [])

  // 导出当前摄像头画面，供 AI 视觉复核使用
  const captureFrameForAI = useCallback(() => {
    const video = videoRef.current
    if (!video || !video.videoWidth || !video.videoHeight) return null
    const size = 640
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    const side = Math.min(video.videoWidth, video.videoHeight)
    const sx = (video.videoWidth - side) / 2
    const sy = (video.videoHeight - side) / 2
    ctx.drawImage(video, sx, sy, side, side, 0, 0, size, size)
    return canvas.toDataURL('image/jpeg', 0.72)
  }, [videoRef])

  const confirmMatch = useCallback(
    async (result) => {
      const best = result.best
      stopLoop()
      const token = ++scanTokenRef.current
      hitsRef.current = 0
      hitTreasureRef.current = null
      let chosen = best

      // 稳定命中后做一次 AI 视觉复核：未配置/超时/失败都静默回退本地结果
      if (visionEnabledRef.current && Date.now() - lastAiAtRef.current > 8000) {
        lastAiAtRef.current = Date.now()
        try {
          const image = captureFrameForAI()
          if (image) {
            const top3 = result.top3 || [best]
            const ai = await withTimeout(
              api.ai.identify({
                image,
                candidates: top3.map((item) => ({
                  id: item.treasure._id,
                  name: item.treasure.name
                }))
              }),
              2500
            )
            const hit =
              ai && ai.treasureId
                ? top3.find((item) => String(item.treasure._id) === String(ai.treasureId))
                : null
            if (
              hit &&
              Number(ai.confidence) >= 0.8 &&
              String(hit.treasure._id) !== String(best.treasure._id)
            ) {
              chosen = hit
            }
          }
        } catch (err) {
          // 视觉模型未配置或请求失败，保持本地识别结果
        }
      }

      // 复核期间用户可能已退出扫描
      if (token !== scanTokenRef.current || stageRef.current !== 'scanning') return
      onMatched({ treasure: chosen.treasure, score: chosen.score, aiVerified: chosen !== best })
    },
    [captureFrameForAI, onMatched, stageRef, stopLoop, visionEnabledRef]
  )

  const startLoop = useCallback(() => {
    stopLoop()
    const tick = async () => {
      if (stageRef.current !== 'scanning') return
      if (processingRef.current) return
      const video = videoRef.current
      const canvas = canvasRef.current
      if (!video || !canvas || !matcherRef.current || video.readyState < 2) return
      processingRef.current = true
      try {
        // 地理围栏：只允许当前位置附近的地标参与识别
        let allowedIds = null
        const gps = coordsRef.current
        if (gps) {
          const allowed = []
          for (const lm of landmarksRef.current || []) {
            const loc = lm.location
            if (!loc || typeof loc.lat !== 'number' || typeof loc.lng !== 'number') continue
            if (distanceMeters(gps, loc) <= (lm.recognitionRadius || 150)) allowed.push(lm._id)
          }
          if (allowed.length === 0) {
            if (!noNearbyRef.current) {
              noNearbyRef.current = true
              if (onNearbyEmpty) onNearbyEmpty(true)
            }
            if (onCandidates) onCandidates([])
            hitsRef.current = 0
            hitTreasureRef.current = null
            return
          }
          allowedIds = allowed
        }
        if (noNearbyRef.current) {
          noNearbyRef.current = false
          if (onNearbyEmpty) onNearbyEmpty(false)
        }

        centerCropToCanvas(video, canvas)
        const result = await matcherRef.current.matchCanvas(canvas, allowedIds)
        if (!result || stageRef.current !== 'scanning') return
        if (onCandidates) onCandidates(result.top3 || [])
        if (Date.now() - lastTickRef.current > 1200) {
          lastTickRef.current = Date.now()
          sfx.tick()
        }
        const best = result.best
        if (best && best.score >= best.treasure.threshold) {
          // 连续命中必须是同一个宝藏，避免不同地标交替误判
          if (hitTreasureRef.current === best.treasure._id) {
            hitsRef.current += 1
          } else {
            hitTreasureRef.current = best.treasure._id
            hitsRef.current = 1
          }
          if (hitsRef.current >= STABLE_HITS) confirmMatch(result)
        } else {
          hitsRef.current = 0
          hitTreasureRef.current = null
        }
      } catch (err) {
        // 单帧识别失败不中断扫描
      } finally {
        processingRef.current = false
      }
    }
    timerRef.current = window.setInterval(
      tick,
      lowModeRef.current ? SCAN_INTERVAL_LOW : SCAN_INTERVAL
    )
    tick()
  }, [
    canvasRef,
    confirmMatch,
    coordsRef,
    landmarksRef,
    lowModeRef,
    onCandidates,
    onNearbyEmpty,
    stageRef,
    stopLoop,
    videoRef
  ])

  return { prepare, startLoop, stopLoop, resetHits, bumpToken, resetNearby, dispose }
}
