import { useEffect, useRef, useState } from 'react'
import { io } from 'socket.io-client'
import { api } from '../services/api'
import Icon from '../components/Icon'
import { useToast } from '../components/Toast'

const EMOJIS = ['😀', '🎉', '👍', '🔥', '❤️']

function formatTime(value) {
  if (!value) return ''
  return new Date(value).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
}

function dayKey(value) {
  return new Date(value).toDateString()
}

function formatDate(value) {
  const target = new Date(value)
  const today = new Date()
  const yesterday = new Date(today.getTime() - 24 * 60 * 60 * 1000)
  if (dayKey(target) === dayKey(today)) return '今天'
  if (dayKey(target) === dayKey(yesterday)) return '昨天'
  return target.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' })
}

// 聊天：会话列表 + 校园广场/私聊，Socket 实时收发
function Chat({ user }) {
  const { show } = useToast()
  const [conversations, setConversations] = useState([])
  const [active, setActive] = useState(null)
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [contactsOpen, setContactsOpen] = useState(false)
  const [contacts, setContacts] = useState([])
  const endRef = useRef(null)
  const activeRef = useRef(null)

  useEffect(() => {
    activeRef.current = active
  }, [active])

  const loadConversations = async () => {
    try {
      const list = await api.chat.conversations()
      setConversations(Array.isArray(list) ? list : [])
    } catch (err) {
      // 首次加载失败时提示，轮询失败静默
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadConversations()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const socket = io()
    socket.emit('chat:join', { token: localStorage.getItem('token') })
    const onMessage = ({ conversationId, message }) => {
      const current = activeRef.current
      if (current && String(current._id) === String(conversationId)) {
        setMessages((prev) =>
          prev.some((item) => String(item._id) === String(message._id))
            ? prev
            : [...prev, message]
        )
        api.chat.read(conversationId).catch(() => {})
      }
      loadConversations()
    }
    const onError = (payload) => show(payload.message || '发送失败', 'error')
    socket.on('chat:message', onMessage)
    socket.on('chat:error', onError)
    return () => {
      socket.off('chat:message', onMessage)
      socket.off('chat:error', onError)
      socket.disconnect()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages.length, active])

  const openConversation = async (conversation) => {
    setActive({ ...conversation, unread: 0 })
    setMessages([])
    try {
      const data = await api.chat.messages(conversation._id)
      setMessages(Array.isArray(data.messages) ? data.messages : [])
      if (data.conversation) setActive({ ...data.conversation, unread: 0 })
      loadConversations()
    } catch (err) {
      show(err.message || '加载消息失败', 'error')
    }
  }

  const handleSend = async () => {
    const content = input.trim()
    if (!content || !active || sending) return
    setSending(true)
    setInput('')
    try {
      const result = await api.chat.send(active._id, content)
      setMessages((prev) =>
        prev.some((item) => String(item._id) === String(result.message._id))
          ? prev
          : [...prev, result.message]
      )
      loadConversations()
    } catch (err) {
      setInput(content)
      show(err.message || '发送失败', 'error')
    } finally {
      setSending(false)
    }
  }

  const openContacts = async () => {
    setContactsOpen(true)
    try {
      const list = await api.chat.contacts()
      setContacts(Array.isArray(list) ? list : [])
    } catch (err) {
      setContacts([])
    }
  }

  const startDirect = async (contact) => {
    try {
      const conversation = await api.chat.direct(contact._id)
      setContactsOpen(false)
      await openConversation(conversation)
    } catch (err) {
      show(err.message || '创建会话失败', 'error')
    }
  }

  if (!active) {
    return (
      <div className="page chat-page">
        <div className="page-head">
          <h1 className="page-title">消息</h1>
          <p className="page-sub">校园广场与同学私聊，支持实时收发</p>
        </div>

        <button className="btn btn-secondary mb-16" onClick={openContacts}>
          <Icon name="user" size={17} /> 发起私聊
        </button>

        {loading ? (
          <div className="card muted">加载中…</div>
        ) : conversations.length === 0 ? (
          <div className="card">
            <p className="muted" style={{ fontSize: '13px' }}>
              还没有会话，去校园广场打个招呼吧。
            </p>
          </div>
        ) : (
          <div className="card" style={{ padding: '4px 12px' }}>
            {conversations.map((conversation) => (
              <button
                key={conversation._id}
                className={`chat-conv ${conversation.unread > 0 ? 'unread' : ''}`}
                onClick={() => openConversation(conversation)}
              >
                <span className={`chat-avatar ${conversation.isGroup ? 'group' : ''}`}>
                  {conversation.avatarText}
                </span>
                <span className="grow" style={{ textAlign: 'left' }}>
                  <span className="chat-conv-top">
                    <span className="chat-conv-title">
                      {conversation.title}
                      {conversation.isGroup && <span className="chat-tag">群聊</span>}
                    </span>
                    <span className="chat-conv-time">
                      {formatTime(conversation.lastMessageAt)}
                    </span>
                  </span>
                  <span className="chat-conv-bottom">
                    <span className="chat-conv-last">
                      {conversation.lastMessage || '还没有消息'}
                    </span>
                    {conversation.unread > 0 && (
                      <span className="chat-unread">
                        {conversation.unread > 99 ? '99+' : conversation.unread}
                      </span>
                    )}
                  </span>
                </span>
              </button>
            ))}
          </div>
        )}

        {contactsOpen && (
          <div className="modal-backdrop" onClick={() => setContactsOpen(false)}>
            <div className="modal" onClick={(event) => event.stopPropagation()}>
              <h3 style={{ fontSize: '17px', marginBottom: '12px' }}>选择聊天对象</h3>
              {contacts.length === 0 ? (
                <p className="muted" style={{ fontSize: '13px' }}>
                  暂无可聊天的同学。
                </p>
              ) : (
                <div className="chat-contacts">
                  {contacts.map((contact) => (
                    <button
                      key={contact._id}
                      className="chat-contact"
                      onClick={() => startDirect(contact)}
                    >
                      <span className="chat-avatar small">
                        {contact.nickname ? contact.nickname.slice(0, 1) : '?'}
                      </span>
                      <span className="grow" style={{ textAlign: 'left' }}>
                        <span className="chat-conv-title">{contact.nickname}</span>
                        <span className="chat-conv-last">{contact.points || 0} 积分</span>
                      </span>
                      <Icon name="chevron" size={15} />
                    </button>
                  ))}
                </div>
              )}
              <button
                type="button"
                className="btn btn-secondary"
                style={{ marginTop: '12px' }}
                onClick={() => setContactsOpen(false)}
              >
                取消
              </button>
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="page chat-page chat-thread-page">
      <div className="chat-head">
        <button
          className="chat-back"
          onClick={() => {
            setActive(null)
            loadConversations()
          }}
          aria-label="返回"
        >
          <Icon name="chevron" size={18} />
        </button>
        <span className={`chat-avatar ${active.isGroup ? 'group' : ''}`}>
          {active.avatarText}
        </span>
        <div className="grow">
          <div className="chat-head-title">{active.title}</div>
          <div className="chat-head-sub">{active.isGroup ? '校区群聊' : '私聊'}</div>
        </div>
      </div>

      <div className="chat-messages">
        {messages.length === 0 && (
          <div className="chat-empty muted">还没有消息，发一条打个招呼吧</div>
        )}
        {messages.map((message, index) => {
          const prev = messages[index - 1]
          const showDate = !prev || dayKey(prev.createdAt) !== dayKey(message.createdAt)
          return (
            <div key={message._id}>
              {showDate && <div className="chat-date">{formatDate(message.createdAt)}</div>}
              <div className={`chat-row ${message.mine ? 'mine' : ''}`}>
                {!message.mine && (
                  <span className="chat-avatar small">
                    {message.senderName ? message.senderName.slice(0, 1) : '?'}
                  </span>
                )}
                <div className="chat-bubble-wrap">
                  {active.isGroup && !message.mine && (
                    <div className="chat-sender">{message.senderName}</div>
                  )}
                  <div className="chat-bubble">{message.content}</div>
                  <div className="chat-time">{formatTime(message.createdAt)}</div>
                </div>
              </div>
            </div>
          )
        })}
        <div ref={endRef} />
      </div>

      <div className="chat-input-bar">
        <div className="chat-emojis">
          {EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => setInput((prev) => prev + emoji)}
              aria-label={`插入 ${emoji}`}
            >
              {emoji}
            </button>
          ))}
        </div>
        <div className="row gap-8">
          <input
            type="text"
            value={input}
            maxLength={1000}
            placeholder="说点什么…"
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                handleSend()
              }
            }}
          />
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleSend}
            disabled={sending || !input.trim()}
          >
            发送
          </button>
        </div>
      </div>
    </div>
  )
}

export default Chat
