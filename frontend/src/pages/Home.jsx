import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../services/api'
import { useSchool } from '../context/SchoolContext'
import { useToast } from '../components/Toast'
import AIGuide from '../components/AIGuide'
import Icon from '../components/Icon'
import ProgressRing from '../components/ProgressRing'
import Skeleton from '../components/Skeleton'
import EmptyState from '../components/EmptyState'
import SharePoster from '../components/SharePoster'
import OnboardingGuide from '../components/OnboardingGuide'
import { isDemoUser } from '../services/roles'
import { applyImageFallback, landmarkFallback } from '../utils/image'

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
  const navigate = useNavigate()
  const { currentSchool, schools, setSchool } = useSchool()
  const [treasures, setTreasures] = useState([])
  const [activities, setActivities] = useState([])
  const [chapters, setChapters] = useState([])
  const [notices, setNotices] = useState([])
  const [ranking, setRanking] = useState([])
  const [shareOpen, setShareOpen] = useState(false)
  const [schoolPickOpen, setSchoolPickOpen] = useState(false)
  const [checkinBusy, setCheckinBusy] = useState('')
  const [loading, setLoading] = useState(true)
  const [guestMoreOpen, setGuestMoreOpen] = useState(false)
  const [guideTreasure, setGuideTreasure] = useState(null)
  const [onboardingOpen, setOnboardingOpen] = useState(false)
  const [streakDays, setStreakDays] = useState(0)
  const [tasks, setTasks] = useState([])
  const schoolKey = currentSchool ? currentSchool._id : ''

  useEffect(() => {
    loadTreasures()
    loadActivity()
    loadChapters()
    loadNotices()
    loadRanking()
    loadTasks()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolKey, user])

  // 新手引导：仅首次访问弹出，完成或跳过后写入标记
  useEffect(() => {
    try {
      if (!localStorage.getItem('onboarding_done')) setOnboardingOpen(true)
    } catch (err) {
      // 隐私模式下 localStorage 不可用时静默跳过
    }
  }, [])

  const closeOnboarding = () => {
    setOnboardingOpen(false)
    try {
      localStorage.setItem('onboarding_done', '1')
    } catch (err) {
      // 写入失败不影响关闭
    }
  }

  // 连续寻宝天数：未登录或接口失败时整块不显示
  useEffect(() => {
    let active = true
    if (!user) {
      setStreakDays(0)
      return undefined
    }
    api.users
      .streak()
      .then((data) => {
        if (active) setStreakDays(Number(data && data.streakDays) || 0)
      })
      .catch(() => {
        if (active) setStreakDays(0)
      })
    return () => {
      active = false
    }
  }, [user])

  // 每日一题：任务列表只用于挑一道题，失败时隐藏卡片
  const loadTasks = async () => {
    try {
      const data = await api.tasks.list()
      setTasks(Array.isArray(data) ? data : [])
    } catch (err) {
      setTasks([])
    }
  }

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

  const goLogin = () =>
    navigate(`/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`)

  const handleCheckin = async (activity) => {
    if (!user) {
      goLogin()
      return
    }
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
    Boolean(user?.unlockedTreasures?.some((tid) => tid === id || tid === String(id)))

  // 访客模式：当前浏览校区不是账号归属校区，打卡只发徽章不加积分
  const isVisitor = Boolean(
    user?.schoolId && currentSchool && String(currentSchool._id) !== String(user.schoolId)
  )

  const handlePickSchool = (school) => {
    setSchool(school._id)
    setSchoolPickOpen(false)
    show(`已切换到${school.name}`, 'success')
  }

  // 把当前浏览校区设为账号归属校区，之后不再按访客处理
  const handleSetHomeSchool = async () => {
    if (!currentSchool) return
    try {
      await api.users.updateSchool(currentSchool._id)
      if (refreshUser) await refreshUser()
      setSchoolPickOpen(false)
      show('已设为我的校区', 'success')
    } catch (err) {
      show(err.message || '设置失败', 'error')
    }
  }

  const unlockedCount = treasures.filter((t) => isUnlocked(t._id)).length
  const supportsCamera =
    typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)
  const quickLinks = QUICK_LINKS.filter((item) => item.to !== '/ar' || supportsCamera)
  const progress = treasures.length > 0 ? (unlockedCount / treasures.length) * 100 : 0
  const currentChapter =
    chapters.find((chapter) => !chapter.progress?.completed) ||
    (chapters.length > 0 ? chapters[chapters.length - 1] : null)

  // 今日推荐：登录后优先推还没解锁的宝藏，全部解锁或未登录时按日期轮换
  const pendingPicks = user ? treasures.filter((treasure) => !isUnlocked(treasure._id)) : []
  const todayPick =
    pendingPicks.length > 0
      ? pendingPicks[0]
      : treasures.length > 0
        ? treasures[new Date().getDate() % treasures.length]
        : null
  const isPersonalizedPick = Boolean(todayPick && !isUnlocked(todayPick._id))

  // 每日一题：按北京时间自然日确定性挑一道题，纯前端不计分
  const dayIndex = Math.floor((Date.now() + 8 * 60 * 60 * 1000) / (24 * 60 * 60 * 1000))
  const dailyTask = tasks.length > 0 ? tasks[dayIndex % tasks.length] : null
  const coverOf = (treasure) => treasure.image || landmarkFallback(treasure.name)
  const myId = user ? String(user._id || user.id || '') : ''
  const myRankIndex = ranking.findIndex((row) => myId && String(row._id) === myId)
  const myRank = myRankIndex >= 0 ? myRankIndex + 1 : 0
  const myPoints = user?.points || 0

  const isGuest = !user
  const greetingBlock = (
      <div className="home-greeting">
        <p className="home-hello">{user ? '欢迎回来' : '欢迎来到'}</p>
        <h1 className="home-name">你好，{user ? user.nickname : '探险者'}</h1>
        <p className="home-hello">
          {user ? '准备好开始今天的寻宝了吗？' : '登录后可解锁宝藏、答题攒积分'}
        </p>
        {!user && (
          <div className="guest-actions" style={{ marginTop: '12px', maxWidth: '320px' }}>
            <Link className="btn btn-primary btn-sm" to="/login?redirect=%2F">
              登录
            </Link>
            <Link className="btn btn-secondary btn-sm" to="/register?redirect=%2F">
              注册
            </Link>
          </div>
        )}
        {schools.length > 1 && currentSchool && (
          <button
            type="button"
            className="chip chip-action mt-8"
            onClick={() => setSchoolPickOpen(true)}
            aria-label="切换浏览校区"
          >
            <Icon name="location" size={13} /> {currentSchool.name}
            {isVisitor ? ' · 访客模式' : ''}
            <Icon name="chevron" size={13} />
          </button>
        )}
      </div>
  )

  const tryBlock = !user && (
        <Link to="/try" className="home-journey-card">
          <div className="home-journey-main">
            <span className="home-journey-eyebrow">免登录试玩 · 无需相机 / 定位</span>
            <strong className="home-journey-title">30 秒体验一次寻宝</strong>
            <span className="home-journey-sub">选照片 → 地标识别 → 开宝箱 → 答题盖章</span>
          </div>
          <Icon name="chevron" size={16} />
        </Link>
  )

  const demoBlock = isDemoUser(user) && (
        <Link to="/journey" className="home-journey-card">
          <div className="home-journey-main">
            <span className="home-journey-eyebrow">新生路线 · 三站探索</span>
            <strong className="home-journey-title">江农第一站</strong>
            <span className="home-journey-sub">校史 · 借阅 · 找教室，集齐三枚印章</span>
          </div>
          <div className="home-journey-seals" aria-hidden="true">
            <span>史</span>
            <span>书</span>
            <span>知</span>
          </div>
          <Icon name="chevron" size={16} />
        </Link>
  )

  const activitiesBlock = activities.length > 0 && (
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
  )

  const noticesBlock = notices.length > 0 && (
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
  )

  const pickBlock = todayPick && (
        <>
          <div className="row between home-section-head">
            <h3>今日推荐</h3>
            <span className="muted" style={{ fontSize: '12px' }}>
              {isPersonalizedPick ? '推荐你下一个去解锁' : '每天一处新地标'}
            </span>
          </div>
          <div className="card home-pick">
            <div className="home-pick-cover">
              <img
                src={coverOf(todayPick)}
                alt={todayPick.name}
                loading="lazy"
                onError={(e) => applyImageFallback(e, todayPick.name)}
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
  )

  const dailyQuestionBlock = dailyTask && (
        <>
          <div className="row between home-section-head">
            <h3>今日一题</h3>
            <Link to="/tasks" className="home-section-more">
              全部任务 <Icon name="chevron" size={12} />
            </Link>
          </div>
          <button
            type="button"
            className="card"
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              textAlign: 'left',
              marginBottom: '16px'
            }}
            onClick={() => navigate('/tasks', { state: { taskId: dailyTask._id } })}
          >
            <span className="quick-icon tone-orange" style={{ flex: 'none' }}>
              <Icon name="target" size={20} />
            </span>
            <span className="grow">
              <span style={{ display: 'block', fontSize: '14px', fontWeight: 700, lineHeight: 1.5 }}>
                {dailyTask.question}
              </span>
              <span className="muted" style={{ fontSize: '12px' }}>
                每日一题 · 答对 +{dailyTask.rewardPoints || 0} 积分
              </span>
            </span>
            <Icon name="chevron" size={14} />
          </button>
        </>
  )

  const rankingBlock = ranking.length > 0 && (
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
  )

  const chapterBlock = currentChapter && (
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
  )

  const statsBlock = (
      <div className="home-stat-card">
        <div className="home-stat-ring">
          <ProgressRing value={progress} size={108} label="寻宝进度" />
        </div>
        <div className="home-stat-info">
          <div className="home-stat-row">
            <span className="muted">当前积分</span>
            <strong style={{ color: 'var(--warning)' }}>{user ? user.points || 0 : 0}</strong>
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
              {user?.completedTasks?.length || 0}
            </strong>
          </div>
          {user && streakDays > 0 && (
            <div style={{ marginTop: '6px' }}>
              <span className="badge badge-primary">连续寻宝 {streakDays} 天</span>
            </div>
          )}
          {user ? (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ marginTop: '10px' }}
              onClick={() => setShareOpen(true)}
            >
              <Icon name="download" size={15} /> 分享海报
            </button>
          ) : (
            <p className="muted" style={{ marginTop: '10px', fontSize: '12px' }}>
              登录后记录你的寻宝进度
            </p>
          )}
        </div>
      </div>
  )

  const quickBlock = (
    <>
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
    </>
  )

  const treasuresBlock = (
    <>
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
            const cover = coverOf(treasure)
            return (
              <div
                key={treasure._id}
                className="treasure-card"
                role="button"
                tabIndex={0}
                style={{ cursor: 'pointer' }}
                onClick={() => (user ? setGuideTreasure(treasure) : goLogin())}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    if (user) setGuideTreasure(treasure)
                    else goLogin()
                  }
                }}
              >
                <div className="treasure-cover">
                  <img
                    src={cover}
                    alt={treasure.name}
                    loading="lazy"
                    onError={(e) => applyImageFallback(e, treasure.name)}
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
    </>
  )

  // 游客首屏先「玩」：试玩 → 今日推荐 → 本周榜单；活动与公告折叠进「更多」，功能不删
  const hasMoreDynamic = Boolean(activitiesBlock || noticesBlock)
  const moreBlock = isGuest && hasMoreDynamic && (
    <>
      <div className="row between home-section-head">
        <h3>更多校园动态</h3>
        <button
          type="button"
          className="chip chip-action"
          onClick={() => setGuestMoreOpen((open) => !open)}
          aria-expanded={guestMoreOpen}
        >
          {guestMoreOpen ? '收起' : '展开活动 / 公告'} <Icon name="chevron" size={12} />
        </button>
      </div>
      {guestMoreOpen && (
        <>
          {activitiesBlock}
          {noticesBlock}
        </>
      )}
    </>
  )

  return (
    <div className="page">
      {isGuest ? (
        <>
          {greetingBlock}
          {tryBlock}
          {pickBlock}
          {dailyQuestionBlock}
          {rankingBlock}
          {moreBlock}
          {chapterBlock}
          {statsBlock}
          {quickBlock}
          {treasuresBlock}
        </>
      ) : (
        <>
          {greetingBlock}
          {demoBlock}
          {activitiesBlock}
          {noticesBlock}
          {pickBlock}
          {dailyQuestionBlock}
          {rankingBlock}
          {chapterBlock}
          {statsBlock}
          {quickBlock}
          {treasuresBlock}
        </>
      )}

      <OnboardingGuide open={onboardingOpen} onClose={closeOnboarding} />

      <AIGuide
        open={Boolean(guideTreasure)}
        treasure={guideTreasure}
        onNavigate={(target) => {
          setGuideTreasure(null)
          // 跳到地图页并在那边自动规划步行路线
          navigate('/map', { state: { routeTreasureId: target._id } })
        }}
        onClose={() => setGuideTreasure(null)}
      />

      {schoolPickOpen && (
        <div className="modal-backdrop" onClick={() => setSchoolPickOpen(false)}>
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <div className="modal-head">
              <h3 style={{ fontSize: '17px' }}>切换浏览校区</h3>
              <button
                className="modal-close"
                onClick={() => setSchoolPickOpen(false)}
                aria-label="关闭"
              >
                <Icon name="close" size={18} />
              </button>
            </div>
            <div className="school-pick-list">
              {schools.map((school) => {
                const active = currentSchool && String(school._id) === String(currentSchool._id)
                const isHomeSchool = user?.schoolId && String(school._id) === String(user.schoolId)
                return (
                  <button
                    key={school._id}
                    type="button"
                    className={`school-pick${active ? ' active' : ''}`}
                    onClick={() => handlePickSchool(school)}
                  >
                    <span className="grow">
                      {school.name}
                      {isHomeSchool ? '（本校）' : ''}
                    </span>
                    {active && <Icon name="check" size={16} />}
                  </button>
                )
              })}
            </div>
            <p className="muted" style={{ fontSize: '12px', lineHeight: 1.6, marginTop: '12px' }}>
              访客模式可以浏览其他校区的宝藏、活动与排行榜；非本校打卡只发徽章、不加积分，商城兑换需回到本校。
            </p>
            {isVisitor && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ marginTop: '12px', width: '100%' }}
                onClick={handleSetHomeSchool}
              >
                将当前校区设为我的校区
              </button>
            )}
          </div>
        </div>
      )}

      {user && (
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
      )}
    </div>
  )
}

export default Home
