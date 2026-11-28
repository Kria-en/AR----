import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../services/api'
import { isAdminUser } from '../services/roles'
import { useSchool } from '../context/SchoolContext'
import Icon from '../components/Icon'
import EmptyState from '../components/EmptyState'
import SharePoster from '../components/SharePoster'
import { useToast } from '../components/Toast'

const REDEMPTION_STATUS = { pending: '待发放', fulfilled: '已发放', rejected: '已驳回' }

function Profile({ user, setUser }) {
  const { show } = useToast()
  const { schools, currentSchool, setSchool } = useSchool()
  const [editing, setEditing] = useState(false)
  const [achievementList, setAchievementList] = useState([])
  const [redemptions, setRedemptions] = useState([])
  const [friends, setFriends] = useState([])
  const [totalTreasures, setTotalTreasures] = useState(0)
  const [shareOpen, setShareOpen] = useState(false)
  const [collapsedGroups, setCollapsedGroups] = useState({})
  const toggleGroup = (name) =>
    setCollapsedGroups((prev) => ({ ...prev, [name]: !prev[name] }))
  const [formData, setFormData] = useState({
    nickname: user.nickname,
    studentId: user.studentId || ''
  })
  const navigate = useNavigate()

  const isAdmin = isAdminUser(user)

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
    api.users
      .getFriends()
      .then((list) => {
        if (active) setFriends(Array.isArray(list) ? list : [])
      })
      .catch(() => {})
    api.treasures
      .list()
      .then((list) => {
        if (active) setTotalTreasures(Array.isArray(list) ? list.length : 0)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [user])

  const achievements =
    achievementList.length > 0
      ? achievementList
      : (user.achievements || []).map((a) => ({ ...a, unlocked: true, percent: 100 }))
  const unlockedCount = achievements.filter((a) => a.unlocked).length

  const handleSave = async () => {
    try {
      await api.users.updateProfile(formData)
      const updatedUser = { ...user, ...formData }
      localStorage.setItem('user', JSON.stringify(updatedUser))
      setUser(updatedUser)
      setEditing(false)
      show('个人信息更新成功', 'success')
    } catch (err) {
      show('更新失败', 'error')
    }
  }

  const handleSchoolChange = async (e) => {
    const id = e.target.value
    if (!id) return
    try {
      const updated = await api.users.updateSchool(id)
      const next = { ...user, ...updated }
      localStorage.setItem('user', JSON.stringify(next))
      setUser(next)
      setSchool(id)
      show('校区已切换', 'success')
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
    localStorage.removeItem('token')
    localStorage.removeItem('user')
    localStorage.removeItem('schoolId')
    // 同步清空全局登录态，路由会立即跳转到登录页
    setUser(null)
    navigate('/login', { replace: true })
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1 className="page-title">个人中心</h1>
      </div>

      <div className="profile-hero">
        <div className="avatar avatar-lg" style={{ margin: '0 auto' }}>
          {user.nickname?.charAt(0).toUpperCase() || '?'}
        </div>
        <div className="profile-name">{user.nickname}</div>
        <div className="profile-uid">{user.username}</div>
        {user.studentId && <div className="profile-uid">学号：{user.studentId}</div>}
      </div>

      {!isAdmin && schools.length > 1 && (
        <div className="card">
          <div className="input-group" style={{ marginBottom: 0 }}>
            <label>所属校区</label>
            <select value={currentSchool ? currentSchool._id : ''} onChange={handleSchoolChange}>
              {schools.map((school) => (
                <option key={school._id} value={school._id}>
                  {school.name}
                </option>
              ))}
            </select>
            <div className="upload-hint" style={{ marginTop: '6px' }}>
              切换后宝藏、任务与排行榜按所选校区展示，积分与成就保留。
            </div>
          </div>
        </div>
      )}

      {editing ? (
        <div className="card">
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
          <div className="grid-2">
            <button className="btn btn-secondary" onClick={() => setEditing(false)}>
              取消
            </button>
            <button className="btn btn-primary" onClick={handleSave}>
              保存
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="stat-grid mb-16">
            <div className="stat">
              <div className="stat-value" style={{ color: 'var(--warning)' }}>
                {user.points || 0}
              </div>
              <div className="stat-label">积分</div>
            </div>
            <div className="stat">
              <div className="stat-value" style={{ color: 'var(--success)' }}>
                {user.unlockedTreasures?.length || 0}
              </div>
              <div className="stat-label">宝藏</div>
            </div>
            <div className="stat">
              <div className="stat-value" style={{ color: 'var(--primary)' }}>
                {user.completedTasks?.length || 0}
              </div>
              <div className="stat-label">任务</div>
            </div>
          </div>

          <div className="grid-2 mb-16">
            <button className="btn btn-secondary" onClick={() => setEditing(true)}>
              <Icon name="edit" size={17} /> 编辑资料
            </button>
            <button className="btn btn-primary" onClick={() => setShareOpen(true)}>
              <Icon name="download" size={17} /> 分享海报
            </button>
          </div>
          <button className="btn btn-secondary mb-16" onClick={() => navigate('/shop')}>
            <Icon name="gift" size={17} /> 积分商城
          </button>
        </>
      )}

      <div className="card">
        <h3 className="card-title">
          <Icon name="award" size={17} /> 我的成就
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
                  {items.map((a) => (
                    <div key={a.id} className={`achievement ${a.unlocked ? '' : 'locked'}`}>
                      <div className="achievement-icon">
                        <Icon name={a.unlocked ? 'award' : 'lock'} size={19} />
                      </div>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="achievement-name">
                          {a.name}
                          {a.rewardPoints > 0 && (
                            <span className="achievement-reward">+{a.rewardPoints}</span>
                          )}
                        </div>
                        <div className="achievement-desc">{a.description}</div>
                        {!a.unlocked && a.target > 0 && (
                          <>
                            <div className="progress" style={{ height: '5px', marginTop: '6px' }}>
                              <div className="progress-bar" style={{ width: `${a.percent}%` }} />
                            </div>
                            <div className="achievement-desc" style={{ marginTop: '3px' }}>
                              {a.current}/{a.target}
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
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
          <Icon name="user" size={17} /> 我的好友
          <span className="muted" style={{ fontSize: '12px', marginLeft: 'auto' }}>
            {friends.length} 位
          </span>
        </h3>
        {friends.length === 0 ? (
          <EmptyState icon="user" title="还没有好友" text="在排行榜中给同学点「加好友」" />
        ) : (
          friends.map((friend) => (
            <div key={friend._id} className="list-row" style={{ padding: '8px 0' }}>
              <div className="avatar" style={{ width: 34, height: 34, fontSize: 14 }}>
                {friend.nickname?.charAt(0).toUpperCase() || '?'}
              </div>
              <div className="grow">
                <div className="rank-name">{friend.nickname}</div>
                <div className="rank-sub">{friend.points || 0} 积分</div>
              </div>
            </div>
          ))
        )}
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
    </div>
  )
}

export default Profile
