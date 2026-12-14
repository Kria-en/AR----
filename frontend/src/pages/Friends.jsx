import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../services/api'
import Icon from '../components/Icon'
import { useToast } from '../components/Toast'

// 好友中心：QQ 风格的好友列表、新朋友申请与添加好友
function Friends() {
  const { show } = useToast()
  const navigate = useNavigate()
  const [tab, setTab] = useState('friends')
  const [friends, setFriends] = useState([])
  const [requests, setRequests] = useState({ incoming: [], outgoing: [], count: 0 })
  const [suggestions, setSuggestions] = useState([])
  const [keyword, setKeyword] = useState('')
  const [results, setResults] = useState([])
  const [searched, setSearched] = useState(false)
  const [searching, setSearching] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')

  const loadAll = async () => {
    try {
      const [friendList, requestData, recommendList] = await Promise.all([
        api.friends.list(),
        api.friends.requests(),
        api.friends.suggestions().catch(() => [])
      ])
      setFriends(Array.isArray(friendList) ? friendList : [])
      setRequests({
        incoming: Array.isArray(requestData.incoming) ? requestData.incoming : [],
        outgoing: Array.isArray(requestData.outgoing) ? requestData.outgoing : [],
        count: requestData.count || 0
      })
      setSuggestions(Array.isArray(recommendList) ? recommendList : [])
    } catch (err) {
      show(err.message || '加载好友失败', 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const startChat = async (friend) => {
    setBusy(friend._id)
    try {
      const conversation = await api.chat.direct(friend._id)
      navigate('/chat', { state: { conversationId: conversation._id } })
    } catch (err) {
      show(err.message || '无法发起聊天', 'error')
    } finally {
      setBusy('')
    }
  }

  const removeFriend = async (friend) => {
    if (!window.confirm(`确定删除好友「${friend.nickname}」吗？删除后不能继续私聊。`)) return
    try {
      await api.friends.remove(friend._id)
      show('已删除好友', 'success')
      await loadAll()
    } catch (err) {
      show(err.message || '删除失败', 'error')
    }
  }

  const handleAccept = async (request) => {
    try {
      const result = await api.friends.accept(request._id)
      const bonus = Number(result && result.bonusPoints) || 0
      show(
        bonus > 0 ? `成为好友，双方各 +${bonus} 积分` : '已添加为好友',
        'success'
      )
      await loadAll()
    } catch (err) {
      show(err.message || '处理失败', 'error')
    }
  }

  const handleReject = async (request) => {
    try {
      await api.friends.reject(request._id)
      show('已拒绝申请', 'success')
      await loadAll()
    } catch (err) {
      show(err.message || '处理失败', 'error')
    }
  }

  const handleSearch = async (event) => {
    event.preventDefault()
    const q = keyword.trim()
    if (!q) return
    setSearching(true)
    try {
      const list = await api.friends.search(q)
      setResults(Array.isArray(list) ? list : [])
      setSearched(true)
    } catch (err) {
      show(err.message || '搜索失败', 'error')
    } finally {
      setSearching(false)
    }
  }

  const sendRequest = async (target) => {
    setBusy(target._id)
    try {
      const result = await api.friends.request(target._id)
      show(result.message || '好友申请已发送', 'success')
      setResults((prev) =>
        prev.map((item) =>
          item._id === target._id ? { ...item, relation: 'pending' } : item
        )
      )
      setSuggestions((prev) => prev.filter((item) => item._id !== target._id))
      await loadAll()
    } catch (err) {
      show(err.message || '发送申请失败', 'error')
    } finally {
      setBusy('')
    }
  }

  const renderAddButton = (item) => {
    if (item.relation === 'friend') return <span className="qq-sub">已是好友</span>
    if (item.relation === 'pending') return <span className="qq-sub">等待验证</span>
    return (
      <button
        type="button"
        className="qq-accept"
        disabled={busy === item._id}
        onClick={() => sendRequest(item)}
      >
        <Icon name="plus" size={14} /> 加好友
      </button>
    )
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1 className="page-title">好友</h1>
        <p className="page-sub">添加好友后才能互相发送私聊</p>
      </div>

      {tab !== 'add' && (
        <div className="card qq-invite-tip">
          <Icon name="gift" size={18} />
          <span className="grow">
            <span className="qq-name">邀请好友得积分</span>
            <span className="qq-sub">邀请同学成为好友，双方各 +10 积分</span>
          </span>
          <button type="button" className="qq-accept" onClick={() => setTab('add')}>
            <Icon name="plus" size={14} /> 去邀请
          </button>
        </div>
      )}

      <div className="tabs qq-tabs">
        <button className={`tab ${tab === 'friends' ? 'active' : ''}`} onClick={() => setTab('friends')}>
          好友{friends.length > 0 ? ` ${friends.length}` : ''}
        </button>
        <button className={`tab ${tab === 'requests' ? 'active' : ''}`} onClick={() => setTab('requests')}>
          新朋友
          {requests.count > 0 && <span className="qq-tab-dot">{requests.count}</span>}
        </button>
        <button className={`tab ${tab === 'add' ? 'active' : ''}`} onClick={() => setTab('add')}>
          添加好友
        </button>
      </div>

      {tab === 'friends' && (
        <>
          {loading ? (
            <div className="card muted">加载中…</div>
          ) : friends.length === 0 ? (
            <div className="card">
              <p className="muted" style={{ fontSize: '13px' }}>
                还没有好友，去「添加好友」里找同学吧。
              </p>
            </div>
          ) : (
            <div className="qq-list">
              {friends.map((friend) => (
                <div key={friend._id} className="qq-friend-item">
                  <span className="qq-avatar">{friend.nickname?.slice(0, 1) || '?'}</span>
                  <span className="grow">
                    <span className="qq-name">{friend.nickname}</span>
                    <span className="qq-sub">{friend.points || 0} 积分</span>
                  </span>
                  <button
                    type="button"
                    className="qq-accept"
                    disabled={busy === friend._id}
                    onClick={() => startChat(friend)}
                  >
                    <Icon name="chat" size={14} /> 发消息
                  </button>
                  <button
                    type="button"
                    className="qq-icon-btn"
                    onClick={() => removeFriend(friend)}
                    aria-label="删除好友"
                  >
                    <Icon name="close" size={15} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {tab === 'requests' && (
        <>
          <h3 className="section-title">新朋友</h3>
          {requests.incoming.length === 0 ? (
            <div className="card">
              <p className="muted" style={{ fontSize: '13px' }}>
                暂无待处理的好友申请。
              </p>
            </div>
          ) : (
            <div className="qq-list">
              {requests.incoming.map((request) => (
                <div key={request._id} className="qq-friend-item">
                  <span className="qq-avatar">
                    {request.user?.nickname?.slice(0, 1) || '?'}
                  </span>
                  <span className="grow">
                    <span className="qq-name">{request.user?.nickname || '未知用户'}</span>
                    <span className="qq-sub">请求添加你为好友</span>
                  </span>
                  <button
                    type="button"
                    className="qq-accept"
                    onClick={() => handleAccept(request)}
                  >
                    同意
                  </button>
                  <button
                    type="button"
                    className="qq-reject"
                    onClick={() => handleReject(request)}
                  >
                    拒绝
                  </button>
                </div>
              ))}
            </div>
          )}

          <h3 className="section-title">我发出的申请</h3>
          {requests.outgoing.length === 0 ? (
            <div className="card">
              <p className="muted" style={{ fontSize: '13px' }}>
                暂无等待通过的申请。
              </p>
            </div>
          ) : (
            <div className="qq-list">
              {requests.outgoing.map((request) => (
                <div key={request._id} className="qq-friend-item">
                  <span className="qq-avatar">
                    {request.user?.nickname?.slice(0, 1) || '?'}
                  </span>
                  <span className="grow">
                    <span className="qq-name">{request.user?.nickname || '未知用户'}</span>
                    <span className="qq-sub">等待对方通过</span>
                  </span>
                  <span className="badge badge-warn">待通过</span>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {tab === 'add' && (
        <>
          <form className="qq-search" onSubmit={handleSearch}>
            <Icon name="search" size={17} />
            <input
              type="text"
              value={keyword}
              maxLength={20}
              placeholder="输入昵称查找同校区同学"
              onChange={(e) => setKeyword(e.target.value)}
            />
            <button type="submit" className="qq-search-btn" disabled={searching || !keyword.trim()}>
              {searching ? '搜索中' : '搜索'}
            </button>
          </form>

          {searched ? (
            <>
              <h3 className="section-title">搜索结果</h3>
              {results.length === 0 ? (
                <div className="card">
                  <p className="muted" style={{ fontSize: '13px' }}>
                    没有找到该同学，换个昵称试试。
                  </p>
                </div>
              ) : (
                <div className="qq-list">
                  {results.map((item) => (
                    <div key={item._id} className="qq-friend-item">
                      <span className="qq-avatar">{item.nickname?.slice(0, 1) || '?'}</span>
                      <span className="grow">
                        <span className="qq-name">{item.nickname}</span>
                        <span className="qq-sub">{item.points || 0} 积分</span>
                      </span>
                      {renderAddButton(item)}
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <>
              <h3 className="section-title">推荐同学</h3>
              {suggestions.length === 0 ? (
                <div className="card">
                  <p className="muted" style={{ fontSize: '13px' }}>
                    暂无推荐，直接搜索昵称添加好友吧。
                  </p>
                </div>
              ) : (
                <div className="qq-list">
                  {suggestions.map((item) => (
                    <div key={item._id} className="qq-friend-item">
                      <span className="qq-avatar">{item.nickname?.slice(0, 1) || '?'}</span>
                      <span className="grow">
                        <span className="qq-name">{item.nickname}</span>
                        <span className="qq-sub">{item.points || 0} 积分</span>
                      </span>
                      <button
                        type="button"
                        className="qq-accept"
                        disabled={busy === item._id}
                        onClick={() => sendRequest(item)}
                      >
                        <Icon name="plus" size={14} /> 加好友
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  )
}

export default Friends
