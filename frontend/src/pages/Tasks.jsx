import { useState, useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { api } from '../services/api'
import { getToken, saveUser } from '../services/authStorage'
import { useSchool } from '../context/SchoolContext'
import Icon from '../components/Icon'
import Skeleton from '../components/Skeleton'
import EmptyState from '../components/EmptyState'
import { useToast } from '../components/Toast'
import '../styles/fieldbook.css'

const TYPE_META = {
  quiz: { label: '选择题', icon: 'list' },
  puzzle: { label: '填空题', icon: 'target' },
  spot: { label: '发现题', icon: 'compass' }
}

function Tasks({ user, setUser }) {
  const { show } = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const { currentSchool } = useSchool()
  const schoolKey = currentSchool ? currentSchool._id : ''
  const [tasks, setTasks] = useState([])
  const [completedTasks, setCompletedTasks] = useState([])
  const [loading, setLoading] = useState(true)
  const [selectedTask, setSelectedTask] = useState(null)
  const [answer, setAnswer] = useState('')
  const [result, setResult] = useState(null)
  const [filter, setFilter] = useState('all')
  const [submitting, setSubmitting] = useState(false)
  const [showHint, setShowHint] = useState(false)
  const [query, setQuery] = useState('')

  useEffect(() => {
    setLoading(true)
    loadTasks()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolKey])

  const loadTasks = async () => {
    try {
      // 任务列表已包含关联宝藏信息，无需逐个宝藏重复请求
      const taskList = await api.tasks.list()
      // 游客不请求个人进度，完成状态按空处理
      const userData = getToken() ? await api.users.me().catch(() => null) : null
      setTasks(
        taskList.map((t) => ({
          ...t,
          treasureName: t.treasure && typeof t.treasure === 'object' ? t.treasure.name : '未知宝藏'
        }))
      )
      setCompletedTasks(userData?.completedTasks || [])
    } catch (err) {
      show(err.message || '加载任务失败', 'error')
    } finally {
      setLoading(false)
    }
  }

  const isCompleted = (taskId) => completedTasks.some((id) => id.toString() === taskId.toString())

  const handleSubmit = async (taskId, value) => {
    if (submitting) return
    if (!user) {
      navigate(`/login?redirect=${encodeURIComponent('/tasks')}`)
      return
    }
    const finalAnswer = (value !== undefined ? value : answer).trim()
    if (!finalAnswer) {
      show('请输入答案', 'error')
      return
    }
    setSubmitting(true)
    try {
      const data = await api.tasks.answer(taskId, finalAnswer)
      setResult(data)
      if (data.correct) {
        const updatedUser = await api.users.me()
        setUser(updatedUser)
        saveUser(updatedUser)
        setCompletedTasks(updatedUser.completedTasks || [])
        if (data.newAchievements?.length) {
          show(`解锁新成就：${data.newAchievements.map((a) => a.name).join('、')}`, 'success')
        }
      }
    } catch (err) {
      if (err.code === 'ALREADY_COMPLETED') {
        // 该任务已被完成（可能在其他页面或设备提交），刷新状态后关闭弹窗
        closeModal()
        await loadTasks()
        const updatedUser = await api.users.me()
        setUser(updatedUser)
        saveUser(updatedUser)
        show('该任务已经完成过了', 'info')
      } else {
        setResult({ error: err.message })
      }
    } finally {
      setSubmitting(false)
    }
  }

  const openTask = (task) => {
    setSelectedTask(task)
    setResult(null)
    setAnswer('')
    setShowHint(false)
  }

  const closeModal = () => {
    setSelectedTask(null)
    setResult(null)
    setAnswer('')
    setShowHint(false)
  }

  // 首页「今日一题」等入口带 taskId 进入时，加载完成后自动打开对应题目
  useEffect(() => {
    const taskId = location.state && location.state.taskId
    if (!taskId || loading || tasks.length === 0) return
    const target = tasks.find((task) => String(task._id) === String(taskId))
    if (target) openTask(target)
    // 清掉 state，避免返回或刷新时重复弹出
    navigate(location.pathname, { replace: true, state: null })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, tasks, location.state])

  // 进度只统计当前存在的任务，避免任务被删除后计数虚高
  const completedCount = tasks.filter((t) => isCompleted(t._id)).length
  const totalCount = tasks.length
  const progress = totalCount > 0 ? (completedCount / totalCount) * 100 : 0

  // 支持按地标名称或题目文字搜索，与题型筛选叠加
  const normalizedQuery = query.trim().toLowerCase()
  const filteredTasks = tasks.filter((t) => {
    const matchType = filter === 'all' || t.type === filter
    const matchQuery =
      !normalizedQuery ||
      (t.question || '').toLowerCase().includes(normalizedQuery) ||
      (t.treasureName || '').toLowerCase().includes(normalizedQuery)
    return matchType && matchQuery
  })

  const tabs = [
    { id: 'all', label: '全部' },
    { id: 'quiz', label: '选择' },
    { id: 'puzzle', label: '填空' },
    { id: 'spot', label: '发现' }
  ]

  return (
    <div className="page fb-page fb-tasks">
      <div className="fb-tasks-head">
        <div className="fb-eyebrow">探险委托簿</div>
        <h1 className="page-title">任务中心</h1>
        <p className="page-sub">按图索骥，完成委托赢取积分</p>
      </div>

      {totalCount > 0 && (
        <div className="card" style={{ marginBottom: 12 }}>
          <div className="fb-progress-row">
            <span className="fb-progress-label">委托进度</span>
            <span className="fb-progress-val">
              {completedCount}/{totalCount}
            </span>
            <span className="fb-progress-bar-wrap">
              <span className="progress">
                <span className="progress-bar" style={{ width: `${progress}%` }} />
              </span>
            </span>
          </div>
        </div>
      )}

      <div className="fb-search">
        <Icon name="search" size={17} />
        <input
          type="text"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="搜索地标或题目…"
          aria-label="搜索任务"
        />
      </div>

      <div className="tabs">
        {tabs.map((tab) => {
          const count =
            tab.id === 'all' ? tasks.length : tasks.filter((t) => t.type === tab.id).length
          return (
            <button
              key={tab.id}
              className={`tab ${filter === tab.id ? 'active' : ''}`}
              onClick={() => setFilter(tab.id)}
            >
              {tab.label}
              {count > 0 ? ` ${count}` : ''}
            </button>
          )
        })}
      </div>

      {loading ? (
        <Skeleton rows={4} />
      ) : tasks.length === 0 ? (
        <div className="card">
          <EmptyState icon="list" title="暂无委托" text="请先探索地图，或等待管理员发布任务" />
        </div>
      ) : filteredTasks.length === 0 ? (
        <div className="card">
          <EmptyState icon="search" title="没有匹配的委托" text="换个地标或题目关键词试试" />
        </div>
      ) : (
        filteredTasks.map((task) => {
          const completed = isCompleted(task._id)
          const meta = TYPE_META[task.type] || { label: '任务', icon: 'target' }
          return (
            <button
              key={task._id}
              type="button"
              className={`task-card ${completed ? 'is-done' : ''}`}
              onClick={() => openTask(task)}
            >
              <span className={`task-icon ${completed ? 'done' : ''}`}>
                <Icon name={completed ? 'check' : meta.icon} size={22} />
              </span>
              <span className="task-main">
                <span className="task-q">{task.question}</span>
                <span className="task-meta">
                  <span>{meta.label}</span>
                  <span>· {task.treasureName}</span>
                  <span className="task-reward">+{task.rewardPoints} 积分</span>
                </span>
              </span>
              {!user && <span className="fb-tag preview">预览</span>}
              {completed && <span className="fb-tag done">已完成</span>}
              <Icon name="chevron" size={18} className="task-chevron" />
            </button>
          )
        })
      )}

      {selectedTask && (
        <div className="modal-backdrop" onClick={closeModal}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3 style={{ fontSize: '17px' }}>
                {(TYPE_META[selectedTask.type] || {}).label || '任务'}挑战
              </h3>
              <button className="modal-close" onClick={closeModal} aria-label="关闭">
                <Icon name="close" size={18} />
              </button>
            </div>

            {result ? (
              <div className="text-center">
                <div
                  style={{
                    width: '66px',
                    height: '66px',
                    borderRadius: '50%',
                    margin: '0 auto 14px',
                    display: 'grid',
                    placeItems: 'center',
                    color: result.error || !result.correct ? '#ffd0d8' : '#04231f',
                    background:
                      result.error || !result.correct
                        ? 'rgba(251,113,133,.18)'
                        : 'linear-gradient(135deg,#2dd4bf,#34d399)'
                  }}
                >
                  <Icon name={result.error || !result.correct ? 'close' : 'check'} size={28} />
                </div>
                <p style={{ marginBottom: '12px', lineHeight: 1.6 }}>
                  {result.error ||
                    (result.correct
                      ? `回答正确！获得 ${result.rewardPoints} 积分`
                      : result.feedback || '回答错误，再仔细想想吧')}
                </p>

                {!result.error && result.judgedBy && (
                  <span className="badge badge-muted mb-16">
                    {result.judgedBy === 'ai' ? 'AI 语义判题' : '本地判题'}
                  </span>
                )}

                {result.correct && result.explanation && (
                  <p className="ai-explain mb-16">{result.explanation}</p>
                )}

                {result.correct && result.newAchievements?.length > 0 && (
                  <p className="muted mb-16" style={{ fontSize: '13px' }}>
                    新成就：{result.newAchievements.map((a) => a.name).join('、')}
                  </p>
                )}
                <button className="btn btn-secondary" onClick={closeModal}>
                  关闭
                </button>
              </div>
            ) : (
              <div>
                <p style={{ marginBottom: '16px', fontSize: '15px', lineHeight: 1.6 }}>
                  {selectedTask.question}
                </p>

                {!user ? (
                  <div className="text-center">
                    <p className="muted mb-16" style={{ fontSize: '13px', lineHeight: 1.6 }}>
                      游客可以看题，登录后才能提交答案并领取积分
                    </p>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() =>
                        navigate(`/login?redirect=${encodeURIComponent('/tasks')}`)
                      }
                    >
                      去登录
                    </button>
                  </div>
                ) : selectedTask.options && selectedTask.options.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '16px' }}>
                    {selectedTask.options.map((opt, i) => (
                      <button
                        key={i}
                        className="btn btn-secondary"
                        style={{ justifyContent: 'flex-start' }}
                        disabled={submitting}
                        onClick={() => {
                          setAnswer(opt)
                          handleSubmit(selectedTask._id, opt)
                        }}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                ) : (
                  <>
                    <div className="input-group">
                      <input
                        type="text"
                        value={answer}
                        onChange={(e) => setAnswer(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSubmit(selectedTask._id)
                        }}
                        placeholder="请输入答案"
                      />
                    </div>
                    <button
                      className="btn btn-primary"
                      onClick={() => handleSubmit(selectedTask._id)}
                      disabled={submitting}
                    >
                      {submitting ? '提交中…' : '提交答案'}
                    </button>
                  </>
                )}

                {selectedTask.hint && (
                  <div className="mt-12">
                    {showHint ? (
                      <p className="muted" style={{ fontSize: '13px', lineHeight: 1.6 }}>
                        提示：{selectedTask.hint}
                      </p>
                    ) : (
                      <button className="btn btn-ghost btn-sm" onClick={() => setShowHint(true)}>
                        <Icon name="info" size={15} /> 查看提示
                      </button>
                    )}
                  </div>
                )}

                <button className="btn btn-ghost mt-12" onClick={closeModal}>
                  取消
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default Tasks
