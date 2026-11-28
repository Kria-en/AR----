// WebAudio 合成音效：无需素材文件，支持静音开关与设备触觉。
const STORAGE_KEY = 'ar-muted'
let audioCtx = null
let muted = false

try {
  muted = localStorage.getItem(STORAGE_KEY) === '1'
} catch (err) {
  muted = false
}

function getContext() {
  if (typeof window === 'undefined') return null
  const Ctor = window.AudioContext || window.webkitAudioContext
  if (!Ctor) return null
  if (!audioCtx) audioCtx = new Ctor()
  if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {})
  return audioCtx
}

function tone({ freq = 600, duration = 0.1, type = 'sine', gain = 0.08, delay = 0 }) {
  if (muted) return
  const ctx = getContext()
  if (!ctx) return
  try {
    const osc = ctx.createOscillator()
    const vol = ctx.createGain()
    const start = ctx.currentTime + delay
    osc.type = type
    osc.frequency.setValueAtTime(freq, start)
    vol.gain.setValueAtTime(gain, start)
    vol.gain.exponentialRampToValueAtTime(0.0001, start + duration)
    osc.connect(vol)
    vol.connect(ctx.destination)
    osc.start(start)
    osc.stop(start + duration + 0.02)
  } catch (err) {
    // 音频不可用时静默忽略
  }
}

export function isMuted() {
  return muted
}

export function setMuted(value) {
  muted = Boolean(value)
  try {
    localStorage.setItem(STORAGE_KEY, muted ? '1' : '0')
  } catch (err) {
    // 忽略存储失败
  }
}

export function vibrate(pattern) {
  if (typeof navigator !== 'undefined' && navigator.vibrate) {
    try {
      navigator.vibrate(pattern)
    } catch (err) {
      // 忽略
    }
  }
}

export const sfx = {
  tick() {
    tone({ freq: 920, duration: 0.04, gain: 0.02, type: 'triangle' })
  },
  hit() {
    tone({ freq: 523, duration: 0.12, gain: 0.07 })
    tone({ freq: 784, duration: 0.16, gain: 0.06, delay: 0.07 })
    tone({ freq: 1046, duration: 0.22, gain: 0.05, delay: 0.15 })
  },
  open() {
    tone({ freq: 392, duration: 0.18, gain: 0.07, type: 'sawtooth' })
    tone({ freq: 587, duration: 0.22, gain: 0.06, delay: 0.12 })
    tone({ freq: 880, duration: 0.35, gain: 0.05, delay: 0.26 })
  },
  achievement() {
    tone({ freq: 660, duration: 0.12, gain: 0.06 })
    tone({ freq: 988, duration: 0.2, gain: 0.05, delay: 0.1 })
  }
}
