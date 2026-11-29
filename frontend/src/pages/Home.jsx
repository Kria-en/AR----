import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../services/api'
import { useSchool } from '../context/SchoolContext'
import { useToast } from '../components/Toast'
import AIGuide from '../components/AIGuide'
import Icon from '../components/Icon'
import ProgressRing from '../components/ProgressRing'
import Skeleton from '../components/Skeleton'
import EmptyState from '../components/EmptyState'
import SharePoster from '../components/SharePoster'

const QUICK_LINKS = [
  { to: '/map', icon: 'map', tone: 'tone-cyan', label: '校园地图', sub: '查看宝藏位置' },
  { to: '/ar', icon: 'scan', tone: 'tone-violet', label: 'AR 寻宝', sub: '识别地标解锁' },
  { to: '/tasks', icon: 'target', tone: 'tone-orange', label: '任务中心', sub: '答题解谜挑战' },
  { to: '/chapters', icon: 'list', tone: 'tone-blue', label: '主线剧情', sub: '按章节探索校园' },
  { to: '/activities', icon: 'zap', tone: 'tone-orange', label: '校园活动', sub: '组队与定向赛' },
  { to: '/chat', icon: 'chat', tone: 'tone-cyan', label: '校园聊天', sub: '广场与同学私聊' },
  { to: '/shop', icon: 'gift', tone: 'tone-orange', label: '积分商城', sub: '积分兑换奖品' },
  { to: '/leaderboard', icon: 'trophy', tone: 'tone-blue', label: '排行榜', sub: '查看全校排名' }
]

