import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { api } from '../services/api'
import { useToast } from '../components/Toast'
import Icon from '../components/Icon'
import Skeleton from '../components/Skeleton'
import JourneyCard from '../components/JourneyCard'
import { useSchool } from '../context/SchoolContext'
import { isJxauSchool, schoolLabelOf } from '../services/trialRoute'
import { hintModeCopy, hintSourceLabel } from '../utils/journeyCard'

const OPTION_KEYS = ['A', 'B', 'C', 'D', 'E']
const MODE_STORAGE_KEY = 'jn_first_stop_mode'

function Stamp({ stamp, earned, onDark = false }) {
  return (
    <div
      className={`journey-stamp ${earned ? 'earned' : ''} ${onDark ? 'on-dark' : ''}`}
      aria-label={earned ? `${stamp.label}已获得` : `${stamp.label}待盖章`}
    >
      <span className="journey-stamp-glyph">{stamp.glyph}</span>
      <span className="journey-stamp-label">{earned ? stamp.label : '待盖章'}</span>
    </div>
  )
}

function SourceLinks({ sources }) {
  if (!sources || sources.length === 0) return null
  return (
    <div className="journey-sources">
      <span>出处：</span>
      {sources.map((source) => (
        <a key={source.url} href={source.url} target="_blank" rel="noreferrer">
          {source.label}
        </a>
      ))}
    </div>
  )
}

function ClueCard({ content }) {
  return (
    <section className="journey-paper">
      <div className="journey-paper-head">
        <span className="journey-paper-badge">{content.badge}</span>
        <h2 className="journey-serif">{content.title}</h2>
      </div>
      {content.lead && <p className="journey-paper-lead">{content.lead}</p>}
      <ol className="journey-facts">
        {content.facts.map((fact) => (
          <li key={fact.text}>
            <p>{fact.text}</p>
            <SourceLinks sources={[fact.source]} />
          </li>
        ))}
      </ol>
    </section>
  )
}

