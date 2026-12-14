import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../services/api'
import { useSchool } from '../context/SchoolContext'
import Icon from '../components/Icon'
import ProgressRing from '../components/ProgressRing'
import Skeleton from '../components/Skeleton'
import EmptyState from '../components/EmptyState'

// 主线剧情：章节时间线 + 个人进度，完成章节可回看剧情结尾
function Chapters({ user }) {
  const { currentSchool } = useSchool()
  const [chapters, setChapters] = useState([])
  const [loading, setLoading] = useState(true)
  const [story, setStory] = useState(null)
  const schoolKey = currentSchool ? currentSchool._id : ''

  useEffect(() => {
    let active = true
    setLoading(true)
    api.chapters
      .list()
      .then((data) => {
        if (active) setChapters(Array.isArray(data) ? data : [])
      })
      .catch(() => {
        if (active) setChapters([])
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [schoolKey])

  const completedCount = chapters.filter((item) => item.progress?.completed).length
  const overall =
    chapters.length > 0 ? Math.round((completedCount / chapters.length) * 100) : 0

  return (
    <div className="page">
      <div className="page-head">
        <h1 className="page-title">主线剧情</h1>
        <p className="page-sub">按章节线索探索校园，完成全部宝藏解锁解锁结局</p>
      </div>

      {!user && (
        <div className="card" style={{ marginBottom: '12px' }}>
          <p className="muted" style={{ fontSize: '13px', margin: 0 }}>
            当前为游客浏览，登录后可记录章节进度。
            <Link to="/login?redirect=%2Fchapters">去登录</Link>
          </p>
        </div>
      )}

      <div className="card chapter-summary">
        <ProgressRing value={overall} size={104} label="主线进度" />
        <div className="grow">
          <div className="home-stat-row">
            <span className="muted">已完成章节</span>
            <strong>
              {completedCount}/{chapters.length}
            </strong>
          </div>
          <div className="home-stat-row">
            <span className="muted">当前校区</span>
            <strong>{currentSchool ? currentSchool.name : '未选择'}</strong>
          </div>
          <div className="home-stat-row">
            <span className="muted">提示</span>
            <span className="muted" style={{ fontSize: '12px' }}>
              完成前置章节后自动解锁下一章
            </span>
          </div>
        </div>
      </div>

      {loading ? (
        <Skeleton rows={4} />
      ) : chapters.length === 0 ? (
        <div className="card">
          <EmptyState icon="list" title="暂无主线剧情" text="管理员配置章节后即可开启校园故事" />
        </div>
      ) : (
        <div className="chapter-list">
          {chapters.map((chapter, index) => {
            const progress = chapter.progress || { total: 0, unlocked: 0, percent: 0 }
            const completed = Boolean(progress.completed)
            const locked = Boolean(chapter.locked)
            return (
              <div
                key={chapter._id}
                className={`card chapter-card ${locked ? 'locked' : ''} ${completed ? 'done' : ''}`}
              >
                <div className="chapter-head">
                  <span className="chapter-index">{index + 1}</span>
                  <div className="grow">
                    <div className="chapter-title">
                      {chapter.title}
                      {completed && <span className="badge badge-success">已完成</span>}
                      {locked && <span className="badge badge-muted">未解锁</span>}
                    </div>
                    {chapter.summary && <div className="chapter-summary-text">{chapter.summary}</div>}
                  </div>
                </div>

                <div className="progress" style={{ height: '7px', margin: '12px 0 6px' }}>
                  <div className="progress-bar" style={{ width: `${progress.percent}%` }} />
                </div>
                <div className="row between">
                  <span className="muted" style={{ fontSize: '12px' }}>
                    {locked
                      ? '完成前置章节后解锁'
                      : `已解锁 ${progress.unlocked}/${progress.total} 个宝藏`}
                  </span>
                  <span className="muted" style={{ fontSize: '12px' }}>
                    {progress.percent}%
                  </span>
                </div>

                <div className="chapter-actions">
                  {chapter.storyIntro && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() =>
                        setStory({ title: `${chapter.title} · 剧情`, text: chapter.storyIntro })
                      }
                    >
                      <Icon name="list" size={14} /> 剧情
                    </button>
                  )}
                  {completed && chapter.storyOutro && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() =>
                        setStory({ title: `${chapter.title} · 结局`, text: chapter.storyOutro })
                      }
                    >
                      <Icon name="sparkles" size={14} /> 查看结局
                    </button>
                  )}
                  {!locked && !completed && (
                    <Link to="/ar" className="btn btn-primary btn-sm">
                      <Icon name="scan" size={14} /> 去寻宝
                    </Link>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {story && (
        <div className="modal-backdrop" onClick={() => setStory(null)}>
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <h3 style={{ fontSize: '17px', marginBottom: '10px' }}>{story.title}</h3>
            <p className="chapter-story">{story.text}</p>
            <button type="button" className="btn btn-primary" onClick={() => setStory(null)}>
              收起
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default Chapters
