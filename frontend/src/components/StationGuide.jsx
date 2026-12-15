import { useEffect, useRef, useState } from 'react'
import { hintModeCopy, hintSourceLabel } from '../utils/journeyCard'

// 现场/远程共用的两级提示面板：远程只读预置提示，现场优先请求向导生成线索
// questionKey 变化（切站、同站切题、重开）时清空该题的提示、等待与错误状态
function StationGuide({ station, question, questionKey, mode = 'onsite', guide, requestHint }) {
  const [answers, setAnswers] = useState({})
  const [busyLevel, setBusyLevel] = useState(0)
  const [error, setError] = useState('')
  // 轮次编号：迟到的请求不能覆盖当前题，也不能改动新请求的等待状态
  const roundRef = useRef(0)
  const copy = hintModeCopy(mode)
  const resetKey = `${mode}|${(station && station.id) || ''}|${
    questionKey || (question && question.id) || ''
  }`

  useEffect(() => {
    roundRef.current += 1
    setAnswers({})
    setError('')
    setBusyLevel(0)
  }, [resetKey])

  useEffect(
    () => () => {
      roundRef.current += 1
    },
    []
  )

  if (!question) return null

  const presetFor = (level) => question.hints?.[level] || question.hint || ''

  const ask = async (level) => {
    if (busyLevel) return
    const round = roundRef.current
    setBusyLevel(level)
    setError('')
    const preset = presetFor(level)
    if (mode === 'remote' || !requestHint) {
      setAnswers((prev) => ({
        ...prev,
        [level]: {
          hint: preset,
          level,
          source: 'preset',
          remote: true,
          fallback: false,
          reason: 'REMOTE_TRIAL'
        }
      }))
      setBusyLevel(0)
      return
    }

    try {
      const result = await requestHint(level)
      if (round !== roundRef.current) return
      const hint = String((result && result.hint) || '').trim()
      setAnswers((prev) => ({
        ...prev,
        [level]: {
          hint: hint || preset,
          focus: result && result.focus,
          level,
          source: hint ? (result && result.source) || 'ai' : 'preset',
          remote: false,
          fallback: hint ? Boolean(result && result.fallback) : true,
          reason: hint ? result && result.reason : 'AI_EMPTY'
        }
      }))
    } catch (err) {
      if (round !== roundRef.current) return
      // 模型或网络异常时自动显示预置提示，并如实标记
      setAnswers((prev) => ({
        ...prev,
        [level]: {
          hint: preset,
          level,
          source: 'preset',
          remote: false,
          fallback: true,
          reason: (err && err.code) || 'AI_NETWORK'
        }
      }))
      setError('向导暂时联系不上，已显示预置提示')
    } finally {
      if (round === roundRef.current) setBusyLevel(0)
    }
  }

  return (
    <section className={`station-guide ${mode}`}>
      <div className="station-guide-head">
        <div className="station-guide-persona">
          <span className="station-guide-avatar">向</span>
          <div>
            <strong>问向导</strong>
            <span>
              {(guide && guide.name) || '稼穑先生'} · {copy.label}
            </span>
          </div>
        </div>
        <span className="station-guide-note">只给线索，不直接报答案</span>
      </div>

      <div className="station-guide-actions">
        {[1, 2].map((level) => (
          <button
            key={level}
            type="button"
            className={`station-guide-ask ${busyLevel === level ? 'busy' : ''}`}
            disabled={Boolean(busyLevel)}
            onClick={() => ask(level)}
          >
            <span>{level === 1 ? '一级提示' : '二级提示'}</span>
            <em>{level === 1 ? '先看哪里' : '更具体的线索'}</em>
          </button>
        ))}
      </div>

      {[1, 2].map((level) => {
        const item = answers[level]
        if (!item) return null
        return (
          <div className="station-guide-answer" key={level}>
            <div className="station-guide-answer-head">
              <span>{level === 1 ? '一级提示' : '二级提示'}</span>
              <em className={`station-guide-source ${item.source}`}>{hintSourceLabel(item)}</em>
            </div>
            <p>{item.hint}</p>
            {item.focus && <span className="station-guide-focus">观察位置：{item.focus}</span>}
          </div>
        )
      })}

      {error && <p className="station-guide-error">{error}</p>}
    </section>
  )
}

export default StationGuide
