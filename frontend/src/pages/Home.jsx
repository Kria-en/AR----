import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../services/api'
import { useSchool } from '../context/SchoolContext'
import AIGuide from '../components/AIGuide'
import Icon from '../components/Icon'
import ProgressRing from '../components/ProgressRing'
import Skeleton from '../components/Skeleton'
import EmptyState from '../components/EmptyState'

const QUICK_LINKS = [
  { to: '/map', icon: 'map', tone: 'tone-cyan', label: '校园地图', sub: '查看宝藏位置' },
  { to: '/ar', icon: 'scan', tone: 'tone-violet', label: 'AR 寻宝', sub: '识别地标解锁' },
  { to: '/tasks', icon: 'target', tone: 'tone-orange', label: '任务中心', sub: '答题解谜挑战' },
  { to: '/leaderboard', icon: 'trophy', tone: 'tone-blue', label: '排行榜', sub: '查看全校排名' }
]

function Home({ user }) {
  const { currentSchool, schools } = useSchool()
  const [treasures, setTreasures] = useState([])
  const [activity, setActivity] = useState(null)
  const [loading, setLoading] = useState(true)
  const [guideTreasure, setGuideTreasure] = useState(null)
  const schoolKey = currentSchool ? currentSchool._id : ''

  useEffect(() => {
    loadTreasures()
    loadActivity()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolKey, user])

  const loadTreasures = async () => {
    try {
      const data = await api.treasures.list()
      setTreasures(data)
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  const loadActivity = async () => {
    try {
      const data = await api.activities.active()
      setActivity(data)
    } catch (err) {
      setActivity(null)
    }
  }

  const isUnlocked = (id) =>
    user.unlockedTreasures?.some((tid) => tid === id || tid === String(id))

  const unlockedCount = treasures.filter((t) => isUnlocked(t._id)).length
  const progress = treasures.length > 0 ? (unlockedCount / treasures.length) * 100 : 0

  return (
    <div className="page">
      <div className="home-greeting">
        <p className="home-hello">欢迎回来</p>
        <h1 className="home-name">你好，{user.nickname}</h1>
        <p className="home-hello">准备好开始今天的寻宝了吗？</p>
        {schools.length > 1 && currentSchool && (
          <span className="chip mt-8">
            <Icon name="location" size={13} /> {currentSchool.name}
          </span>
        )}
      </div>

      {activity && (
        <div className="activity-banner">
          <div className="activity-badge">活动</div>
          <div className="grow">
            <div className="activity-title">{activity.name}</div>
            <div className="activity-sub">
              积分 x{activity.rewardMultiplier} · 截止 {new Date(activity.endAt).toLocaleString()}
            </div>
          </div>
        </div>
      )}

      <div className="home-stat-card">
        <div className="home-stat-ring">
          <ProgressRing value={progress} size={108} label="寻宝进度" />
        </div>
        <div className="home-stat-info">
          <div className="home-stat-row">
            <span className="muted">当前积分</span>
            <strong style={{ color: 'var(--warning)' }}>{user.points || 0}</strong>
          </div>
          <div className="home-stat-row">
            <span className="muted">已解锁宝藏</span>
            <strong style={{ color: 'var(--success)' }}>
              {unlockedCount}/{treasures.length}
            </strong>
          </div>
          <div className="home-stat-row">
            <span className="muted">完成任务</span>
            <strong style={{ color: 'var(--primary)' }}>
              {user.completedTasks?.length || 0}
            </strong>
          </div>
        </div>
      </div>

      <h3 style={{ marginBottom: '12px' }}>快速入口</h3>
      <div className="quick-grid mb-16">
        {QUICK_LINKS.map((item) => (
          <Link key={item.to} to={item.to} className="quick-tile">
            <div className={`quick-icon ${item.tone}`}>
              <Icon name={item.icon} size={21} />
            </div>
            <div>
              <div className="quick-label">{item.label}</div>
              <div className="quick-sub">{item.sub}</div>
            </div>
          </Link>
        ))}
      </div>

      <div className="row between" style={{ marginBottom: '12px' }}>
        <h3>宝藏点</h3>
        <span className="muted" style={{ fontSize: '12px' }}>
          共 {treasures.length} 个
        </span>
      </div>

      {loading ? (
        <Skeleton rows={3} />
      ) : treasures.length === 0 ? (
        <div className="card">
          <EmptyState icon="gift" title="暂无宝藏点" text="敬请期待管理员发布新的宝藏" />
        </div>
      ) : (
        <div className="treasure-grid">
          {treasures.map((treasure) => {
            const unlocked = isUnlocked(treasure._id)
            const cover =
              treasure.image ||
              `https://trae-api-cn.mchost.guru/api/ide/v1/text_to_image?prompt=${encodeURIComponent(
                treasure.name + ' campus landmark photo'
              )}&image_size=landscape_4_3`
            return (
              <div
                key={treasure._id}
                className="treasure-card"
                role="button"
                tabIndex={0}
                style={{ cursor: 'pointer' }}
                onClick={() => setGuideTreasure(treasure)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') setGuideTreasure(treasure)
                }}
              >
                <div className="treasure-cover">
                  <img
                    src={cover}
                    alt={treasure.name}
                    loading="lazy"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none'
                    }}
                  />
                  {unlocked && <span className="badge badge-success treasure-badge">已解锁</span>}
                  <div className="treasure-overlay">
                    <div className="treasure-name">{treasure.name}</div>
                    <div className="treasure-points">+{treasure.rewardPoints} 积分</div>
                    <div className="treasure-points" style={{ opacity: 0.85 }}>
                      {treasure.aiPersona && treasure.aiPersona.name
                        ? `和${treasure.aiPersona.name}聊聊 →`
                        : '问问 AI 向导 →'}
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <AIGuide
        open={Boolean(guideTreasure)}
        treasure={guideTreasure}
        onClose={() => setGuideTreasure(null)}
      />
    </div>
  )
}

export default Home
