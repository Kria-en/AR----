import { useState, useEffect, useRef } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api } from '../services/api'
import { clearAuth, saveUser } from '../services/authStorage'
import { applySkin, DEFAULT_SKIN } from '../services/skins'
import { compressImage } from '../utils/image'
import { normalizeEmail } from '../utils/email'
import { isAdminUser } from '../services/roles'
import { useSchool } from '../context/SchoolContext'
import Icon from '../components/Icon'
import EmptyState from '../components/EmptyState'
import SharePoster from '../components/SharePoster'
import { useToast } from '../components/Toast'
import '../styles/fieldbook.css'

const REDEMPTION_STATUS = { pending: '待发放', fulfilled: '已发放', rejected: '已驳回' }
const FONT_SCALE_KEY = 'a11y_fontscale'

function Profile({ user, setUser }) {
  const { show } = useToast()
  const { schools, currentSchool, setSchool } = useSchool()
  const [editing, setEditing] = useState(false)
  const [achievementList, setAchievementList] = useState([])
  const [redemptions, setRedemptions] = useState([])
  const [friends, setFriends] = useState([])
  const [friendRequests, setFriendRequests] = useState(0)
  const [totalTreasures, setTotalTreasures] = useState(0)
  const [shareOpen, setShareOpen] = useState(false)
  const [avatarBusy, setAvatarBusy] = useState(false)
  const [weekly, setWeekly] = useState(null)
  // 当前界面皮肤：用于「皮肤中心」入口的预览配色与名称
  const [activeSkin, setActiveSkin] = useState(null)
  // 积分明细：收入与支出逐条展示，接口失败时保持 null 显示加载态
  const [pointsLog, setPointsLog] = useState(null)
  const [pointsOpen, setPointsOpen] = useState(false)
  // 无障碍字号：1 为标准，1.1 为放大；读取失败按标准处理
  const [fontScale, setFontScale] = useState(() => {
    try {
      return Number(localStorage.getItem(FONT_SCALE_KEY)) === 1.1 ? 1.1 : 1
    } catch (err) {
      return 1
    }
  })
  const avatarRef = useRef(null)
  const [collapsedGroups, setCollapsedGroups] = useState({})
  const toggleGroup = (name) =>
    setCollapsedGroups((prev) => ({ ...prev, [name]: !prev[name] }))
  const [formData, setFormData] = useState({
    nickname: user.nickname,
    studentId: user.studentId || ''
  })
  // 邮箱绑定：改邮箱必须走「发验证码 → 校验」两步，避免绑定到别人的邮箱
  const [emailInput, setEmailInput] = useState(user.email || '')
  const [emailCode, setEmailCode] = useState('')
  const [emailCountdown, setEmailCountdown] = useState(0)
  const [emailBusy, setEmailBusy] = useState(false)
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()

  const isAdmin = isAdminUser(user)

  // 从商城「积分明细」跳转过来时自动打开明细弹窗，打开后清掉参数避免反复弹出
  useEffect(() => {
    if (searchParams.get('points') !== '1') return
    setPointsOpen(true)
    const next = new URLSearchParams(searchParams)
    next.delete('points')
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams])

  // 拉取全部成就及进度；接口异常时回退到已解锁成就
  useEffect(() => {
    let active = true
    api.users
      .achievements()
      .then((list) => {
        if (active) setAchievementList(list || [])
      })
      .catch(() => {})
    api.shop
      .myRedemptions()
      .then((list) => {
        if (active) setRedemptions(Array.isArray(list) ? list : [])
      })
      .catch(() => {})
    Promise.all([api.friends.list(), api.friends.requests()])
      .then(([list, requests]) => {
        if (!active) return
        setFriends(Array.isArray(list) ? list : [])
        setFriendRequests(requests && requests.count ? requests.count : 0)
      })
      .catch(() => {})
    api.treasures
      .list()
      .then((list) => {
        if (active) setTotalTreasures(Array.isArray(list) ? list.length : 0)
      })
      .catch(() => {})
    // 本周周报：接口失败时保持 null，整卡隐藏
    api.users
      .weekly()
      .then((data) => {
        if (active) setWeekly(data && typeof data === 'object' ? data : null)
      })
      .catch(() => {
        if (active) setWeekly(null)
      })
    api.users
      .pointsLog()
      .then((data) => {
        if (active) setPointsLog(data && Array.isArray(data.entries) ? data : null)
      })
      .catch(() => {
        // 失败时给出可重试的提示，避免一直停留在加载态
        if (active) {
          setPointsLog({ balance: user.points || 0, earned: 0, spent: 0, entries: [], failed: true })
        }
      })
    // 皮肤中心入口：接口失败时按默认皮肤展示，不影响其他内容
    api.skins
      .list()
      .then((data) => {
        if (!active) return
        const list = Array.isArray(data.skins) ? data.skins : []
        setActiveSkin(list.find((skin) => skin.id === (data.activeSkin || 'default')) || null)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [user])

  // 字号切换即时生效并持久化，刷新后由 App 启动时恢复
  useEffect(() => {
    document.documentElement.style.zoom = fontScale === 1 ? '' : String(fontScale)
    try {
      localStorage.setItem(FONT_SCALE_KEY, String(fontScale))
    } catch (err) {
      // 隐私模式下写入失败不影响本次生效
    }
  }, [fontScale])

  const achievements =
    achievementList.length > 0
      ? achievementList
      : (user.achievements || []).map((a) => ({ ...a, unlocked: true, percent: 100 }))
  const unlockedCount = achievements.filter((a) => a.unlocked).length

  // 打开编辑弹窗前同步最新资料
  const openEdit = () => {
    setFormData({ nickname: user.nickname, studentId: user.studentId || '' })
    setEmailInput(user.email || '')
    setEmailCode('')
    setEditing(true)
  }

  // 验证码重发倒计时
  useEffect(() => {
    if (emailCountdown <= 0) return undefined
    const timer = setTimeout(() => setEmailCountdown((value) => value - 1), 1000)
    return () => clearTimeout(timer)
  }, [emailCountdown])

  const pendingEmail = normalizeEmail(emailInput)
  // 留空表示不改动邮箱；填了且与当前不一致才需要验证码
  const emailChanged = Boolean(emailInput.trim()) && pendingEmail !== (user.email || '').toLowerCase()

  const sendEmailCode = async () => {
    if (!pendingEmail) {
      show('请填写正确的邮箱地址', 'error')
      return
    }
    setEmailBusy(true)
    try {
      await api.auth.sendEmailCode(pendingEmail)
      setEmailCountdown(60)
      show('验证码已发送，请查收邮箱', 'success')
    } catch (err) {
      show(err.message || '验证码发送失败', 'error')
    } finally {
      setEmailBusy(false)
    }
  }

  const handleSave = async () => {
    // 邮箱有变更时先完成验证码校验，再保存其他资料
    if (emailInput.trim() && !pendingEmail) {
      show('邮箱格式不正确，请检查后重试', 'error')
      return
    }
    if (emailChanged && emailCode.trim().length !== 6) {
      show('请输入邮箱收到的 6 位验证码', 'error')
      return
    }
    try {
      if (emailChanged) {
        await api.auth.bindEmail({ email: pendingEmail, code: emailCode.trim() })
      }
      await api.users.updateProfile(formData)
      const updatedUser = { ...user, ...formData, email: pendingEmail || user.email || '' }
      saveUser(updatedUser)
      setUser(updatedUser)
      setEditing(false)
      show(emailChanged ? '邮箱已绑定，可用于找回密码' : '个人信息更新成功', 'success')
    } catch (err) {
      show(err.message || '更新失败', 'error')
    }
  }

  const handleAvatar = async (event) => {
    const file = event.target.files && event.target.files[0]
    event.target.value = ''
    if (!file) return
    setAvatarBusy(true)
    try {
      const avatar = await compressImage(file, 512, 0.85)
      const updated = await api.users.updateProfile({
        nickname: formData.nickname || user.nickname,
        studentId: formData.studentId,
        avatar
      })
      const next = { ...user, ...updated }
      saveUser(next)
      setUser(next)
      show('头像已更新', 'success')
    } catch (err) {
      show(err.message || '头像上传失败', 'error')
    } finally {
      setAvatarBusy(false)
    }
  }

  // 访客模式：只切换当前浏览校区，不改变账号归属
  const isVisitor = Boolean(
    user && user.schoolId && currentSchool && String(currentSchool._id) !== String(user.schoolId)
  )

  const handleBrowseSchoolChange = (e) => {
    const id = e.target.value
    if (!id) return
    setSchool(id)
    show('已切换浏览校区', 'success')
  }

  const handleSetHomeSchool = async () => {
    if (!currentSchool) return
    try {
      const updated = await api.users.updateSchool(currentSchool._id)
      const next = { ...user, ...updated }
      saveUser(next)
      setUser(next)
      show('已设为我的校区', 'success')
    } catch (err) {
      show(err.message || '切换校区失败', 'error')
    }
  }

  const handleLogout = async () => {
    // 先通知服务端吊销 token，失败也继续清理本地状态
    try {
      await api.auth.logout()
    } catch (err) {
      // 令牌已失效或网络异常时忽略
    }
    clearAuth()
    // 退出后恢复默认皮肤，避免下一位访客看到上一位用户的装扮
    applySkin(DEFAULT_SKIN)
    // 同步清空全局登录态，路由会立即跳转到登录页
    setUser(null)
    navigate('/login', { replace: true })
  }

  return (
    <div className="page fb-page fb-profile">
      <div className="page-head row between" style={{ alignItems: 'flex-start' }}>
        <div>
          <div className="fb-eyebrow">探险者档案</div>
          <h1 className="page-title">我的</h1>
          <p className="page-sub">管理资料、好友与积分</p>
        </div>
        <div className="profile-head-actions">
          <button
            type="button"
            className="qq-icon-btn"
            onClick={() => setShareOpen(true)}
            aria-label="分享海报"
          >
            <Icon name="download" size={16} />
          </button>
        </div>
      </div>

      <div
        className="profile-hero-card"
        role="button"
        tabIndex={0}
        onClick={openEdit}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            openEdit()
          }
        }}
      >
        <div className="profile-hero-top">
          <div
            className="profile-avatar-wrap"
            role="button"
            tabIndex={0}
            title="点击更换头像"
            onClick={(event) => {
              event.stopPropagation()
              if (!avatarBusy) avatarRef.current && avatarRef.current.click()
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                event.stopPropagation()
                if (!avatarBusy) avatarRef.current && avatarRef.current.click()
              }
            }}
          >
            <div className="avatar avatar-lg">
              {user.avatar ? (
                <img src={user.avatar} alt={user.nickname} />
              ) : (
                user.nickname?.charAt(0).toUpperCase() || '?'
              )}
            </div>
            <button
              type="button"
              className="profile-avatar-cam"
              onClick={(event) => {
                event.stopPropagation()
                avatarRef.current && avatarRef.current.click()
              }}
              disabled={avatarBusy}
              aria-label="更换头像"
            >
              <Icon name="camera" size={13} />
            </button>
            <input
              ref={avatarRef}
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={handleAvatar}
            />
          </div>
          <div className="grow">
            <div className="profile-hero-name">{user.nickname}</div>
            <div className="profile-hero-id">ID：{user.username}</div>
            {user.studentId && <div className="profile-hero-id">学号：{user.studentId}</div>}
            {user.email && <div className="profile-hero-id">邮箱：{user.email}</div>}
          </div>
          <Icon name="chevron" size={18} className="profile-hero-arrow" />
        </div>
      </div>

      <div className="profile-stat-strip">
        <div className="profile-stat">
          <strong style={{ color: 'var(--warning)' }}>{user.points || 0}</strong>
          <span>积分</span>
        </div>
        <div className="profile-stat">
          <strong>{user.unlockedTreasures?.length || 0}</strong>
          <span>宝藏</span>
        </div>
        <div className="profile-stat">
          <strong>{user.completedTasks?.length || 0}</strong>
          <span>任务</span>
        </div>
        <div className="profile-stat">
          <strong>{friends.length}</strong>
          <span>好友</span>
        </div>
      </div>

      <div className="profile-identity">
        <span className="profile-identity-icon">
          <Icon name="shield" size={17} />
        </span>
        <div className="grow">
          <div className="profile-identity-title">校区身份</div>
          <div className="profile-identity-sub">
            {currentSchool?.name || '未绑定校区'}
            {user.studentId ? ` · 学号 ${user.studentId}` : ''}
          </div>
        </div>
        <span className="badge badge-success">已加入</span>
      </div>

      <Link to="/skins" className="profile-skin-entry">
        <span
          className="profile-skin-entry-preview"
          style={{
            background: activeSkin?.preview?.base || '#ece4d2',
            color: activeSkin?.preview?.primary || '#8f6a24'
          }}
        >
          <Icon name="sparkles" size={20} />
        </span>
        <div className="grow">
          <div className="profile-skin-entry-title">
            皮肤中心
            <span className="profile-skin-entry-new">圣诞上新</span>
          </div>
          <div className="profile-skin-entry-sub">
            当前皮肤：{activeSkin ? activeSkin.name : '探索手册'} · 用积分兑换节日界面
          </div>
        </div>
        <Icon name="chevron" size={18} />
      </Link>

      {weekly && (
        <div className="card">
          <h3 className="card-title">
            <Icon name="trophy" size={17} /> 本周寻宝周报
            <span className="muted" style={{ fontSize: '12px', marginLeft: 'auto' }}>
              近 7 天
            </span>
          </h3>
          {!weekly.unlocks && !weekly.answers && !weekly.checkins && !weekly.points ? (
            <EmptyState icon="trophy" title="本周还没开始寻宝" text="去地图找一处宝藏，开启本周记录" />
          ) : (
            <div className="profile-stat-strip" style={{ marginBottom: 0 }}>
              <div className="profile-stat">
                <strong>{weekly.unlocks || 0}</strong>
                <span>本周解锁</span>
              </div>
              <div className="profile-stat">
                <strong>
                  {weekly.correctAnswers || 0}/{weekly.answers || 0}
                </strong>
                <span>答对/答题</span>
              </div>
              <div className="profile-stat">
                <strong>{weekly.checkins || 0}</strong>
                <span>本周签到</span>
              </div>
              <div className="profile-stat">
                <strong style={{ color: 'var(--warning)' }}>+{weekly.points || 0}</strong>
                <span>本周积分</span>
              </div>
            </div>
          )}
          {weekly.rank > 0 && (
            <p className="muted" style={{ fontSize: '12.5px', marginTop: '10px' }}>
              当前本校排名第 {weekly.rank} 名
            </p>
          )}
        </div>
      )}

      {editing && (
        <div className="modal-backdrop" onClick={() => setEditing(false)}>
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <h3 className="card-title">
              <Icon name="edit" size={17} /> 编辑资料
            </h3>
            <div className="input-group">
              <label>昵称</label>
              <input
                type="text"
                value={formData.nickname}
                onChange={(e) => setFormData({ ...formData, nickname: e.target.value })}
              />
            </div>
            <div className="input-group">
              <label>学号</label>
              <input
                type="text"
                value={formData.studentId}
                onChange={(e) => setFormData({ ...formData, studentId: e.target.value })}
              />
            </div>
            <div className="input-group">
              <label>邮箱{user.email ? '（已绑定，可换绑）' : '（绑定后可找回密码）'}</label>
              <div className="row" style={{ gap: '8px' }}>
                <input
                  type="email"
                  className="grow"
                  value={emailInput}
                  onChange={(e) => {
                    setEmailInput(e.target.value)
                    setEmailCode('')
                  }}
                  placeholder="例如 stu001@example.com"
                  autoComplete="email"
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={sendEmailCode}
                  disabled={emailBusy || emailCountdown > 0 || !pendingEmail || !emailChanged}
                >
                  {emailCountdown > 0 ? `${emailCountdown} 秒后重发` : emailBusy ? '发送中…' : '发送验证码'}
                </button>
              </div>
              {emailChanged && (
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={emailCode}
                  onChange={(e) => setEmailCode(e.target.value)}
                  placeholder="请输入邮箱收到的 6 位验证码"
                  style={{ marginTop: '8px' }}
                />
              )}
              <span className="upload-hint">
                忘记密码时可凭此邮箱接收验证码重置密码；换绑需先验证新邮箱。
              </span>
            </div>
            <div className="grid-2">
              <button className="btn btn-secondary" onClick={() => setEditing(false)}>
                取消
              </button>
              <button className="btn btn-primary" onClick={handleSave}>
                保存
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="profile-quick-grid">
        <Link to="/chat" className="profile-quick">
          <span className="profile-quick-icon">
            <Icon name="chat" size={19} />
          </span>
          <span>我的消息</span>
        </Link>
        <Link to="/friends" className="profile-quick">
          <span className="profile-quick-icon">
            <Icon name="user" size={19} />
            {friendRequests > 0 && <span className="profile-quick-badge">{friendRequests}</span>}
          </span>
          <span>我的好友</span>
        </Link>
        <Link to="/shop" className="profile-quick">
          <span className="profile-quick-icon">
            <Icon name="gift" size={19} />
          </span>
          <span>积分商城</span>
        </Link>
        <button type="button" className="profile-quick" onClick={() => setShareOpen(true)}>
          <span className="profile-quick-icon">
            <Icon name="download" size={19} />
          </span>
          <span>分享海报</span>
        </button>
        {isAdmin && (
          <Link to="/verify" className="profile-quick">
            <span className="profile-quick-icon">
              <Icon name="scan" size={19} />
            </span>
            <span>核销台</span>
          </Link>
        )}
      </div>

      {!isAdmin && schools.length > 1 && (
        <div className="card">
          <div className="input-group" style={{ marginBottom: 0 }}>
            <label>浏览校区{isVisitor ? ' · 访客模式' : ''}</label>
            <select
              value={currentSchool ? currentSchool._id : ''}
              onChange={handleBrowseSchoolChange}
            >
              {schools.map((school) => (
                <option key={school._id} value={school._id}>
                  {school.name}
                  {user && String(school._id) === String(user.schoolId) ? '（本校）' : ''}
                </option>
              ))}
            </select>
            <div className="upload-hint" style={{ marginTop: '6px' }}>
              访客模式可以浏览其他校区的宝藏、活动与排行榜；到点位实地解锁宝藏可获得积分，答题与签到不计分，商城兑换需定位在当前校区范围内。
            </div>
            {isVisitor && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ marginTop: '10px' }}
                onClick={handleSetHomeSchool}
              >
                将当前校区设为我的校区
              </button>
            )}
          </div>
        </div>
      )}

      <div className="profile-wallet mb-16">
        <span>
          <span className="muted" style={{ fontSize: '12px' }}>
            我的积分
          </span>
          <strong className="profile-wallet-points">{user.points || 0}</strong>
        </span>
        <span className="row" style={{ gap: '8px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setPointsOpen(true)}
          >
            <Icon name="list" size={15} /> 积分明细
          </button>
          <Link to="/shop" className="btn btn-secondary btn-sm">
            <Icon name="gift" size={15} /> 积分商城 <Icon name="chevron" size={13} />
          </Link>
        </span>
      </div>

      <div className="card">
        <h3 className="card-title">
          <Icon name="award" size={17} /> 勋章收藏册
          {achievements.length > 0 && (
            <span className="muted" style={{ fontSize: '12px', marginLeft: 'auto' }}>
              {unlockedCount}/{achievements.length}
            </span>
          )}
        </h3>
        {achievements.length === 0 ? (
          <EmptyState icon="award" title="暂无成就" text="解锁宝藏和完成任务即可获得成就" />
        ) : (
          <div className="achievement-groups">
            {Object.entries(
              achievements.reduce((groups, item) => {
                const key = item.categoryName || '其他'
                if (!groups[key]) groups[key] = []
                groups[key].push(item)
                return groups
              }, {})
            ).map(([category, items]) => (
              <div key={category} className="achievement-group">
                <button
                  type="button"
                  className="achievement-group-title"
                  onClick={() => toggleGroup(category)}
                  aria-expanded={!collapsedGroups[category]}
                >
                  <span>
                    {collapsedGroups[category] ? '▸' : '▾'} {category}
                  </span>
                  <span className="muted">
                    {items.filter((item) => item.unlocked).length}/{items.length}
                  </span>
                </button>
                {!collapsedGroups[category] && (
                  <div className="achievement-grid">
                  {items.map((a) => {
                    const locked = !a.unlocked
                    const hidden = Boolean(a.hidden) && locked
                    return (
                      <div
                        key={a.id}
                        className={`fb-medal ${a.unlocked ? 'unlocked' : 'locked'} ${
                          hidden ? 'is-hidden' : ''
                        }`}
                      >
                        <div className="fb-medal-icon">
                          <Icon name={a.unlocked ? 'award' : 'lock'} size={20} />
                        </div>
                        <div className="fb-medal-body">
                          <div className="fb-medal-head">
                            <span className="fb-medal-name">{a.name}</span>
                            {a.unlocked ? (
                              <span className="fb-medal-tag got">已获得</span>
                            ) : hidden ? (
                              <span className="fb-medal-tag">隐藏</span>
                            ) : (
                              <span className="fb-medal-tag">未解锁</span>
                            )}
                          </div>
                          <div className="fb-medal-desc">{a.description}</div>
                          {locked && a.target > 0 && (
                            <div className="fb-medal-progress">
                              <span className="progress">
                                <span className="progress-bar" style={{ width: `${a.percent}%` }} />
                              </span>
                              <span className="fb-medal-count">
                                {a.current}/{a.target}
                              </span>
                            </div>
                          )}
                          {a.rewardPoints > 0 && (
                            <span className="fb-medal-reward">+{a.rewardPoints} 积分</span>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card">
        <h3 className="card-title">
          <Icon name="gift" size={17} /> 我的兑换
          <span className="muted" style={{ fontSize: '12px', marginLeft: 'auto' }}>
            {redemptions.length} 条
          </span>
        </h3>
        {redemptions.length === 0 ? (
          <EmptyState icon="gift" title="暂无兑换" text="去积分商城兑换校园奖品" />
        ) : (
          redemptions.slice(0, 5).map((row) => (
            <div key={row._id} className="list-row" style={{ padding: '8px 0' }}>
              <div className="grow">
                <div className="rank-name">{row.itemName || '已下架商品'}</div>
                <div className="rank-sub">
                  {row.cost} 积分 · {new Date(row.createdAt).toLocaleDateString()}
                </div>
              </div>
              <span
                className={`badge ${
                  row.status === 'fulfilled'
                    ? 'badge-success'
                    : row.status === 'rejected'
                      ? 'badge-danger'
                      : 'badge-warn'
                }`}
              >
                {REDEMPTION_STATUS[row.status] || row.status}
              </span>
            </div>
          ))
        )}
        <button className="btn btn-ghost btn-sm" onClick={() => navigate('/shop')}>
          前往积分商城 <Icon name="chevron" size={14} />
        </button>
      </div>

      <div className="card">
        <h3 className="card-title">
          <Icon name="list" size={17} /> 显示设置
        </h3>
        <div className="row between">
          <div className="grow">
            <div style={{ fontSize: '13.5px' }}>字号</div>
            <div className="muted" style={{ fontSize: '12px' }}>
              长辈或弱视用户可整体放大界面，设置会记住
            </div>
          </div>
          <div className="row" style={{ gap: '8px' }}>
            <button
              type="button"
              className={`btn btn-sm ${fontScale === 1 ? 'btn-primary' : 'btn-secondary'}`}
              aria-pressed={fontScale === 1}
              onClick={() => setFontScale(1)}
            >
              A
            </button>
            <button
              type="button"
              className={`btn btn-sm ${fontScale === 1.1 ? 'btn-primary' : 'btn-secondary'}`}
              aria-pressed={fontScale === 1.1}
              onClick={() => setFontScale(1.1)}
            >
              A+
            </button>
          </div>
        </div>
      </div>

      {isAdmin && (
        <button className="btn btn-primary mb-16" onClick={() => navigate('/admin')}>
          <Icon name="shield" size={18} /> 后台管理
        </button>
      )}

      <button className="btn btn-ghost" style={{ color: 'var(--danger)' }} onClick={handleLogout}>
        <Icon name="close" size={17} /> 退出登录
      </button>

      <SharePoster
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        data={{
          schoolName: currentSchool ? currentSchool.name : '',
          nickname: user.nickname,
          points: user.points,
          unlockedCount: user.unlockedTreasures?.length || 0,
          totalCount: totalTreasures,
          achievement: achievements.find((item) => item.unlocked)?.name || ''
        }}
      />

      {pointsOpen && (
        <div className="modal-backdrop" onClick={() => setPointsOpen(false)}>
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <div className="modal-head">
              <h3 style={{ fontSize: '17px' }}>积分明细</h3>
              <button
                className="modal-close"
                onClick={() => setPointsOpen(false)}
                aria-label="关闭"
              >
                <Icon name="close" size={18} />
              </button>
            </div>
            <div className="shop-stats" style={{ marginBottom: '12px' }}>
              <div className="shop-stat">
                <span>当前积分</span>
                <strong>{pointsLog ? pointsLog.balance : user.points || 0}</strong>
              </div>
              <div className="shop-stat">
                <span>累计获得</span>
                <strong>{pointsLog ? pointsLog.earned : 0}</strong>
              </div>
              <div className="shop-stat">
                <span>累计消耗</span>
                <strong>{pointsLog ? pointsLog.spent : 0}</strong>
              </div>
            </div>
            {!pointsLog ? (
              <p className="muted" style={{ fontSize: '13px' }}>
                正在加载积分明细…
              </p>
            ) : pointsLog.failed ? (
              <p className="muted" style={{ fontSize: '13px' }}>
                积分明细加载失败，请稍后重新打开个人中心。
              </p>
            ) : pointsLog.entries.length === 0 ? (
              <EmptyState
                icon="gift"
                title="暂无积分记录"
                text="解锁宝藏、完成任务、活动签到都会记录在这里"
              />
            ) : (
              <div className="points-log-list">
                {pointsLog.entries.map((entry) => (
                  <div key={entry.id} className="points-log-row">
                    <div className="grow">
                      <div className="rank-name">
                        {entry.detail ? `${entry.title} · ${entry.detail}` : entry.title}
                      </div>
                      <div className="rank-sub">
                        {new Date(entry.createdAt).toLocaleString('zh-CN', { hour12: false })}
                      </div>
                    </div>
                    <strong
                      className="points-log-value"
                      style={{ color: entry.points >= 0 ? 'var(--success)' : 'var(--danger)' }}
                    >
                      {entry.points >= 0 ? '+' : ''}
                      {entry.points}
                    </strong>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default Profile
