import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../services/api'
import { useSchool } from '../context/SchoolContext'
import { useToast } from '../components/Toast'
import AIGuide from '../components/AIGuide'
import BrandMark from '../components/BrandMark'
import Icon from '../components/Icon'
import ProgressRing from '../components/ProgressRing'
import Skeleton from '../components/Skeleton'
import EmptyState from '../components/EmptyState'
import SharePoster from '../components/SharePoster'
import OnboardingGuide from '../components/OnboardingGuide'
import ActivityPopup from '../components/ActivityPopup'
import { isDemoUser } from '../services/roles'
import { ROUTE_STATIONS } from '../services/journeyTrial'
import { buildTrialRoute, isJxauSchool } from '../services/trialRoute'
import { createTrialStore, emptyTrialProgress } from '../services/trialStore'
import { applyImageFallback, landmarkFallback } from '../utils/image'
import '../styles/exploration.css'

const QUICK_LINKS = [
  { to: '/map', icon: 'map', label: '校园地图', sub: '查看宝藏位置' },
  { to: '/ar', icon: 'scan', label: 'AR 寻宝', sub: '识别地标解锁' },
  { to: '/tasks', icon: 'target', label: '任务中心', sub: '答题解谜挑战' },
  { to: '/chapters', icon: 'list', label: '主线剧情', sub: '按章节探索校园' },
  { to: '/activities', icon: 'zap', label: '校园活动', sub: '组队与定向赛' },
  { to: '/chat', icon: 'chat', label: '校园聊天', sub: '广场与同学私聊' },
  { to: '/shop', icon: 'gift', label: '积分商城', sub: '积分兑换奖品' },
  { to: '/leaderboard', icon: 'trophy', label: '排行榜', sub: '查看全校排名' }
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
  const [appendixOpen, setAppendixOpen] = useState(false)
  const [guideTreasure, setGuideTreasure] = useState(null)
  const [onboardingOpen, setOnboardingOpen] = useState(false)
  const [streakDays, setStreakDays] = useState(0)
  const [tasks, setTasks] = useState([])
  const [trialRoute, setTrialRoute] = useState(null)
  const [trialProgress, setTrialProgress] = useState(() => emptyTrialProgress())
  const [journeyState, setJourneyState] = useState(null)
  const schoolKey = currentSchool ? currentSchool._id : ''
  // 江农第一站只属于江农校区：当前浏览校区不是江农时不展示、也不请求正式路线
  const isJxauView = Boolean(currentSchool) && isJxauSchool(currentSchool)

  useEffect(() => {
    // 切换校区时先清空上一个校区的旧数据，避免串台
    setTreasures([])
    setActivities([])
    setChapters([])
    setNotices([])
    setRanking([])
    setTasks([])
    setLoading(true)
    loadTreasures()
    loadActivity()
    loadChapters()
    loadNotices()
    loadRanking()
    loadTasks()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolKey, user])

  // 正式路线进度：仅 demo 账号且当前浏览校区为江农时才请求，切到别的学校时清空
  useEffect(() => {
    let active = true
    if (!isDemoUser(user) || !isJxauView) {
      setJourneyState(null)
      return undefined
    }
    api.journey
      .get()
      .then((data) => {
        if (active) setJourneyState(data)
      })
      .catch(() => {
        if (active) setJourneyState(null)
      })
    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, isJxauView])

  // 本机试玩存档：按当前校区的试玩路线读取，切换校区后进度不会串台
  useEffect(() => {
    if (user && !isDemoUser(user)) return undefined
    if (!currentSchool) {
      setTrialRoute(null)
      setTrialProgress(emptyTrialProgress())
      return undefined
    }
    let active = true
    const load = async () => {
      let landmarks = []
      if (!isJxauSchool(currentSchool)) {
        try {
          const list = await api.treasures.landmarks()
          landmarks = Array.isArray(list) ? list : []
        } catch (err) {
          landmarks = []
        }
      }
      if (!active) return
      const built = buildTrialRoute({ school: currentSchool, landmarks })
      setTrialRoute(built)
      if (!built || built.kind === 'insufficient') {
        setTrialProgress(emptyTrialProgress())
        return
      }
      setTrialProgress(
        createTrialStore({
          storageKey: built.storageKey,
          stationIds: built.stations.map((station) => station.id)
        }).read()
      )
    }
    load()
    return () => {
      active = false
    }
  }, [currentSchool, user])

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

  // 访客模式：当前浏览校区不是账号归属校区，访客只有实地解锁宝藏可得分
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

  // 首屏策展：驿站 / 食堂 / 快递点这类生活设施不是「校园地标」，
  // 出现在封面与今日推荐会拉低整体质感，因此只参与首屏筛选，
  // 不影响「地标图鉴」的完整展示、总数与进度统计。
  const NON_LANDMARK_WORDS = [
    '驿站',
    '食堂',
    '超市',
    '快递',
    '便利店',
    '打印',
    '小卖部',
    '商店',
    '餐厅',
    '宿舍'
  ]
  const isLandmarkLike = (treasure) =>
    !NON_LANDMARK_WORDS.some((word) => String((treasure && treasure.name) || '').includes(word))
  const stageTreasures = (() => {
    const curated = treasures.filter(isLandmarkLike)
    return curated.length > 0 ? curated : treasures
  })()

  // 今日推荐：登录后优先推还没解锁的宝藏，全部解锁或未登录时按日期轮换
  const pendingPicks = user ? stageTreasures.filter((treasure) => !isUnlocked(treasure._id)) : []
  const todayPick =
    pendingPicks.length > 0
      ? pendingPicks[0]
      : stageTreasures.length > 0
        ? stageTreasures[new Date().getDate() % stageTreasures.length]
        : null

  // 每日一题：按北京时间自然日确定性挑一道题，纯前端不计分
  const dayIndex = Math.floor((Date.now() + 8 * 60 * 60 * 1000) / (24 * 60 * 60 * 1000))
  const dailyTask = tasks.length > 0 ? tasks[dayIndex % tasks.length] : null
  const coverOf = (treasure) => treasure.image || landmarkFallback(treasure.name)
  const myId = user ? String(user._id || user.id || '') : ''
  const myRankIndex = ranking.findIndex((row) => myId && String(row._id) === myId)
  const myRank = myRankIndex >= 0 ? myRankIndex + 1 : 0
  const myPoints = user?.points || 0

  const isGuest = !user
  const isDemo = isDemoUser(user)

  // 完成度信号：页脚展示真实的接入规模与数据更新时间，让界面看起来是在运营而不是刚做完
  const lastUpdated = (() => {
    const times = [...treasures, ...activities, ...notices]
      .map((item) => new Date(item.updatedAt || item.createdAt || 0).getTime())
      .filter((value) => Number.isFinite(value) && value > 0)
    if (times.length === 0) return ''
    const date = new Date(Math.max(...times))
    return `${date.getMonth() + 1} 月 ${date.getDate()} 日`
  })()

  // 校区展示名：去掉「(前湖校区)」这类括号后缀，用于品牌名与访客文案，保证切换校区后标题跟随
  const schoolLabel = (currentSchool?.name || '').replace(/[（(][^）)]*[）)]/g, '').trim() || '校园'

  // 江农第一站是江农校区的官方示例内容：只有 demo 账号且当前浏览校区为江农时才出现，
  // 普通注册账号或切换到其他校区时一律展示当前校区自己的内容，避免「换了学校还是江农第一站」。
  const isDemoRoute = isDemo && isJxauView

  // 本机试玩存档：仅在确实有进度时展示继续入口，不展示虚假进度
  const trialUnavailable = Boolean(trialRoute && trialRoute.kind === 'insufficient')
  const trialStations =
    trialRoute && Array.isArray(trialRoute.stations) && trialRoute.stations.length > 0
      ? trialRoute.stations
      : isDemoRoute
        ? ROUTE_STATIONS
        : []
  const trialStampCount = Object.keys(trialProgress.stamps || {}).length
  const trialFinished =
    trialStampCount >= trialStations.length && Boolean(trialProgress.completedAt)
  const trialCurrent = trialStations[trialProgress.current] || null

  const demoJourney = journeyState && journeyState.journey ? journeyState : null
  const demoProgress = demoJourney ? demoJourney.progress : null
  const demoNext = demoJourney
    ? demoJourney.stations.find((station) => station.id === demoProgress.nextStationId)
    : null

  // 手册封面：demo 账号用江农三站实景照片；访客与登录用户用当前校区宝藏照片
  const schoolPhotos = stageTreasures
    .slice(0, 3)
    .map((treasure) => ({ src: coverOf(treasure), alt: treasure.name }))
  const heroPhotoList = isDemoRoute
    ? ROUTE_STATIONS.map((station) => ({ src: station.image, alt: station.name }))
    : isGuest
      ? schoolPhotos
      : todayPick
        ? [{ src: coverOf(todayPick), alt: todayPick.name }]
        : schoolPhotos
  const heroPhotos =
    heroPhotoList.length > 0
      ? heroPhotoList
      : [{ src: landmarkFallback(currentSchool?.name || '校园'), alt: currentSchool?.name || '校园' }]

  const demoDone = demoProgress ? demoProgress.completedStations : 0
  const demoTotal = demoProgress ? demoProgress.totalStations : ROUTE_STATIONS.length
  const heroDone = isDemoRoute ? demoDone : isGuest ? trialStampCount : unlockedCount
  const heroTotal = isDemoRoute ? demoTotal : isGuest ? trialStations.length : treasures.length
  const heroPercent = heroTotal > 0 ? Math.min(100, (heroDone / heroTotal) * 100) : 0

  const heroKicker = isDemoRoute
    ? '正式路线 · 江农第一站'
    : isGuest
      ? `${schoolLabel} · 免登录体验`
      : `${currentSchool?.name || '我的校园'} · 实景寻宝`

  const heroTitle = isDemoRoute
    ? '江农第一站'
    : isGuest
      ? '三站试玩路线'
      : unlockedCount > 0
        ? '继续你的校园寻宝'
        : '从校园地标开始寻宝'

  const heroSub = isDemoRoute
    ? demoProgress
      ? demoProgress.completed
        ? '三站已完成，可保存探索纪念卡'
        : demoNext
          ? `下一站：${demoNext.landmarkName} · ${demoNext.taskSummary}`
          : '继续完成剩余站点'
      : '校史 · 借阅 · 找教室，集齐三枚印章'
    : isGuest
      ? trialUnavailable
        ? `${schoolLabel}暂未开放三站试玩，可先看看校园地图`
        : trialFinished
          ? '三枚印章已集齐，可保存校园探索纪念卡'
          : trialStampCount > 0
            ? `已完成 ${trialStampCount} / ${trialStations.length} 站 · 下一站${trialCurrent ? ` ${trialCurrent.shortName}` : ''}`
            : trialRoute && trialRoute.kind === 'school'
              ? `三站试玩 · 按${schoolLabel}的宝藏点生成，每站一枚印章`
              : `三站试玩 · 按${schoolLabel}的地标生成，每站一枚印章`
      : treasures.length > 0
        ? `已解锁 ${unlockedCount} / ${treasures.length} 处校园宝藏`
        : '管理员发布宝藏后即可开始'

  const heroNote = isDemoRoute
    ? '正式路线进度保存在账号内'
    : isGuest
      ? '免登录 · 无需相机和定位 · 进度只保存在当前浏览器'
      : `${myPoints} 积分${streakDays > 0 ? ` · 连续寻宝 ${streakDays} 天` : ''}`

  const heroCta = isDemoRoute
    ? demoProgress?.completed
      ? '查看探索纪念卡'
      : demoDone > 0
        ? `继续第 ${Math.min(demoDone + 1, demoTotal)} 站`
        : '开始路线'
    : isGuest
      ? trialFinished
        ? '查看通关纪念卡'
        : trialStampCount > 0
          ? `继续探索 · 第 ${Math.min(trialProgress.current + 1, trialStations.length)} 站`
          : trialUnavailable
            ? '看看校园地图'
            : '开始探索'
      : unlockedCount > 0
        ? '继续探索'
        : '开始探索'

  const heroTo = isDemoRoute ? '/journey' : isGuest ? (trialUnavailable ? '/map' : '/try') : '/map'

  // 三站印章：访客读本机试玩存档，demo 账号读正式路线进度
  const stampEarned = (station) =>
    isDemoRoute
      ? Boolean(
          demoJourney &&
            demoJourney.stations.some((item) => item.id === station.id && item.completed)
        )
      : Boolean(trialProgress.stamps && trialProgress.stamps[station.id])

  const pickBlock = todayPick && (
    <section className="ex-pick" aria-label="今日推荐">
      <div className="ex-pick-media">
        <img
          src={coverOf(todayPick)}
          alt={todayPick.name}
          loading="lazy"
          onError={(e) => applyImageFallback(e, todayPick.name)}
        />
        <span className="ex-pick-badge">今日推荐</span>
      </div>
      <div className="ex-pick-body">
        <h3 className="ex-pick-name">{todayPick.name}</h3>
        <p className="ex-pick-desc">
          {todayPick.description || '靠近地标，用 AR 识别即可解锁这处宝藏。'}
        </p>
        <div className="ex-pick-meta">
          <span className="ex-gold">+{todayPick.rewardPoints} 积分</span>
          <span>{'★'.repeat(Math.max(1, Math.min(3, todayPick.difficulty || 1)))} 难度</span>
          {isUnlocked(todayPick._id) && <span className="ex-badge-ok">已解锁</span>}
        </div>
        <Link to="/map" className="ex-pick-btn">
          去寻宝 <Icon name="chevron" size={13} />
        </Link>
      </div>
    </section>
  )

  const dailyQuestionBlock = dailyTask && (
    <button
      type="button"
      className="ex-q"
      onClick={() => navigate('/tasks', { state: { taskId: dailyTask._id } })}
    >
      <span className="ex-q-head">
        <span className="ex-q-tag">今日一题</span>
        <span className="ex-q-meta">答对 +{dailyTask.rewardPoints || 0} 积分</span>
      </span>
      <span className="ex-q-text">{dailyTask.question}</span>
    </button>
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
              {activity.type === 'team'
                ? '组队'
                : activity.type === 'race'
                  ? '竞赛'
                  : '限时积分'}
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
            <span className={`home-notice-tag ${notice.type === 'activity' ? 'activity' : ''}`}>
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
          <div key={row._id} className={`home-rank-row ${String(row._id) === myId ? 'mine' : ''}`}>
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
        <ProgressRing value={progress} size={96} label="寻宝进度" />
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
          <strong style={{ color: 'var(--primary)' }}>{user?.completedTasks?.length || 0}</strong>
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

  const treasuresBlock = (
    <>
      <div className="ex-vault-head">
        <h3>地标图鉴</h3>
        <span>共 {treasures.length} 处</span>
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

  // 榜单、公告、活动、剧情、统计属于次要内容，统一收进可展开的「手册附页」，入口不删
  const appendixItems = [activitiesBlock, noticesBlock, rankingBlock, chapterBlock, statsBlock].filter(
    Boolean
  )

  return (
    <div className="page exploration exploration-home">
      <header className="ex-top">
        <div className="ex-brand">
          <span className="ex-brand-mark" aria-hidden="true">
            <BrandMark size={30} />
          </span>
          <div className="ex-brand-text">
            <p className="ex-brand-name">{schoolLabel}寻宝手册</p>
            {schools.length > 1 && currentSchool ? (
              <button
                type="button"
                className="ex-school"
                onClick={() => setSchoolPickOpen(true)}
                aria-label="切换浏览校区"
              >
                <Icon name="location" size={12} />
                <span>
                  {currentSchool.name}
                  {isVisitor ? ' · 访客' : ''}
                </span>
                <Icon name="chevron" size={11} />
              </button>
            ) : (
              <p className="ex-school-static">
                {currentSchool ? currentSchool.name : '校园实景寻宝'}
              </p>
            )}
          </div>
        </div>
        {user ? (
          <Link to="/profile" className="ex-me" aria-label="进入个人中心">
            <b>{user.nickname}</b>
            <span>{myPoints} 积分</span>
          </Link>
        ) : (
          <div className="ex-auth">
            <Link className="ex-auth-login" to="/login?redirect=%2F">
              登录
            </Link>
            <Link className="ex-auth-register" to="/register?redirect=%2F">
              注册
            </Link>
          </div>
        )}
      </header>

      <section className="ex-hero" aria-labelledby="ex-hero-title">
        {/* 封面只保留一张主视觉：多图并排会互相削弱，第一眼看到的应该是一个清晰的画面 */}
        <div className="ex-hero-media">
          <img
            src={heroPhotos[0].src}
            alt=""
            aria-hidden="true"
            width="800"
            height="416"
            loading="eager"
            fetchPriority="high"
            onError={(event) => applyImageFallback(event, heroPhotos[0].alt)}
          />
        </div>
        <div className="ex-hero-sheet">
          <span className="ex-kicker">{heroKicker}</span>
          <h1 className="ex-hero-title" id="ex-hero-title">
            {heroTitle}
          </h1>
          <p className="ex-hero-sub">{heroSub}</p>

          {/* 其余地标照片降级为小方图，信息不丢但不再与主视觉争抢注意力 */}
          {heroPhotos.length > 1 && (
            <div className="ex-hero-thumbs">
              <span className="ex-hero-thumbs-label">更多地标</span>
              {heroPhotos.slice(1, 3).map((photo, index) => (
                <span className="ex-hero-thumb" key={`${photo.src}-${index}`}>
                  <img
                    src={photo.src}
                    alt={photo.alt}
                    loading="lazy"
                    onError={(event) => applyImageFallback(event, photo.alt)}
                  />
                </span>
              ))}
            </div>
          )}

          {(isDemoRoute || (isGuest && !trialUnavailable)) && (
            <div
              className="ex-stamps"
              aria-label={isDemoRoute ? '三站印章' : `三站印章（${schoolLabel}试玩路线）`}
            >
              {(isDemoRoute ? ROUTE_STATIONS : trialStations).map((station) => (
                <span
                  key={station.id}
                  className={`ex-stamp${stampEarned(station) ? ' earned' : ''}`}
                >
                  <b aria-hidden="true">{station.stamp.glyph}</b>
                  <em>{station.stamp.label}</em>
                </span>
              ))}
            </div>
          )}

          <div className="ex-hero-meter" role="presentation">
            <span style={{ width: `${heroPercent}%` }} />
          </div>
          <p className="ex-hero-note">{heroNote}</p>

          <div className="ex-hero-actions">
            <Link to={heroTo} className="ex-cta">
              <span>{heroCta}</span>
              <Icon name="arrowRight" size={17} />
            </Link>
            {(isGuest || isDemoRoute) && (
              <Link to="/map" className="ex-cta-ghost">
                校园地图
              </Link>
            )}
          </div>
        </div>
      </section>

      <nav className="ex-index" aria-label="探索入口">
        {quickLinks.map((item, index) => (
          <Link key={item.to} to={item.to} className="ex-index-item" aria-label={item.sub}>
            <span className="ex-index-icon" aria-hidden="true">
              <Icon name={item.icon} size={17} />
            </span>
            <span className="ex-index-label">{item.label}</span>
            <span className="ex-index-no" aria-hidden="true">
              {String(index + 1).padStart(2, '0')}
            </span>
          </Link>
        ))}
      </nav>

      {pickBlock}
      {dailyQuestionBlock}

      {appendixItems.length > 0 && (
        <section className="ex-appendix">
          <button
            type="button"
            className="ex-appendix-toggle"
            onClick={() => setAppendixOpen((open) => !open)}
            aria-expanded={appendixOpen}
          >
            <span className="ex-appendix-title">手册附页</span>
            <span className="ex-appendix-sub">活动 · 公告 · 榜单 · 剧情</span>
            <Icon name="chevron" size={14} />
          </button>
          {appendixOpen && <div className="ex-appendix-body">{appendixItems}</div>}
        </section>
      )}

      {treasuresBlock}

      <footer className="ex-footline">
        <span>
          已接入 <b>{schools.length}</b> 所高校
        </span>
        <span className="ex-footline-dot" aria-hidden="true">
          ·
        </span>
        <span>
          <b>{treasures.length}</b> 处校园地标
        </span>
        {lastUpdated && (
          <>
            <span className="ex-footline-dot" aria-hidden="true">
              ·
            </span>
            <span>数据更新于 {lastUpdated}</span>
          </>
        )}
      </footer>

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
                const isHomeSchool =
                  user?.schoolId && String(school._id) === String(user.schoolId)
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
              访客模式可以浏览其他校区的宝藏、活动与排行榜；到点位实地解锁宝藏可获得积分，答题与签到不计分，商城兑换需定位在当前校区范围内。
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

      {/* 进行中的活动提醒：每个活动每天弹一次，新手引导未关闭时先不打扰 */}
      <ActivityPopup activities={activities} enabled={!onboardingOpen} />
    </div>
  )
}

export default Home
