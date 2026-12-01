import { useState, useEffect, useCallback } from 'react'
import { io } from 'socket.io-client'
import { api } from '../services/api'
import { useSchool } from '../context/SchoolContext'
import Icon from '../components/Icon'
import Skeleton from '../components/Skeleton'
import EmptyState from '../components/EmptyState'
import UserInfoModal from '../components/UserInfoModal'

function Leaderboard() {
  const { currentSchool } = useSchool()
  const [leaderboard, setLeaderboard] = useState([])
  const [userRank, setUserRank] = useState(null)
  const [loading, setLoading] = useState(true)
  const [peerId, setPeerId] = useState(null)
  const schoolKey = currentSchool ? currentSchool._id : ''

  const loadData = useCallback(async () => {
    try {
      const [listData, rankData] = await Promise.all([api.leaderboard.list(), api.leaderboard.rank()])
      setLeaderboard(listData)
      setUserRank(rankData)
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }, [schoolKey])

  useEffect(() => {
    setLoading(true)
    loadData()
    const socket = io()
    // 携带 token 加入本校排行榜房间，避免跨校刷新
    socket.emit('join_leaderboard', {
      token: localStorage.getItem('token'),
      schoolId: schoolKey
    })
    const handler = () => loadData()
    socket.on('leaderboard:update', handler)
    return () => {
      socket.off('leaderboard:update', handler)
      socket.disconnect()
    }
  }, [loadData])

  const podium = leaderboard.slice(0, 3)
  const rest = leaderboard.slice(3, 50)
  const podiumClass = ['first', 'second', 'third']

  return (
    <div className="page">
      <div className="page-head">
        <h1 className="page-title">排行榜</h1>
        <p className="page-sub">全校寻宝高手实时排名</p>
      </div>

      {userRank?.isAdmin && (
        <div className="card">
          <p className="muted" style={{ fontSize: '12.5px', margin: 0 }}>
            管理员账号不参与排行榜排名
          </p>
        </div>
      )}

      {userRank?.rank != null && (
        <div
          className="card"
          style={{
            background: 'linear-gradient(140deg, rgba(124,92,255,.35), rgba(34,211,238,.15))',
            borderColor: 'var(--border-strong)'
          }}
        >
          <div className="row between">
            <div>
              <div className="muted" style={{ fontSize: '12px' }}>
                我的排名
              </div>
              <div style={{ fontSize: '32px', fontWeight: 800 }}>#{userRank.rank}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="muted" style={{ fontSize: '12px' }}>
                当前积分
              </div>
              <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--warning)' }}>
                {userRank.points}
              </div>
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <Skeleton rows={5} />
      ) : leaderboard.length === 0 ? (
        <div className="card">
          <EmptyState icon="trophy" title="暂无排行数据" text="完成寻宝后即可上榜" />
        </div>
      ) : (
        <>
          <div className="podium">
            {podium.map((u, i) => (
              <div key={u._id} className={`podium-item ${podiumClass[i]}`}>
                <button
                  type="button"
                  className="podium-avatar clickable"
                  onClick={() => setPeerId(String(u._id))}
                  aria-label={`查看 ${u.nickname || '用户'} 的信息`}
                >
                  {u.nickname?.charAt(0).toUpperCase() || '?'}
                </button>
                <div className="podium-name">{u.nickname}</div>
                <div className="podium-points">{u.points}</div>
              </div>
            ))}
          </div>

          {rest.map((u, i) => (
            <div key={u._id} className="list-row">
              <div className="rank-no">#{i + 4}</div>
              <button
                type="button"
                className="avatar clickable"
                style={{ width: 38, height: 38, fontSize: 15 }}
                onClick={() => setPeerId(String(u._id))}
                aria-label={`查看 ${u.nickname || '用户'} 的信息`}
              >
                {u.nickname?.charAt(0).toUpperCase() || '?'}
              </button>
              <div className="grow">
                <div className="rank-name">{u.nickname}</div>
                <div className="rank-sub">已解锁 {u.unlockedTreasures?.length || 0} 个宝藏</div>
              </div>
              <div className="rank-points">
                <b>{u.points}</b>
                <div className="rank-sub">积分</div>
              </div>
            </div>
          ))}

          {rest.length === 0 && podium.length > 0 && (
            <p className="text-center muted" style={{ fontSize: '12.5px', marginTop: '8px' }}>
              <Icon name="trophy" size={14} /> 仅展示前三名
            </p>
          )}
        </>
      )}

      {peerId && <UserInfoModal userId={peerId} onClose={() => setPeerId(null)} />}
    </div>
  )
}

export default Leaderboard
