import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { io } from 'socket.io-client'
import { api } from '../services/api'
import { getToken } from '../services/authStorage'
import Icon from '../components/Icon'
import UserInfoModal from '../components/UserInfoModal'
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
  const navigate = useNavigate()
  const location = useLocation()
  const handledRef = useRef('')
  const [conversations, setConversations] = useState([])
  const [active, setActive] = useState(null)
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [showGroupForm, setShowGroupForm] = useState(false)
  const [groupName, setGroupName] = useState('')
  const [contacts, setContacts] = useState([])
  const [selectedMembers, setSelectedMembers] = useState([])
  const [loadingContacts, setLoadingContacts] = useState(false)
  const [creating, setCreating] = useState(false)
  // 聊天广场点头像查看用户信息
  const [peerId, setPeerId] = useState(null)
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
    socket.emit('chat:join', { token: getToken() })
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
    socket.on('chat:conversation', loadConversations)
    socket.on('chat:error', onError)
    return () => {
      socket.off('chat:message', onMessage)
      socket.off('chat:conversation', loadConversations)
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

  // 建群：打开面板时加载好友列表
  const openGroupForm = async () => {
    setShowGroupForm(true)
    setGroupName('')
    setSelectedMembers([])
    setLoadingContacts(true)
    try {
      const list = await api.chat.contacts()
      setContacts(Array.isArray(list) ? list : [])
    } catch (err) {
      show(err.message || '加载好友失败', 'error')
    } finally {
      setLoadingContacts(false)
    }
  }

  const toggleMember = (id) => {
    setSelectedMembers((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    )
  }

  const openPeer = (senderId) => {
    if (senderId) setPeerId(String(senderId))
  }

  const handleCreateGroup = async () => {
    const name = groupName.trim()
    if (!name || selectedMembers.length === 0 || creating) return
    setCreating(true)
    try {
      const conversation = await api.chat.createGroup(name, selectedMembers)
      setShowGroupForm(false)
      await loadConversations()
      openConversation({ ...conversation, unread: 0 })
      show('群聊已创建', 'success')
    } catch (err) {
      show(err.message || '创建群聊失败', 'error')
    } finally {
      setCreating(false)
    }
  }

  // 从好友页「发消息」跳转过来时，直接打开对应会话
  useEffect(() => {
    const id = location.state && location.state.conversationId
    if (!id || handledRef.current === String(id)) return
    handledRef.current = String(id)
    openConversation({ _id: id, title: '私聊', avatarText: '聊', isGroup: false, unread: 0 })
    navigate('/chat', { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state])

  if (!active) {
    return (
      <div className="page chat-page">
        <div className="page-head">
          <h1 className="page-title">消息</h1>
          <p className="page-sub">校园广场、群聊与私聊，支持实时收发</p>
        </div>

        <div className="row gap-8 mb-16">
          <button className="btn btn-secondary grow" onClick={() => navigate('/friends')}>
            <Icon name="plus" size={17} /> 添加好友
          </button>
          <button className="btn btn-primary grow" onClick={openGroupForm}>
            <Icon name="chat" size={17} /> 发起群聊
          </button>
        </div>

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

        {showGroupForm && (
          <div className="modal-backdrop" onClick={() => setShowGroupForm(false)}>
            <div className="modal" onClick={(e) => e.stopPropagation()}>
              <div className="modal-head">
                <h3 style={{ fontSize: '17px' }}>发起群聊</h3>
                <button
                  className="modal-close"
                  onClick={() => setShowGroupForm(false)}
                  aria-label="关闭"
                >
                  <Icon name="close" size={18} />
                </button>
              </div>

              <div className="input-group">
                <label>群名称 *</label>
                <input
                  type="text"
                  value={groupName}
                  maxLength={20}
                  placeholder="给群聊起个名字"
                  onChange={(e) => setGroupName(e.target.value)}
                />
              </div>

              <div className="input-group">
                <label>选择好友（已选 {selectedMembers.length} 人）</label>
                {loadingContacts ? (
                  <p className="muted" style={{ fontSize: '12.5px' }}>
                    加载好友中…
                  </p>
                ) : contacts.length === 0 ? (
                  <p className="muted" style={{ fontSize: '12.5px' }}>
                    还没有好友，先去「添加好友」认识同学吧。
                  </p>
                ) : (
                  <div style={{ maxHeight: '240px', overflowY: 'auto' }}>
                    {contacts.map((contact) => {
                      const checked = selectedMembers.includes(String(contact._id))
                      return (
                        <button
                          key={contact._id}
                          type="button"
                          onClick={() => toggleMember(String(contact._id))}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '10px',
                            width: '100%',
                            padding: '9px 10px',
                            marginBottom: '8px',
                            borderRadius: '10px',
                            textAlign: 'left',
                            cursor: 'pointer',
                            background: checked ? 'rgba(201,168,106,.14)' : 'transparent',
                            border: `1px solid ${
                              checked ? 'rgba(201,168,106,.45)' : 'var(--border)'
                            }`
                          }}
                        >
                          <span className="chat-avatar small">{contact.nickname?.slice(0, 1) || '?'}</span>
                          <span className="grow" style={{ fontSize: '13.5px' }}>
                            {contact.nickname}
                          </span>
                          <span
                            className="muted"
                            style={{ fontSize: '12px', color: checked ? 'var(--primary)' : 'var(--muted)' }}
                          >
                            {checked ? '已选' : '选择'}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>

              <div className="grid-2">
                <button className="btn btn-secondary" onClick={() => setShowGroupForm(false)}>
                  取消
                </button>
                <button
                  className="btn btn-primary"
                  onClick={handleCreateGroup}
                  disabled={creating || !groupName.trim() || selectedMembers.length === 0}
                >
                  {creating ? '创建中…' : '创建群聊'}
                </button>
              </div>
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
          <div className="chat-head-sub">
            {active.isGroup
              ? active.memberCount
                ? `群聊 · ${active.memberCount}人`
                : '校区群聊'
              : '私聊'}
          </div>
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
                  <button
                    type="button"
                    className="chat-avatar small clickable"
                    onClick={() => openPeer(message.senderId)}
                    aria-label={`查看 ${message.senderName || '用户'} 的信息`}
                  >
                    {message.senderName ? message.senderName.slice(0, 1) : '?'}
                  </button>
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
        <div className="chat-input-row">
          <input
            className="chat-input"
            type="text"
            value={input}
            maxLength={1000}
            autoComplete="off"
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
            className="btn btn-primary chat-send"
            onClick={handleSend}
            disabled={sending || !input.trim()}
          >
            发送
          </button>
        </div>
      </div>

      {peerId && (
        <UserInfoModal
          userId={peerId}
          onClose={() => setPeerId(null)}
          onStartDirect={async (info) => {
            const conversation = await api.chat.direct(info._id)
            setPeerId(null)
            openConversation({ ...conversation, unread: 0 })
          }}
        />
      )}
    </div>
  )
}

export default Chat
