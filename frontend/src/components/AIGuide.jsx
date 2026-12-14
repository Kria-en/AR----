import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { api } from '../services/api'
import { bearing, distanceMeters, formatDistance } from '../services/geo'
import AiAvatar from './AiAvatar'
import Icon from './Icon'

const DEFAULT_SUGGESTIONS = ['这里有什么故事？', '给点提示', '这题到底考什么？']
const DIRECTION_NAMES = ['正北', '东北', '正东', '东南', '正南', '西南', '正西', '西北']

// 浏览器原生语音合成/语音识别能力探测，不支持时对应入口直接隐藏
const canSpeak = typeof window !== 'undefined' && Boolean(window.speechSynthesis)
const SpeechRecognitionCtor =
  typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null
const canListen = Boolean(SpeechRecognitionCtor)

function AIGuide({ open, treasure, userCoords, onClose, onNavigate }) {
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [suggestions, setSuggestions] = useState(DEFAULT_SUGGESTIONS)
  // 默认开启朗读，用户可点右上角「朗读」随时关闭
  const [tts, setTts] = useState(canSpeak)
  // 是否正在朗读：只驱动数字人头像动嘴与声波动画，不影响对话逻辑
  const [speaking, setSpeaking] = useState(false)
  const [listening, setListening] = useState(false)
  const bodyRef = useRef(null)
  const timerRef = useRef(null)
  const sendingRef = useRef(false)
  const ttsRef = useRef(canSpeak)
  const recognitionRef = useRef(null)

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

  function stopSpeech() {
    setSpeaking(false)
    try {
      if (window.speechSynthesis) window.speechSynthesis.cancel()
    } catch (err) {
      // 部分浏览器不支持语音合成，忽略
    }
  }

  function speak(text) {
    if (!ttsRef.current || !window.speechSynthesis || !text) return
    try {
      window.speechSynthesis.cancel()
      const utterance = new window.SpeechSynthesisUtterance(text)
      utterance.lang = 'zh-CN'
      utterance.rate = 1.02
      // 朗读状态用于头像动嘴，语音失败时直接恢复常态
      utterance.onstart = () => setSpeaking(true)
      utterance.onend = () => setSpeaking(false)
      utterance.onerror = () => setSpeaking(false)
      window.speechSynthesis.speak(utterance)
    } catch (err) {
      // 语音失败不影响文字对话
      setSpeaking(false)
    }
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
      stopSpeech()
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
    stopSpeech()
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
    stopSpeech()
    stopListening()
  }, [open])

  useEffect(
    () => () => {
      clearTyping()
      stopSpeech()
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

  const speakable = typeof window !== 'undefined' && Boolean(window.speechSynthesis)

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
          {speakable && (
            <button
              className={`ai-tts-toggle ${tts ? 'active' : ''}`}
              onClick={() => {
                const next = !tts
                setTts(next)
                ttsRef.current = next
                if (!next) stopSpeech()
                else {
                  const last = [...messages].reverse().find((message) => message.role === 'guide')
                  if (last && last.content) speak(last.content)
                }
              }}
            >
              {tts ? '朗读中' : '朗读'}
            </button>
          )}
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
              {message.content}
              {message.typing && <span className="typing-cursor" />}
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