function CatalogCard({ content }) {
  return (
    <section className="journey-paper journey-catalog">
      <div className="journey-paper-head">
        <span className="journey-paper-badge">{content.badge}</span>
        <h2 className="journey-serif">{content.title}</h2>
      </div>
      <p className="journey-paper-note">{content.note}</p>
      <dl className="journey-catalog-fields">
        {content.fields.map((field) => (
          <div key={field.label} className="journey-catalog-row">
            <dt>{field.label}</dt>
            <dd className={field.label === '索书号' ? 'journey-callno' : ''}>{field.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function FloorIndexCard({ content }) {
  return (
    <section className="journey-paper">
      <div className="journey-paper-head">
        <span className="journey-paper-badge">{content.badge}</span>
        <h2 className="journey-serif">{content.title}</h2>
      </div>
      <p className="journey-paper-note">{content.note}</p>
      <div className="journey-floor-list">
        {content.rows.map((row) => (
          <div key={row.floor} className="journey-floor-row">
            <span className="journey-floor-tag">{row.floor}</span>
            <div>
              <strong>{row.range}</strong>
              <span>{row.label}</span>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

function StationBrief({ content }) {
  if (!content) return null
  if (content.type === 'clue') return <ClueCard content={content} />
  if (content.type === 'catalog') return <CatalogCard content={content} />
  if (content.type === 'floorIndex') return <FloorIndexCard content={content} />
  return null
}

function ModeBar({ mode, onChange }) {
  const copy = hintModeCopy(mode)
  return (
    <section className={`journey-mode ${mode}`}>
      <div className="journey-mode-copy">
        <span className="journey-mode-chip">{copy.label}</span>
        <p>{copy.note}</p>
      </div>
      <div className="journey-mode-switch" role="group" aria-label="提示模式">
        <button
          type="button"
          className={mode === 'onsite' ? 'active' : ''}
          onClick={() => onChange('onsite')}
        >
          现场向导
        </button>
        <button
          type="button"
          className={mode === 'remote' ? 'active' : ''}
          onClick={() => onChange('remote')}
        >
          预置提示
        </button>
      </div>
    </section>
  )
}

function HintPanel({ station, step, mode, guide, hints, busyKey, error, onAsk }) {
  const copy = hintModeCopy(mode)
  const levels = [1, 2]
  return (
    <section className="journey-guide">
      <div className="journey-guide-head">
        <div className="journey-guide-persona">
          <span className="journey-guide-avatar">向</span>
          <div>
            <strong>问向导</strong>
            <span>
              {guide && guide.name ? guide.name : '校园向导'} · {copy.label}
            </span>
          </div>
        </div>
        <span className="journey-guide-hint">只给线索，不直接报答案</span>
      </div>

      <div className="journey-guide-actions">
        {levels.map((level) => {
          const key = `${station.id}:${step.id}:${level}`
          const busy = busyKey === key
          return (
            <button
              key={level}
              type="button"
              className={`journey-guide-ask ${busy ? 'busy' : ''}`}
              disabled={Boolean(busyKey)}
              onClick={() => onAsk(step, level)}
            >
              <span>{level === 1 ? '一级提示' : '二级提示'}</span>
              <em>{level === 1 ? '先看哪里' : '更具体的线索'}</em>
            </button>
          )
        })}
      </div>

      {levels.map((level) => {
        const item = hints[`${station.id}:${step.id}:${level}`]
        if (!item) return null
        return (
          <div className="journey-guide-answer" key={level}>
            <div className="journey-guide-answer-head">
              <span>{level === 1 ? '一级提示' : '二级提示'}</span>
              <em className={`journey-guide-source ${item.source}`}>
                {hintSourceLabel(item)}
              </em>
            </div>
            <p>{item.hint}</p>
            {item.focus && <span className="journey-guide-focus">观察位置：{item.focus}</span>}
          </div>
        )
      })}

      {error && <p className="journey-guide-error">{error}</p>}
    </section>
  )
}

function Journey({ user }) {
  const { stationId } = useParams()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  // /journey/complete 是静态路由，不会解析出 stationId，需要按路径判断
  const isCompleteView = stationId === 'complete' || pathname === '/journey/complete'
  const { show } = useToast()
  const { currentSchool, schools, loading: schoolsLoading, setSchool } = useSchool()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState('')
  const [wrong, setWrong] = useState(null)
  const [review, setReview] = useState(null)
  const [attempts, setAttempts] = useState(0)
  const [mode, setMode] = useState(() => {
    try {
      return localStorage.getItem(MODE_STORAGE_KEY) === 'remote' ? 'remote' : 'onsite'
    } catch (err) {
      return 'onsite'
    }
  })
  const [hints, setHints] = useState({})
  const [hintBusy, setHintBusy] = useState('')
  const [hintError, setHintError] = useState('')
  const [cardOpen, setCardOpen] = useState(false)
  // 提示请求轮次：切站、切题、重开后迟到的响应不能覆盖当前题
  const hintRoundRef = useRef(0)

  // 江农第一站是江农校区的正式路线：切到其他校区后不加载也不展示，
  // 否则会出现「换了学校还是江农第一站」的错位内容。校区列表加载失败时保持原行为。
  const routeBlocked =
    !schoolsLoading && schools.length > 0 && (!currentSchool || !isJxauSchool(currentSchool))

  const loadJourney = async () => {
    setLoading(true)
    try {
      const result = await api.journey.get()
      setData(result)
      setError('')
    } catch (err) {
      setError(err.message || '加载探索手册失败')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    // 等校区确定后再决定要不要请求，避免先拉一次江农手册再丢弃
    if (schoolsLoading) return
    if (routeBlocked) {
      setData(null)
      setError('')
      setLoading(false)
      return
    }
    loadJourney()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolsLoading, routeBlocked])

  // 切换站点时清空上一站的提示，避免把别站线索带过来
  useEffect(() => {
    hintRoundRef.current += 1
    setHints({})
    setHintError('')
    setHintBusy('')
  }, [stationId])

  // 同一站内切题（答对进入下一步）时也清空提示与答错状态
  const activeStepId = useMemo(() => {
    if (!data) return ''
    const station = (data.stations || []).find((item) => item.id === stationId)
    return (station && station.currentStep && station.currentStep.id) || stationId || ''
  }, [data, stationId])

  useEffect(() => {
    hintRoundRef.current += 1
    setHints({})
    setHintError('')
    setHintBusy('')
    setWrong(null)
    setAttempts(0)
  }, [activeStepId])

  useEffect(
    () => () => {
      hintRoundRef.current += 1
    },
    []
  )

  const changeMode = (next) => {
    if (next === mode) return
    hintRoundRef.current += 1
    setMode(next)
    setHints({})
    setHintError('')
    setHintBusy('')
    try {
      localStorage.setItem(MODE_STORAGE_KEY, next)
    } catch (err) {
      // 隐私模式下写入失败不影响本次使用
    }
  }

  const askGuide = async (station, step, level) => {
    if (!station || !step || hintBusy) return
    const key = `${station.id}:${step.id}:${level}`
    const round = hintRoundRef.current
    setHintBusy(key)
    setHintError('')
    try {
      const result = await api.journey.hint(station.id, step.id, level, mode)
      if (round !== hintRoundRef.current) return
      setHints((prev) => ({ ...prev, [key]: result }))
    } catch (err) {
      if (round !== hintRoundRef.current) return
      // 接口不可用时仍给出手册里的预置线索，并如实标记为降级
      setHints((prev) => ({
        ...prev,
        [key]: {
          hint: step.hint || '先仔细看看地标和卡片上的细节，再回来作答。',
          level,
          source: 'preset',
          fallback: true,
          remote: mode === 'remote',
          reason: err.code || 'REQUEST_FAILED'
        }
      }))
      setHintError(err.message || '向导暂时联系不上，已显示预置提示')
    } finally {
      if (round === hintRoundRef.current) setHintBusy('')
    }
  }

  const cardData = useMemo(() => {
    if (!data) return null
    return {
      routeName: data.journey.title,
      subtitle: data.journey.subtitle,
      nickname: user.nickname,
      schoolName: '江西农业大学 · 东区',
      stamps: data.stations.map((station) => station.stamp),
      tips: data.journey.campusTips || [],
      // 使用首次通关时间，隔天重新打开纪念卡不会变成当天
      completedAt: data.progress.completedAt || undefined
    }
  }, [data, user.nickname])

  const submitAnswer = async (station, step, optionValue) => {
    if (submitting) return
    setSubmitting(step.id)
    setWrong(null)
    try {
      const result = await api.journey.answer(station.id, step.id, optionValue)
      setData(result.journey)
      if (result.correct) {
        setAttempts(0)
        setReview({
          stationId: result.stationId,
          stepId: result.stepId,
          explanation: result.explanation,
          sources: result.sources,
          stationCompleted: result.stationCompleted,
          justStamped: result.justStamped
        })
        if (result.justStamped) {
          show(`第 ${station.order} 枚印章已盖下：${station.stamp.label}`, 'success')
        }
      } else {
        setAttempts((value) => value + 1)
        setWrong({
          stationId: station.id,
          stepId: step.id,
          feedback: result.feedback,
          hint: result.hint
        })
      }
    } catch (err) {
      show(err.message || '提交答案失败', 'error')
    } finally {
      setSubmitting('')
    }
  }

  const continueAfterReview = () => {
    // 连点只触发一次跳转
    if (!review) return
    const current = data.stations.find((station) => station.id === review.stationId)
    const completed = review.stationCompleted
    setReview(null)
    if (!completed || !current) return
    const index = data.stations.findIndex((station) => station.id === current.id)
    const next = data.stations[index + 1]
    navigate(next ? `/journey/${next.id}` : '/journey/complete')
  }

  // 非江农校区：明确说明这条路线不适用，并提供换回江农的入口
  if (routeBlocked) {
    const jxau = schools.find((school) => isJxauSchool(school))
    return (
      <div className="page journey-page">
        <div className="journey-error">
          <Icon name="compass" size={26} />
          <h2>「江农第一站」只在江西农业大学开放</h2>
          <p>
            当前浏览校区是{schoolLabelOf(currentSchool) || '其他校区'}。这条正式路线用的是江农的校史与地标，
            换到其他学校后不再展示；本校区的内容可以走三站试玩或校园地图。
          </p>
          <Link to="/" className="journey-btn primary">
            回首页
          </Link>
          {jxau && (
            <button
              type="button"
              className="journey-btn light"
              onClick={() => setSchool(jxau._id)}
            >
              切换到{schoolLabelOf(jxau)}
            </button>
          )}
          <Link to="/try" className="journey-btn light">
            试玩本校区路线
          </Link>
        </div>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="page journey-page">
        <Skeleton rows={5} />
      </div>
    )
  }

  if (error || !data) {
    return (
      <div className="page journey-page">
        <div className="journey-error">
          <Icon name="alert" size={26} />
          <h2>手册暂时打不开</h2>
          <p>{error || '请稍后重试'}</p>
          <button type="button" className="journey-btn primary" onClick={loadJourney}>
            重新加载
          </button>
        </div>
      </div>
    )
  }

  const { journey, stations, progress } = data

  // 通关页
  if (isCompleteView) {
    if (!progress.completed) {
      return (
        <div className="page journey-page">
          <div className="journey-error">
            <Icon name="lock" size={26} />
            <h2>还差 {progress.totalStations - progress.completedStations} 站</h2>
            <p>集齐三枚印章后，才能解锁通关页。</p>
            <Link to="/journey" className="journey-btn primary">
              返回探索路线
            </Link>
          </div>
        </div>
      )
    }
    return (
      <div className="page journey-page">
        <article className="journey-certificate">
          <p className="journey-cert-kicker">JIANGXI AGRICULTURAL UNIVERSITY · EAST CAMPUS</p>
          <h1 className="journey-serif journey-cert-title">{journey.completionTitle}</h1>
          <p className="journey-cert-to">授予</p>
          <p className="journey-cert-name journey-serif">{user.nickname}</p>
          <p className="journey-cert-desc">
            已完成「江农第一站」三站探索：读懂校史、找到一本书、找到一间教室。
          </p>
          <div className="journey-cert-stamps">
            {stations.map((station) => (
              <Stamp key={station.id} stamp={station.stamp} earned={station.completed} />
            ))}
          </div>
          <p className="journey-cert-text">{journey.completionText}</p>
          <div className="journey-cert-meta">
            <span>
              {new Date(progress.completedAt || Date.now()).toLocaleDateString('zh-CN', {
                year: 'numeric',
                month: 'long',
                day: 'numeric'
              })}
            </span>
            <span>江西农业大学 · 东区</span>
          </div>
        </article>

        <section className="journey-card-entry">
          <div className="journey-card-entry-copy">
            <span>探索纪念卡</span>
            <strong>{journey.title} · 路线名、三枚印章、三条校园提示</strong>
            <p>可保存为 PNG；手机端也可以长按图片保存到相册。</p>
          </div>
          <button type="button" className="journey-btn seal" onClick={() => setCardOpen(true)}>
            <Icon name="download" size={16} /> 生成并保存
          </button>
        </section>

        <section className="journey-tips">
          <div className="journey-tips-head">
            <h2 className="journey-serif">三条校园提示</h2>
            <span>已写入纪念卡</span>
          </div>
          <ol>
            {(journey.campusTips || []).map((tip, index) => (
              <li key={tip}>
                <span>{String(index + 1).padStart(2, '0')}</span>
                <p>{tip}</p>
              </li>
            ))}
          </ol>
        </section>

        <div className="journey-next-stage">
          <strong>下一阶段预告</strong>
          <p>{journey.nextStageHint}</p>
        </div>

        <div className="journey-final-actions">
          <Link to="/journey" className="journey-btn light">
            回顾路线
          </Link>
          <button type="button" className="journey-btn seal" onClick={() => setCardOpen(true)}>
            <Icon name="download" size={16} /> 保存纪念卡
          </button>
          <Link to="/" className="journey-btn light">
            返回首页
          </Link>
        </div>

        <JourneyCard open={cardOpen} onClose={() => setCardOpen(false)} data={cardData} />
      </div>
    )
  }

  // 路线首页
  if (!stationId) {
    const nextStation = stations.find((station) => station.id === progress.nextStationId) || null
    return (
      <div className="page journey-page">
        <header className="journey-cover">
          <div className="journey-cover-top">
            <span className="journey-cover-chip">新生探索手册</span>
            <span className="journey-cover-code">JXAU · EAST 01</span>
          </div>
          <p className="journey-cover-kicker">FIELD NOTES FOR FRESHMEN</p>
          <h1 className="journey-serif journey-cover-title">{journey.title}</h1>
          <p className="journey-cover-sub">{journey.subtitle}</p>
          <p className="journey-cover-desc">{journey.description}</p>
          <div className="journey-cover-progress">
            <div className="journey-cover-progress-head">
              <span>手册进度</span>
              <strong>
                {progress.completedStations} / {progress.totalStations} 枚印章
              </strong>
            </div>
            <div className="journey-progress-track">
              <i style={{ width: `${progress.percent}%` }} />
            </div>
          </div>
          <div className="journey-stamp-row">
            {stations.map((station) => (
              <Stamp
                key={station.id}
                stamp={station.stamp}
                earned={station.completed}
                onDark
              />
            ))}
          </div>
        </header>

        <div className={`journey-guidance ${progress.completed ? 'done' : ''}`}>
          <div className="journey-guidance-copy">
            <span className="journey-guidance-label">下一步</span>
            <strong>
              {nextStation
                ? `继续第 ${nextStation.order} 站 · ${nextStation.landmarkName}`
                : '三站已完成，去保存探索纪念卡'}
            </strong>
            <p>
              {nextStation
                ? nextStation.taskSummary
                : '纪念卡包含路线名、三枚印章和三条校园提示，可直接保存到手机。'}
            </p>
          </div>
          <div className="journey-guidance-actions">
            <Link
              to={nextStation ? `/journey/${nextStation.id}` : '/journey/complete'}
              className="journey-btn primary"
            >
              {nextStation ? '继续任务' : '查看纪念卡'}
              <Icon name="chevron" size={15} />
            </Link>
          </div>
        </div>

        <ModeBar mode={mode} onChange={changeMode} />

        <div className="journey-try-entry">
          <div>
            <strong>还没到校？先远程试玩</strong>
            <p>无需登录、相机和定位，选一张内置样例照片即可体验三站识别、开箱、答题与盖章。</p>
          </div>
          <Link to="/try" className="journey-btn ghost">
            打开 /try
          </Link>
        </div>

        <div className="journey-section-head">
          <h2 className="journey-serif">探索路线</h2>
          <span>按顺序完成 · 每站一枚印章</span>
        </div>

        <div className="journey-route">
          {stations.map((station, index) => {
            const last = index === stations.length - 1
            const action = station.completed
              ? '回顾本站'
              : station.completedStepIds.length > 0
                ? '继续任务'
                : '开始任务'
            return (
              <div key={station.id} className={`journey-stop ${station.status}`}>
                <div className="journey-stop-rail">
                  <span className="journey-stop-dot">
                    {station.completed ? <Icon name="check" size={14} /> : station.order}
                  </span>
                  {!last && <span className="journey-stop-line" />}
                </div>
                <article className="journey-station-card">
                  <div className="journey-card-head">
                    <span className="journey-card-eyebrow">{station.eyebrow}</span>
                    <span className={`journey-status ${station.status}`}>
                      {station.completed ? '已盖章' : station.status === 'current' ? '可挑战' : '未解锁'}
                    </span>
                  </div>
                  <h3 className="journey-serif">{station.landmarkName}</h3>
                  <p className="journey-card-sub">{station.title} · {station.taskSummary}</p>
                  <div className="journey-task-preview">
                    <span>当前任务</span>
                    <strong>
                      {station.completed
                        ? '本站已完成'
                        : station.currentStep
                          ? station.currentStep.title
                          : '等待解锁'}
                    </strong>
                    <p>
                      {station.completed
                        ? station.steps.map((step) => step.title).join(' · ')
                        : station.currentStep
                          ? station.currentStep.prompt
                          : '完成上一站后，这里会显示新的任务。'}
                    </p>
                  </div>
                  <div className="journey-card-actions">
                    {station.status === 'locked' ? (
                      <button type="button" className="journey-btn ghost" disabled>
                        <Icon name="lock" size={15} /> 完成上一站后解锁
                      </button>
                    ) : (
                      <Link to={`/journey/${station.id}`} className="journey-btn primary">
                        {action}
                        <Icon name="chevron" size={15} />
                      </Link>
                    )}
                  </div>
                </article>
              </div>
            )
          })}
        </div>

        {progress.completed && (
          <Link to="/journey/complete" className="journey-btn seal journey-complete-entry">
            <Icon name="award" size={17} /> 查看通关证书
          </Link>
        )}

        <p className="journey-footnote">{journey.disclaimer}</p>
      </div>
    )
  }

  // 站点任务页
  const station = stations.find((item) => item.id === stationId)
  if (!station) {
    return (
      <div className="page journey-page">
        <div className="journey-error">
          <Icon name="alert" size={26} />
          <h2>没有找到这一站</h2>
          <Link to="/journey" className="journey-btn primary">
            返回探索路线
          </Link>
        </div>
      </div>
    )
  }

  const stationIndex = stations.findIndex((item) => item.id === station.id)
  const nextStation = stations[stationIndex + 1] || null
  const reviewHere = review && review.stationId === station.id ? review : null
  const wrongHere = wrong && wrong.stationId === station.id ? wrong : null
  const activeStep = station.currentStep

  return (
    <div className="page journey-page">
      <div className="journey-crumb">
        <Link to="/journey">
          <Icon name="chevron" size={13} /> 返回路线
        </Link>
        <span>{station.eyebrow}</span>
      </div>

      <header className="journey-station-hero">
        <div className="journey-station-hero-main">
          <p className="journey-station-kicker">{station.eyebrow} · {station.title}</p>
          <h1 className="journey-serif">{station.landmarkName}</h1>
          <p>{station.intro}</p>
        </div>
        <Stamp stamp={station.stamp} earned={station.completed} onDark />
      </header>

      <ModeBar mode={mode} onChange={changeMode} />

      <div className="journey-stepbar">
        <div className="journey-step-dots">
          {station.steps.map((step, index) => {
            const done = station.completedStepIds.includes(step.id)
            const active = !station.completed && activeStep && activeStep.id === step.id
            return (
              <span
                key={step.id}
                className={`journey-step-dot ${done ? 'done' : ''} ${active ? 'active' : ''}`}
                title={step.title}
              >
                {done ? <Icon name="check" size={12} /> : index + 1}
              </span>
            )
          })}
        </div>
        <span className="journey-step-count">
          {station.completedStepIds.length} / {station.totalSteps} 步
        </span>
      </div>

      {station.status !== 'locked' && (
        <StationBrief content={station.content} />
      )}

      {station.status === 'locked' ? (
        <div className="journey-locked">
          <Icon name="lock" size={24} />
          <h2 className="journey-serif">这一站尚未解锁</h2>
          <p>请先完成「{stations[stationIndex - 1]?.landmarkName || '上一站'}」的任务。</p>
          <Link to="/journey" className="journey-btn primary">
            返回探索路线
          </Link>
        </div>
      ) : reviewHere ? (
        <section className={`journey-feedback ${reviewHere.justStamped ? 'stamped' : 'correct'}`}>
          <div className="journey-feedback-head">
            <span className="journey-feedback-icon">
              <Icon name={reviewHere.stationCompleted ? 'award' : 'check'} size={20} />
            </span>
            <strong>{reviewHere.stationCompleted ? '任务完成，印章已盖下' : '回答正确'}</strong>
          </div>
          <p>{reviewHere.explanation}</p>
          <SourceLinks sources={reviewHere.sources} />
          {reviewHere.stationCompleted && (
            <div className="journey-stamp-earned">
              <Stamp stamp={station.stamp} earned />
              <span>{station.stamp.label} · 已收入手册</span>
            </div>
          )}
          {reviewHere.stationCompleted && station.tip && (
            <p className="journey-takeaway">带走一条校园技巧：{station.tip}</p>
          )}
          <button type="button" className="journey-btn primary" onClick={continueAfterReview}>
            {reviewHere.stationCompleted
              ? nextStation
                ? `前往下一站：${nextStation.landmarkName}`
                : '查看通关页'
              : '继续下一步'}
            <Icon name="chevron" size={15} />
          </button>
        </section>
      ) : station.completed ? (
        <section className="journey-done">
          <div className="journey-done-head">
            <Stamp stamp={station.stamp} earned />
            <div>
              <h2 className="journey-serif">本站已完成</h2>
              <p>你已完成「{station.landmarkName}」的全部任务。</p>
            </div>
          </div>
          <ul className="journey-done-list">
            {station.steps.map((step) => (
              <li key={step.id}>
                <strong>{step.title}</strong>
                <span>{step.explanation || '已完成'}</span>
                <SourceLinks sources={step.sources} />
              </li>
            ))}
          </ul>
          <Link
            to={nextStation ? `/journey/${nextStation.id}` : '/journey/complete'}
            className="journey-btn primary"
          >
            {nextStation ? `前往下一站：${nextStation.landmarkName}` : '查看通关页'}
            <Icon name="chevron" size={15} />
          </Link>
        </section>
      ) : activeStep ? (
        <section className="journey-task">
          <p className="journey-task-kicker">
            当前任务 · 第 {station.completedStepIds.length + 1} / {station.totalSteps} 步
          </p>
          <h2 className="journey-serif">{activeStep.title}</h2>
          <p className="journey-task-prompt">{activeStep.prompt}</p>

          <div className="journey-options">
            {activeStep.options.map((option, index) => (
              <button
                key={option.value}
                type="button"
                className={`journey-option ${option.note ? 'shelf' : ''}`}
                disabled={Boolean(submitting)}
                onClick={() => submitAnswer(station, activeStep, option.value)}
              >
                <span className="journey-option-key">
                  {submitting === activeStep.id ? '…' : OPTION_KEYS[index] || index + 1}
                </span>
                <span className="journey-option-body">
                  <strong>{option.label}</strong>
                  {option.note && <em>{option.note}</em>}
                </span>
                <Icon name="chevron" size={15} />
              </button>
            ))}
          </div>

          <HintPanel
            station={station}
            step={activeStep}
            mode={mode}
            guide={journey.guide}
            hints={hints}
            busyKey={hintBusy}
            error={hintError}
            onAsk={(step, level) => askGuide(station, step, level)}
          />
          {!hints[`${station.id}:${activeStep.id}:1`] && activeStep.hint && (
            <details className="journey-hint">
              <summary>先看一眼手册里的提示？</summary>
              <p>{activeStep.hint}</p>
            </details>
          )}

          {wrongHere && (
            <div className="journey-feedback wrong" role="status">
              <div className="journey-feedback-head">
                <span className="journey-feedback-icon">
                  <Icon name="close" size={18} />
                </span>
                <strong>还不对，再试一次</strong>
              </div>
              <p>{wrongHere.feedback}</p>
              {wrongHere.hint && <p className="journey-feedback-hint">提示：{wrongHere.hint}</p>}
              <span className="journey-attempts">已尝试 {attempts} 次 · 本题可以反复重试</span>
            </div>
          )}
        </section>
      ) : null}

      <p className="journey-footnote">{journey.disclaimer}</p>
    </div>
  )
}

export default Journey
