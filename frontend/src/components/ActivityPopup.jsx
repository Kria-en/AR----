import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Icon from './Icon'

// 活动提醒：进行中的活动每个每天最多弹一次，用本地记录避免反复打扰
const SEEN_PREFIX = 'activity_popup_'
const MAX_ITEMS = 3

function todayKey() {
  const now = new Date(Date.now() + 8 * 60 * 60 * 1000)
  return `${now.getUTCFullYear()}-${now.getUTCMonth() + 1}-${now.getUTCDate()}`
}

function typeLabel(type) {
  if (type === 'race') return '实时竞赛'
  if (type === 'team') return '组队活动'
  return '限时积分'
}

function readSeen(id) {
  try {
    return localStorage.getItem(`${SEEN_PREFIX}${id}`) || ''
  } catch (err) {
    return ''
  }
}

function ActivityPopup({ activities, enabled = true }) {
  const navigate = useNavigate()
  const [shown, setShown] = useState([])

  useEffect(() => {
    if (!enabled) return
    if (!Array.isArray(activities) || activities.length === 0) return
    const today = todayKey()
    const pending = activities.filter((item) => readSeen(item._id) !== today)
    if (pending.length === 0) return
    setShown(pending.slice(0, MAX_ITEMS))
  }, [activities, enabled])

  if (shown.length === 0) return null

  const markSeen = () => {
    const today = todayKey()
    shown.forEach((item) => {
      try {
        localStorage.setItem(`${SEEN_PREFIX}${item._id}`, today)
      } catch (err) {
        // 隐私模式下写入失败，只是下次进入还会提醒
      }
    })
  }

  const close = () => {
    markSeen()
    setShown([])
  }

  const openActivity = (activity) => {
    markSeen()
    setShown([])
    navigate(`/activities/${activity._id}`)
  }

  return (
    <div className="modal-backdrop" onClick={close}>
      <div className="modal activity-popup" onClick={(event) => event.stopPropagation()}>
        <div className="activity-popup-head">
          <span className="activity-popup-kicker">
            <Icon name="zap" size={14} /> 限时活动进行中
          </span>
          <button type="button" className="qq-icon-btn" onClick={close} aria-label="关闭">
            <Icon name="close" size={16} />
          </button>
        </div>
        <p className="activity-popup-sub">现在参与即可获得限时积分，活动结束后清零</p>

        <div className="activity-popup-list">
          {shown.map((activity) => (
            <button
              key={activity._id}
              type="button"
              className="activity-popup-item"
              onClick={() => openActivity(activity)}
            >
              <span
                className="activity-popup-badge"
                style={{ background: activity.themeColor || undefined }}
              >
                {typeLabel(activity.type)}
              </span>
              <span className="grow">
                <strong className="activity-popup-name">{activity.name}</strong>
                <span className="activity-popup-meta">
                  {activity.bannerText ||
                    activity.description ||
                    `积分 x${activity.rewardMultiplier}`}
                </span>
                <span className="activity-popup-meta">
                  截止 {new Date(activity.endAt).toLocaleDateString('zh-CN')}
                  {activity.checkinEnabled ? ` · 签到 +${activity.checkinPoints}` : ''}
                </span>
              </span>
              <Icon name="chevron" size={14} />
            </button>
          ))}
        </div>

        <button type="button" className="btn btn-secondary btn-block" onClick={close}>
          稍后再说
        </button>
      </div>
    </div>
  )
}

export default ActivityPopup
