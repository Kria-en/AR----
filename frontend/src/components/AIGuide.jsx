import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { api } from '../services/api'
import { bearing, distanceMeters, formatDistance } from '../services/geo'
import {
  isTouchMobile,
  loadVoices,
  speakText,
  stopSpeech,
  supportsSpeech,
  warmupSpeech
} from '../services/tts'
import AiAvatar from './AiAvatar'
import Icon from './Icon'
import { useToast } from './Toast'

const DEFAULT_SUGGESTIONS = ['这里有什么故事？', '给点提示', '这题到底考什么？']
const DIRECTION_NAMES = ['正北', '东北', '正东', '东南', '正南', '西南', '正西', '西北']
// 触发朗读后这么久仍没有 onstart，判定为浏览器拦截了语音
const SPEECH_WATCHDOG_MS = 1500

// 浏览器原生语音识别能力探测，不支持时语音输入入口直接隐藏
const SpeechRecognitionCtor =
  typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null
const canListen = Boolean(SpeechRecognitionCtor)

function AIGuide({ open, treasure, userCoords, onClose, onNavigate }) {
  const { show } = useToast()
  // 能力在渲染时探测，避免模块加载阶段就读到不存在的对象
  const speechSupported = supportsSpeech()
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [suggestions, setSuggestions] = useState(DEFAULT_SUGGESTIONS)
  // 桌面端默认开启朗读；手机端默认开启但会做拦截兜底，失败后回落为手动朗读
  const [tts, setTts] = useState(speechSupported)
  // 是否正在朗读：只驱动数字人头像动嘴与声波动画，不影响对话逻辑
  const [speaking, setSpeaking] = useState(false)
  const [listening, setListening] = useState(false)
  const bodyRef = useRef(null)
  const timerRef = useRef(null)
  const sendingRef = useRef(false)
  const ttsRef = useRef(speechSupported)
  const recognitionRef = useRef(null)
  const watchdogRef = useRef(null)
  // 语音被拦截的提示每次打开只弹一次，避免打扰
  const speechHintedRef = useRef(false)
  // 用户是否手动切换过朗读开关（手动设过就不再覆盖其选择）
  const ttsUserSetRef = useRef(false)

  const persona =
    treasure && treasure.aiPersona && treasure.aiPersona.name ? treasure.aiPersona : null
  const personaName = persona ? persona.name : '校园向导'
  const personaTitle = persona ? persona.title : 'AI 寻宝助手'
  const location = treasure && treasure.location
  const canGuide = Boolean(userCoords && userCoords.lat && location && location.lat)
  const distance = canGuide ? distanceMeters(userCoords, location) : null
  const degree = canGuide ? bearing(userCoords, location) : 0
  const directionName = DIRECTION_NAMES[Math.round(degree / 45) % 8]

  useEffect(() => {
    ttsRef.current = tts
  }, [tts])

  function clearTyping() {
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
  }

  function clearWatchdog() {
    if (watchdogRef.current) {
      clearTimeout(watchdogRef.current)
      watchdogRef.current = null
    }
  }

  // 停止朗读：清理守卫计时器并复位头像动画
  function stopSpeaking() {
    clearWatchdog()
    setSpeaking(false)
    stopSpeech()
  }

  // 真正发声；手机端若被系统拦截，回落为手动朗读并提示一次
  function speak(text) {
    if (!ttsRef.current || !text || !supportsSpeech()) return
    clearWatchdog()
    setSpeaking(false)
    const ok = speakText(text, {
      onStart: () => {
        clearWatchdog()
        setSpeaking(true)
      },
      onEnd: () => {
        clearWatchdog()
        setSpeaking(false)
      },
      onError: () => {
        clearWatchdog()
        setSpeaking(false)
      }
    })
    if (!ok) return
    // 移动端首次自动播报常被浏览器静默拦截，没有 onstart 就引导用户手动点朗读
    watchdogRef.current = window.setTimeout(() => {
      watchdogRef.current = null
      setSpeaking(false)
      setTts(false)
      if (!speechHintedRef.current) {
        speechHintedRef.current = true
        show('点右上角「朗读」即可开口播报', 'info')
      }
    }, SPEECH_WATCHDOG_MS)
  }

  // 用户手势内开启朗读：先预热语音引擎再播报上一条回复
  function startTtsByGesture() {
    if (!supportsSpeech()) {
      show('当前浏览器不支持语音朗读，可换用系统浏览器打开', 'error')
      return
    }
    warmupSpeech()
    loadVoices()
  }

  function stopListening() {
    const recognition = recognitionRef.current
    recognitionRef.current = null
    setListening(false)
    if (!recognition) return
    try {
      recognition.onresult = null
      recognition.onerror = null
      recognition.onend = null
      recognition.abort()
    } catch (err) {
      // 停止听写失败时忽略，不影响输入
    }
  }

  // 语音输入：识别结果只写进输入框，由用户确认后再发送
  function toggleListening() {
    if (listening) {
      stopListening()
      return
    }
    if (!SpeechRecognitionCtor) return
    try {
      stopSpeaking()
      const recognition = new SpeechRecognitionCtor()
      recognition.lang = 'zh-CN'
      recognition.continuous = false
      recognition.interimResults = false
      recognition.maxAlternatives = 1
      recognition.onresult = (event) => {
        const transcript = Array.from(event.results || [])
          .map((result) => (result[0] && result[0].transcript) || '')
          .join('')
          .trim()
        if (transcript) {
          setInput((prev) => {
            const next = `${prev}${prev ? ' ' : ''}${transcript}`
            return next.length > 300 ? next.slice(0, 300) : next
          })
        }
      }
      recognition.onerror = () => setListening(false)
      recognition.onend = () => {
        if (recognitionRef.current === recognition) recognitionRef.current = null
        setListening(false)
      }
      recognitionRef.current = recognition
      recognition.start()
      setListening(true)
    } catch (err) {
      // 麦克风不可用（无权限/无设备）时仅恢复按钮状态
      stopListening()
    }
  }

  // 打开时重置为角色开场白
  useEffect(() => {
    if (!open) return
    clearTyping()
    stopSpeaking()
    speechHintedRef.current = false
    // 用户没手动关过朗读时，每次打开都重新尝试自动播报
    if (!ttsUserSetRef.current) {
      setTts(speechSupported)
      ttsRef.current = speechSupported
    }
    // 移动端音色列表异步加载，提前拉一次减少首次播报无声的概率
    if (isTouchMobile()) loadVoices()
    sendingRef.current = false
    setSending(false)
    setInput('')
    setSuggestions(DEFAULT_SUGGESTIONS)
    const greeting = persona && persona.greeting
      ? persona.greeting
      : `关于${(treasure && treasure.name) || '这里'}，想听故事，还是找点线索？`
    setMessages([{ id: 'greeting', role: 'guide', content: greeting, typing: false }])
    // 支持语音合成时自动朗读开场白，不支持则静默跳过
    speak(greeting)
  }, [open, treasure && treasure._id, persona])

  useEffect(() => {
    if (open) return
    clearTyping()
    stopSpeaking()
    stopListening()
  }, [open])

  useEffect(
    () => () => {
      clearTyping()
      stopSpeaking()
      stopListening()
    },
    []
  )

  useEffect(() => {
    const el = bodyRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages])

  // 抽屉打开时锁住背景滚动，关闭后恢复
  useEffect(() => {
    if (!open) return undefined
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [open])

  function typeOut(text) {
    clearTyping()
    const id = `g${Date.now()}`
    setMessages((prev) => [...prev, { id, role: 'guide', content: '', typing: true }])
    let cursor = 0
    timerRef.current = window.setInterval(() => {
      cursor += 2
      setMessages((prev) =>
        prev.map((message) =>
          message.id === id
            ? { ...message, content: text.slice(0, cursor), typing: cursor < text.length }
            : message
        )
      )
      if (cursor >= text.length) {
        clearTyping()
        setMessages((prev) =>
          prev.map((message) => (message.id === id ? { ...message, content: text, typing: false } : message))
        )
      }
    }, 18)
  }

  async function send(raw) {
    const question = String(raw == null ? input : raw).trim()
    if (!question || sendingRef.current || !treasure) return
    if (question.length > 300) return

    sendingRef.current = true
    setSending(true)
    setInput('')
    // 发送发生在用户手势内，顺手解锁语音引擎，保证随后自动朗读能出声
    if (ttsRef.current) warmupSpeech()

    const history = messages
      .filter((message) => !message.typing && message.id !== 'greeting')
      .map((message) => ({ role: message.role, content: message.content }))
      .slice(-6)

    const userId = `u${Date.now()}`
    const typingId = `t${Date.now()}`
    setMessages((prev) => [
      ...prev,
      { id: userId, role: 'user', content: question },
      { id: typingId, role: 'guide', content: '', typing: true }
    ])

    try {
      const result = await api.ai.guide({ treasureId: treasure._id, question, history })
      setMessages((prev) => prev.filter((message) => message.id !== typingId))
      if (Array.isArray(result.suggestions) && result.suggestions.length > 0) {
        setSuggestions(result.suggestions)
      }
      typeOut(result.reply || '……')
      speak(result.reply)
    } catch (err) {
      setMessages((prev) =>
        prev
          .filter((message) => message.id !== typingId)
          .concat({
            id: `e${Date.now()}`,
            role: 'guide',
            content: '我这边有点卡壳，稍后再问一次？'
          })
      )
    } finally {
      sendingRef.current = false
      setSending(false)
    }
  }

  if (!open) return null

  const lastGuide = [...messages].reverse().find((message) => message.role === 'guide' && message.content)

  // 页面容器带 transform，fixed 会相对它定位；用 Portal 挂到 body 才能贴住视口
  return createPortal(
    <div className="ai-guide-backdrop" onClick={onClose}>
      <div className="ai-guide-panel" onClick={(event) => event.stopPropagation()}>
        <div className="ai-guide-head">
          <AiAvatar name={personaName} tone={persona?.tone} speaking={speaking} />
          <div className="grow">
            <div className="ai-guide-title">{personaName}</div>
            <div className="ai-guide-sub">
              {personaTitle} · {(treasure && treasure.name) || '校园寻宝'}
            </div>
          </div>
          <button
            type="button"
            className={`ai-tts-toggle ${tts ? 'active' : ''}`}
            aria-pressed={tts}
            aria-label={tts ? '关闭朗读' : '开启朗读'}
            onClick={() => {
              if (!supportsSpeech()) {
                show('当前浏览器不支持语音朗读，可换用系统浏览器打开', 'error')
                return
              }
              ttsUserSetRef.current = true
              const next = !tts
              startTtsByGesture()
              setTts(next)
              ttsRef.current = next
              if (!next) {
                stopSpeaking()
              } else if (lastGuide) {
                // 手势内直接播报，确保手机浏览器允许发声
                speak(lastGuide.content)
              }
            }}
          >
            {tts ? '朗读中' : '朗读'}
          </button>
          <button className="ai-guide-close" onClick={onClose} aria-label="关闭">
            <Icon name="close" size={17} />
          </button>
        </div>

        <div className="ai-guide-body" ref={bodyRef}>
          {(canGuide || (onNavigate && treasure)) && (
            <div className="ai-direction">
              {canGuide ? (
                <span className="ai-direction-arrow" style={{ transform: `rotate(${degree}deg)` }}>
                  ↑
                </span>
              ) : (
                <Icon name="location" size={18} />
              )}
              <div className="grow">
                {canGuide ? (
                  <>
                    <strong>距你 {formatDistance(distance)}</strong>
                    <span>
                      {directionName}方向
                      {onNavigate ? ' · 点右侧在地图中查看步行路线' : ''}
                    </span>
                  </>
                ) : (
                  <>
                    <strong>{treasure ? treasure.name : '宝藏点'}</strong>
                    <span>{onNavigate ? '点右侧自动跳转到地图并规划步行路线' : ''}</span>
                  </>
                )}
              </div>
              {onNavigate && (
                <button type="button" className="ai-direction-nav" onClick={() => onNavigate(treasure)}>
                  导航
                </button>
              )}
            </div>
          )}
          {messages.map((message) => (
            <div key={message.id} className={`ai-bubble ${message.role}`}>
              <span className="ai-bubble-text">
                {message.content}
                {message.typing && <span className="typing-cursor" />}
              </span>
              {message.role === 'guide' && !message.typing && message.content && (
                <button
                  type="button"
                  className="ai-bubble-speak"
                  aria-label="朗读这条回复"
                  title="朗读这条回复"
                  onClick={() => {
                    if (!supportsSpeech()) {
                      show('当前浏览器不支持语音朗读，可换用系统浏览器打开', 'error')
                      return
                    }
                    ttsUserSetRef.current = true
                    startTtsByGesture()
                    setTts(true)
                    ttsRef.current = true
                    speak(message.content)
                  }}
                >
                  <Icon name="volume" size={13} />
                </button>
              )}
            </div>
          ))}
        </div>

        {!sending && suggestions.length > 0 && (
          <div className="ai-suggestions">
            {suggestions.slice(0, 3).map((suggestion) => (
              <button key={suggestion} className="ai-suggestion" onClick={() => send(suggestion)}>
                {suggestion}
              </button>
            ))}
          </div>
        )}

        <div className="ai-input-row">
          {canListen && (
            <button
              type="button"
              className={`ai-mic ${listening ? 'active' : ''}`}
              onClick={toggleListening}
              aria-label={listening ? '停止语音输入' : '语音输入'}
              title={listening ? '正在听，请说话…' : '用语音输入'}
            >
              <Icon name="mic" size={18} />
            </button>
          )}
          <input
            value={input}
            placeholder={listening ? '正在听，请说话…' : `问问${personaName}…`}
            maxLength={300}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') send()
            }}
          />
          <button className="btn btn-primary" onClick={() => send()} disabled={sending || !input.trim()}>
            {sending ? '…' : '发送'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}

export default AIGuide