function Home({ user, refreshUser }) {
  const { show } = useToast()
  const { currentSchool, schools } = useSchool()
  const [treasures, setTreasures] = useState([])
  const [activities, setActivities] = useState([])
  const [chapters, setChapters] = useState([])
  const [notices, setNotices] = useState([])
  const [ranking, setRanking] = useState([])
  const [shareOpen, setShareOpen] = useState(false)
  const [checkinBusy, setCheckinBusy] = useState('')
  const [loading, setLoading] = useState(true)
  const [guideTreasure, setGuideTreasure] = useState(null)
  const schoolKey = currentSchool ? currentSchool._id : ''

  useEffect(() => {
    loadTreasures()
    loadActivity()
    loadChapters()
    loadNotices()
    loadRanking()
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
      setActivities(Array.isArray(data) ? data : [])
    } catch (err) {
      setActivities([])
    }
  }

  const loadChapters = async () => {
    try {
      const data = await api.chapters.list()
      setChapters(Array.isArray(data) ? data : [])
    } catch (err) {
      setChapters([])
    }
  }

  // 校园公告：只取最近 3 条，失败时整块隐藏，不影响首页其他内容
  const loadNotices = async () => {
    try {
      const data = await api.notifications.list()
      const items = data && Array.isArray(data.items) ? data.items : []
      setNotices(items.slice(0, 3))
    } catch (err) {
      setNotices([])
    }
  }

  // 本周榜单：保留完整数组用于计算自己的排名
  const loadRanking = async () => {
    try {
      const data = await api.leaderboard.list()
      setRanking(Array.isArray(data) ? data : [])
    } catch (err) {
      setRanking([])
    }
  }

  const formatNoticeTime = (value) => {
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return ''
    const now = new Date()
    const hh = String(date.getHours()).padStart(2, '0')
    const mm = String(date.getMinutes()).padStart(2, '0')
    if (date.toDateString() === now.toDateString()) return `今天 ${hh}:${mm}`
    return `${date.getMonth() + 1}月${date.getDate()}日`
  }

  const handleCheckin = async (activity) => {
    setCheckinBusy(activity._id)
    try {
      const result = await api.activities.checkin(activity._id)
      show(`签到成功，积分 +${result.awardedPoints}`, 'success')
      await Promise.all([loadActivity(), refreshUser ? refreshUser() : null])
    } catch (err) {
      show(err.message || '签到失败', 'error')
    } finally {
      setCheckinBusy('')
    }
  }

  const isUnlocked = (id) =>
    user.unlockedTreasures?.some((tid) => tid === id || tid === String(id))

  const unlockedCount = treasures.filter((t) => isUnlocked(t._id)).length
  const supportsCamera =
    typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)
  const quickLinks = QUICK_LINKS.filter((item) => item.to !== '/ar' || supportsCamera)
  const progress = treasures.length > 0 ? (unlockedCount / treasures.length) * 100 : 0
  const currentChapter =
    chapters.find((chapter) => !chapter.progress?.completed) ||
    (chapters.length > 0 ? chapters[chapters.length - 1] : null)

  // 今日推荐：按日期轮换一处宝藏，保证每天不同
  const todayPick =
    treasures.length > 0 ? treasures[new Date().getDate() % treasures.length] : null
  const coverOf = (treasure) =>
    treasure.image ||
    `https://trae-api-cn.mchost.guru/api/ide/v1/text_to_image?prompt=${encodeURIComponent(
      treasure.name + ' campus landmark photo'
    )}&image_size=landscape_4_3`
  const myId = String(user._id || user.id || '')
  const myRankIndex = ranking.findIndex((row) => String(row._id) === myId)
  const myRank = myRankIndex >= 0 ? myRankIndex + 1 : 0
  const myPoints = user.points || 0

  return (
    <div className="page">
      <div className="home-greeting">
        <p className="home-hello">欢迎回来</p>
        <h1 className="home-name">你好，{user.nickname}</h1>
        <p className="home-hello">准备好开始今天的寻宝了吗？</p>
        {schools.length > 1 && currentSchool && (
          <span className="chip mt-8">
            <Icon name="location" size={13} /> {currentSchool.name}
            {user.schoolId && String(currentSchool._id) !== String(user.schoolId)
              ? ' · 访客模式'
              : ''}
          </span>
        )}
      </div>

      {activities.length > 0 && (
        <>
          <div className="row between home-section-head">
            <h3>校园活动</h3>
            <Link to="/activities" className="home-section-more">
              全部活动 <Icon name="chevron" size={12} />
            </Link>
          </div>
          <div className="home-activity-scroll">
            {activities.map((activity) => (
              <div
                key={activity._id}
                className="activity-banner"
                style={{ borderColor: activity.themeColor || undefined }}
              >
                <div
                  className="activity-badge"
                  style={{
                    background: activity.themeColor || undefined,
                    color: activity.themeColor ? '#1a1408' : undefined
                  }}
                >
                  {activity.type === 'team' ? '组队' : '活动'}
                </div>
                <div className="grow">
                  <div className="activity-title">{activity.name}</div>
                  <div className="activity-sub">
                    {activity.bannerText ||
                      activity.description ||
                      `积分 x${activity.rewardMultiplier}`}
                  </div>
                  <div className="activity-sub">
                    积分 x{activity.rewardMultiplier}
                    {activity.bonusPoints > 0 ? ` · 额外 +${activity.bonusPoints}` : ''}
                    {activity.scope === 'treasures' ? ' · 指定宝藏' : ''}
                    {activity.audience === 'new' ? ' · 仅新用户' : ''}
                    {' · 截止 '}
                    {new Date(activity.endAt).toLocaleString()}
                  </div>
                </div>
                {activity.checkinEnabled && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={activity.checkedInToday || checkinBusy === activity._id}
                    onClick={() => handleCheckin(activity)}
                  >
                    {activity.checkedInToday
                      ? '已签到'
                      : checkinBusy === activity._id
                        ? '签到中…'
                        : `签到 +${activity.checkinPoints}`}
                  </button>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      {notices.length > 0 && (
        <>
          <div className="row between home-section-head">
            <h3>校园公告</h3>
            <Link to="/notifications" className="home-section-more">
              全部 <Icon name="chevron" size={12} />
            </Link>
          </div>
          <div className="home-notice-list">
            {notices.map((notice) => (
              <Link key={notice._id} to="/notifications" className="home-notice-item">
                <span
                  className={`home-notice-tag ${notice.type === 'activity' ? 'activity' : ''}`}
                >
                  {notice.type === 'activity' ? '活动' : '公告'}
                </span>
                <div className="grow">
                  <div className="home-notice-title">{notice.title}</div>
                  {notice.content && <div className="home-notice-content">{notice.content}</div>}
                </div>
                <span className="home-notice-time">{formatNoticeTime(notice.createdAt)}</span>
              </Link>
            ))}
          </div>
        </>
      )}

      {todayPick && (
        <>
          <div className="row between home-section-head">
            <h3>今日推荐</h3>
            <span className="muted" style={{ fontSize: '12px' }}>
              每天一处新地标
            </span>
          </div>
          <div className="card home-pick">
            <div className="home-pick-cover">
              <img
                src={coverOf(todayPick)}
                alt={todayPick.name}
                loading="lazy"
                onError={(e) => {
                  e.currentTarget.style.display = 'none'
                }}
              />
            </div>
            <div className="grow">
              <div className="home-pick-name">{todayPick.name}</div>
              <p className="home-pick-desc">
                {todayPick.description || '靠近地标，用 AR 识别即可解锁这处宝藏。'}
              </p>
              <div className="home-pick-meta">
                <span className="badge badge-primary">+{todayPick.rewardPoints} 积分</span>
                <span className="muted" style={{ fontSize: '12px' }}>
                  {'★'.repeat(Math.max(1, Math.min(3, todayPick.difficulty || 1)))} 难度
                </span>
                {isUnlocked(todayPick._id) && <span className="badge badge-success">已解锁</span>}
              </div>
              <Link to="/map" className="btn btn-secondary btn-sm home-pick-btn">
                去寻宝 <Icon name="chevron" size={14} />
              </Link>
            </div>
          </div>
        </>
      )}

      {ranking.length > 0 && (
        <>
          <div className="row between home-section-head">
            <h3>本周榜单</h3>
            <Link to="/leaderboard" className="home-section-more">
              完整排行 <Icon name="chevron" size={12} />
            </Link>
          </div>
          <div className="card home-rank-card">
            {ranking.slice(0, 3).map((row, index) => (
              <div
                key={row._id}
                className={`home-rank-row ${String(row._id) === myId ? 'mine' : ''}`}
              >
                <span className={`home-rank-no rank-${index + 1}`}>{index + 1}</span>
                <span className="grow">{row.nickname}</span>
                <strong>{row.points || 0}</strong>
                <span className="home-rank-unit">积分</span>
              </div>
            ))}
            {myRank > 3 && (
              <div className="home-rank-row mine">
                <span className="home-rank-no">{myRank}</span>
                <span className="grow">我</span>
                <strong>{myPoints}</strong>
                <span className="home-rank-unit">积分</span>
              </div>
            )}
          </div>
        </>
      )}

      {currentChapter && (
        <Link to="/chapters" className="card chapter-home-card">
          <div className="grow">
            <div className="muted" style={{ fontSize: '12px' }}>
              主线剧情
            </div>
            <div className="chapter-home-title">
              {currentChapter.progress?.completed ? '全部章节已完成' : currentChapter.title}
            </div>
            <div className="muted" style={{ fontSize: '12px', marginTop: '4px' }}>
              {currentChapter.progress?.completed
                ? '恭喜通关，可回顾剧情结尾'
                : `本章进度 ${currentChapter.progress?.unlocked || 0}/${currentChapter.progress?.total || 0}`}
            </div>
            <div className="progress" style={{ height: '6px', marginTop: '10px' }}>
              <div
                className="progress-bar"
                style={{ width: `${currentChapter.progress?.percent || 0}%` }}
              />
            </div>
          </div>
          <span className="btn btn-secondary btn-sm">
            进入主线 <Icon name="chevron" size={14} />
          </span>
        </Link>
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
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ marginTop: '10px' }}
            onClick={() => setShareOpen(true)}
          >
            <Icon name="download" size={15} /> 分享海报
          </button>
        </div>
      </div>

      <h3 style={{ marginBottom: '12px' }}>快速入口</h3>
      <div className="quick-grid mb-16">
        {quickLinks.map((item) => (
          <Link key={item.to} to={item.to} className="quick-tile">
            <div className={`quick-icon ${item.tone}`}>
              <Icon name={item.icon} size={21} />
            </div>
            <div className="quick-label">{item.label}</div>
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

      <SharePoster
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        data={{
          schoolName: currentSchool ? currentSchool.name : '',
          nickname: user.nickname,
          points: user.points,
          unlockedCount,
          totalCount: treasures.length,
          achievement: user.achievements?.[0]?.name || ''
        }}
      />
    </div>
  )
}

export default Home
