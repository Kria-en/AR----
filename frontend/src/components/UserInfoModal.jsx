import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../services/api'
import Icon from './Icon'
import { useToast } from './Toast'

// 用户信息弹窗：聊天与排行榜共用，点头像查看资料并加好友
function UserInfoModal({ userId, onClose, onStartDirect }) {
  const { show } = useToast()
  const navigate = useNavigate()
  const [info, setInfo] = useState(null)
  const [loading, setLoading] = useState(true)
  const [requesting, setRequesting] = useState(false)

  useEffect(() => {
    let alive = true
    setInfo(null)
    setLoading(true)
    api.friends
      .profile(userId)
      .then((data) => {
        if (alive) setInfo(data)
      })
      .catch((err) => {
        show(err.message || '获取用户信息失败', 'error')
        if (alive) onClose()
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId])

  const handleAddFriend = async () => {
    if (!info || requesting) return
    setRequesting(true)
    try {
      const result = await api.friends.request(info._id)
      show(result.message || '好友申请已发送', 'success')
      setInfo((prev) =>
        prev
          ? { ...prev, relation: result.status === 'accepted' ? 'friend' : 'pending' }
          : prev
      )
    } catch (err) {
      show(err.message || '添加好友失败', 'error')
    } finally {
      setRequesting(false)
    }
  }

  const handleStartDirect = async () => {
    if (!info) return
    try {
      if (onStartDirect) {
        await onStartDirect(info)
      } else {
        const conversation = await api.chat.direct(info._id)
        onClose()
        navigate('/chat', { state: { conversationId: conversation._id } })
      }
    } catch (err) {
      show(err.message || '发起私聊失败', 'error')
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3 style={{ fontSize: '17px' }}>用户信息</h3>
          <button className="modal-close" onClick={onClose} aria-label="关闭">
            <Icon name="close" size={18} />
          </button>
        </div>

        {loading ? (
          <p className="muted text-center">加载中…</p>
        ) : info ? (
          <>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                marginBottom: '18px'
              }}
            >
              {info.avatar ? (
                <img
                  className="chat-avatar"
                  src={info.avatar}
                  alt={info.nickname || '头像'}
                  style={{ objectFit: 'cover' }}
                />
              ) : (
                <span className="chat-avatar">
                  {info.nickname ? info.nickname.slice(0, 1) : '?'}
                </span>
              )}
              <div>
                <div style={{ fontWeight: 700, fontSize: '15px' }}>{info.nickname}</div>
                <div className="muted" style={{ fontSize: '12.5px', marginTop: '4px' }}>
                  {info.points || 0} 积分
                  {info.relation === 'friend' ? ' · 已是好友' : ''}
                </div>
              </div>
            </div>

            <div style={{ marginBottom: '14px' }}>
              <div className="chat-peer-label">
                成就 {(info.achievements || []).length > 0 ? `· ${info.achievements.length}` : ''}
              </div>
              {(info.achievements || []).length === 0 ? (
                <p className="muted" style={{ fontSize: '12.5px', margin: 0 }}>
                  还没有解锁成就
                </p>
              ) : (
                <div className="chat-peer-chips">
                  {info.achievements.map((item, index) => (
                    <span key={`${item.name}-${index}`} className="chat-peer-chip">
                      {item.name}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div style={{ marginBottom: '18px' }}>
              <div className="chat-peer-label">
                已解锁宝藏 {(info.treasures || []).length > 0 ? `· ${info.treasures.length}` : ''}
              </div>
              {(info.treasures || []).length === 0 ? (
                <p className="muted" style={{ fontSize: '12.5px', margin: 0 }}>
                  还没有解锁宝藏点
                </p>
              ) : (
                <div className="chat-peer-treasures">
                  {info.treasures.map((item) => (
                    <div key={item._id} className="chat-peer-treasure">
                      <span className="grow">{item.name}</span>
                      <span className="muted" style={{ fontSize: '11.5px' }}>
                        难度 {item.difficulty}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {info.relation === 'friend' && (
              <button className="btn btn-primary" style={{ width: '100%' }} onClick={handleStartDirect}>
                <Icon name="chat" size={16} /> 发私聊
              </button>
            )}
            {info.relation === 'none' && (
              <button
                className="btn btn-primary"
                style={{ width: '100%' }}
                onClick={handleAddFriend}
                disabled={requesting}
              >
                <Icon name="plus" size={16} /> {requesting ? '发送中…' : '加为好友'}
              </button>
            )}
            {info.relation === 'pending' && (
              <p className="muted text-center" style={{ fontSize: '13px' }}>
                好友申请已发送，等待对方通过
              </p>
            )}
            {info.relation === 'incoming' && (
              <button
                className="btn btn-secondary"
                style={{ width: '100%' }}
                onClick={() => {
                  onClose()
                  navigate('/friends')
                }}
              >
                对方已申请加你为好友，去好友页处理
              </button>
            )}
            {info.relation === 'self' && (
              <p className="muted text-center" style={{ fontSize: '13px' }}>
                这是你自己
              </p>
            )}
          </>
        ) : null}
      </div>
    </div>
  )
}

export default UserInfoModal
