// 浏览器原生语音合成封装：移动端存在「音色异步加载」与「必须用户手势触发」两个差异，
// 这里统一处理，保证同一套调用在桌面与手机上表现一致。
const MAX_CHUNK = 110
let cachedVoice = null
let voicesPromise = null

export function supportsSpeech() {
  return (
    typeof window !== 'undefined' &&
    typeof window.speechSynthesis !== 'undefined' &&
    typeof window.SpeechSynthesisUtterance !== 'undefined'
  )
}

// 手机浏览器普遍要求首次合成发生在用户手势内，桌面端可以直接自动播报
export function isTouchMobile() {
  if (typeof navigator === 'undefined') return false
  return /Android|iPhone|iPad|iPod|Mobile|HarmonyOS|OpenHarmony/i.test(navigator.userAgent)
}

function pickVoice() {
  if (!supportsSpeech()) return null
  const voices = window.speechSynthesis.getVoices() || []
  if (!voices.length) return null
  if (cachedVoice && voices.includes(cachedVoice)) return cachedVoice
  cachedVoice =
    voices.find((voice) => /^zh[-_]CN/i.test(voice.lang || '')) ||
    voices.find((voice) => /^zh/i.test(voice.lang || '')) ||
    null
  return cachedVoice
}

// 移动端首次 getVoices() 常返回空数组，需要等 voiceschanged 事件
export function loadVoices(timeout = 1200) {
  if (!supportsSpeech()) return Promise.resolve([])
  const existing = window.speechSynthesis.getVoices() || []
  if (existing.length) return Promise.resolve(existing)
  if (voicesPromise) return voicesPromise
  voicesPromise = new Promise((resolve) => {
    let settled = false
    const finish = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      try {
        window.speechSynthesis.onvoiceschanged = null
      } catch (err) {
        // 部分浏览器不支持该事件，忽略
      }
      resolve(window.speechSynthesis.getVoices() || [])
    }
    const timer = setTimeout(finish, timeout)
    try {
      window.speechSynthesis.onvoiceschanged = finish
    } catch (err) {
      finish()
    }
  }).then((voices) => {
    voicesPromise = null
    return voices
  })
  return voicesPromise
}

// 在用户点按/触摸回调里调用，解锁后续自动播报的权限
export function warmupSpeech() {
  if (!supportsSpeech()) return
  try {
    window.speechSynthesis.getVoices()
    const utterance = new window.SpeechSynthesisUtterance(' ')
    utterance.volume = 0
    utterance.lang = 'zh-CN'
    window.speechSynthesis.speak(utterance)
  } catch (err) {
    // 预热失败不影响后续真正的播报尝试
  }
}

export function stopSpeech() {
  if (!supportsSpeech()) return
  try {
    window.speechSynthesis.cancel()
  } catch (err) {
    // 忽略取消失败
  }
}

// 长文本在安卓上容易被截断，按句切分成短片段依次播报
function splitText(text) {
  const matches = String(text).match(/[^。！？!?；;\n]+[。！？!?；;]?/g) || []
  const chunks = []
  matches.forEach((sentence) => {
    let rest = sentence.trim()
    while (rest.length > MAX_CHUNK) {
      chunks.push(rest.slice(0, MAX_CHUNK))
      rest = rest.slice(MAX_CHUNK)
    }
    if (rest) chunks.push(rest)
  })
  return chunks.length ? chunks : [String(text).slice(0, MAX_CHUNK)]
}

// 朗读文本：返回 false 表示当前浏览器无法播报
export function speakText(text, handlers = {}) {
  if (!supportsSpeech()) {
    if (handlers.onError) handlers.onError('unsupported')
    return false
  }
  const content = String(text || '').replace(/\s+/g, ' ').trim()
  if (!content) return false

  const synth = window.speechSynthesis
  try {
    synth.cancel()
  } catch (err) {
    // 忽略取消失败
  }

  const voice = pickVoice()
  const chunks = splitText(content)
  let finished = false
  const finish = (error) => {
    if (finished) return
    finished = true
    if (error) {
      if (handlers.onError) handlers.onError(error)
    }
    if (handlers.onEnd) handlers.onEnd()
  }

  chunks.forEach((chunk, index) => {
    const utterance = new window.SpeechSynthesisUtterance(chunk)
    utterance.lang = voice ? voice.lang : 'zh-CN'
    if (voice) utterance.voice = voice
    utterance.rate = 1.02
    utterance.pitch = 1
    if (index === 0 && handlers.onStart) {
      utterance.onstart = () => handlers.onStart()
    }
    utterance.onerror = (event) => {
      // interrupted 是主动取消，属于正常流程
      if (event && event.error === 'interrupted') return
      finish((event && event.error) || 'speech-error')
    }
    if (index === chunks.length - 1) {
      utterance.onend = () => finish()
    }
    try {
      synth.speak(utterance)
    } catch (err) {
      finish('speak-failed')
    }
  })
  return true
}
