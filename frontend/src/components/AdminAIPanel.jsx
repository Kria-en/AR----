import { useState, useEffect } from 'react'
import { api } from '../services/api'
import { getSchoolId, getToken } from '../services/authStorage'
import Icon from '../components/Icon'
import { useToast } from '../components/Toast'

const TYPE_LABEL = {
  quiz: '选择题',
  puzzle: '填空题',
  spot: '发现题'
}

function AdminAIPanel({ onApplied }) {
  const { show } = useToast()
  const [status, setStatus] = useState(null)
  const [landmarks, setLandmarks] = useState([])
  const [treasureId, setTreasureId] = useState('')
  const [draft, setDraft] = useState(null)
  const [meta, setMeta] = useState({ provider: '', warning: '', latencyMs: 0 })
  const [generating, setGenerating] = useState(false)
  const [applying, setApplying] = useState(false)
  const [applied, setApplied] = useState(null)
  const [bulkRunning, setBulkRunning] = useState(false)
  const [bulk, setBulk] = useState(null)
  const [overwrite, setOverwrite] = useState(false)

  useEffect(() => {
    api.ai
      .status()
      .then((data) => setStatus(data))
      .catch(() => setStatus({ configured: false, mock: true, model: 'mock', vision: false }))

    api.treasures
      .landmarks()
      .then((data) => setLandmarks(Array.isArray(data) ? data : []))
      .catch(() => setLandmarks([]))
  }, [])

  const selected = landmarks.find((item) => item._id === treasureId)

  function patchTask(index, patch) {
    setDraft((current) => ({
      ...current,
      tasks: current.tasks.map((task, i) => (i === index ? { ...task, ...patch } : task))
    }))
  }

  function patchOption(index, optionIndex, value) {
    setDraft((current) => ({
      ...current,
      tasks: current.tasks.map((task, i) => {
        if (i !== index) return task
        const options = [...(task.options || [])]
        options[optionIndex] = value
        return { ...task, options }
      })
    }))
  }

  async function handleGenerate() {
    if (!treasureId || generating) return
    setGenerating(true)
    setDraft(null)
    setApplied(null)
    setMeta({ provider: '', warning: '', latencyMs: 0 })
    try {
      const result = await api.ai.generate(treasureId)
      setDraft(result.draft)
      setMeta({
        provider: result.provider,
        warning: result.warning || '',
        latencyMs: result.latencyMs || 0
      })
      if (result.warning) show(result.warning, 'error')
      else if (result.provider === 'mock') show('已使用本地模板（未配置 AI Key）', 'info')
      else show('生成完成，请检查后采纳', 'success')
    } catch (err) {
      show(err.message || '生成失败', 'error')
    } finally {
      setGenerating(false)
    }
  }

  async function handleApply() {
    if (!draft || applying) return
    setApplying(true)
    try {
      const result = await api.ai.apply(treasureId, draft)
      setApplied(result)
      setDraft(null)
      show(`已入库 ${result.created} 道题，替换 ${result.replaced} 道旧 AI 题`, 'success')
      if (onApplied) await onApplied()
    } catch (err) {
      const details = err.data && err.data.details
      show(details ? `${err.message}：${details.join('；')}` : err.message || '入库失败', 'error')
    } finally {
      setApplying(false)
    }
  }

  async function handleSchoolGenerate() {
    if (bulkRunning) return
    const tip = overwrite
      ? '将覆盖每处地标已有的 AI 题目（人工题保留），确定继续吗？'
      : '将为缺少 AI 内容的地标批量生成故事与题目，确定继续吗？'
    if (!window.confirm(tip)) return

    setBulkRunning(true)
    setBulk({ status: 'queued', total: 0, done: 0, current: '', results: [] })
    try {
      const { jobId } = await api.ai.generateSchool(overwrite)
      const token = getToken()
      const schoolId = getSchoolId()
      const response = await fetch(`/api/ai/generate-school/${jobId}/stream`, {
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(schoolId ? { 'X-School-Id': schoolId } : {})
        }
      })
      if (!response.ok || !response.body) throw new Error('无法连接生成进度')

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let finished = false
      while (!finished) {
        const { value, done } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        let index = buffer.indexOf('\n\n')
        while (index >= 0) {
          const raw = buffer.slice(0, index)
          buffer = buffer.slice(index + 2)
          const dataLine = raw
            .split('\n')
            .reverse()
            .find((line) => line.startsWith('data: '))
          if (dataLine) {
            try {
              const data = JSON.parse(dataLine.slice(6))
              setBulk(data)
              if (data.status === 'done' || data.status === 'failed') finished = true
            } catch (err) {
              // 忽略单条解析失败
            }
          }
          index = buffer.indexOf('\n\n')
        }
      }
      show('整校生成任务已结束', 'success')
      if (onApplied) await onApplied()
    } catch (err) {
      show(err.message || '整校生成失败', 'error')
    } finally {
      setBulkRunning(false)
    }
  }

  const statusText = !status
    ? '检查 AI 状态…'
    : status.configured
      ? `AI 在线 · ${status.model}`
      : '本地模板（未配置 AI_API_KEY）'

  const statusTone = !status ? 'badge-muted' : status.configured ? 'badge-success' : 'badge-warn'

  return (
    <div>
      <div className="card">
        <div className="row between mb-8">
          <h3 className="card-title" style={{ marginBottom: 0 }}>
            <Icon name="sparkles" size={17} /> 整校批量生成
          </h3>
          <span className="badge badge-muted">单次最多 50 处地标</span>
        </div>
        <p className="muted" style={{ fontSize: '12.5px', lineHeight: 1.7, marginBottom: '12px' }}>
          按顺序遍历本校启用中的地标，复用 AI 出题与入库逻辑，实时显示每一处结果。默认跳过已有 AI
          题目的地标。
        </p>
        <label className="switch mb-8">
          <input
            type="checkbox"
            checked={overwrite}
            disabled={bulkRunning}
            onChange={(e) => setOverwrite(e.target.checked)}
          />
          <span>覆盖已有 AI 内容（人工题保留）</span>
        </label>
        <button
          className="btn btn-primary"
          onClick={handleSchoolGenerate}
          disabled={bulkRunning}
        >
          <Icon name="sparkles" size={17} />
          {bulkRunning ? '整校生成中…' : '开始整校生成'}
        </button>

        {bulk && (
          <div className="mt-12">
            <div className="row between muted" style={{ fontSize: '12px' }}>
              <span>
                {bulk.status === 'queued'
                  ? '排队中…'
                  : bulk.status === 'running'
                    ? `生成中：${bulk.current || '准备中'}`
                    : bulk.status === 'done'
                      ? '已完成'
                      : '生成失败'}
              </span>
              <span>
                {bulk.done}/{bulk.total || '?'}
              </span>
            </div>
            <div className="progress" style={{ height: '7px', marginTop: '6px' }}>
              <div
                className="progress-bar"
                style={{
                  width: `${bulk.total ? Math.round((bulk.done / bulk.total) * 100) : 0}%`
                }}
              />
            </div>
            {bulk.error && (
              <div className="ai-warning mt-12">
                <Icon name="alert" size={15} /> {bulk.error}
              </div>
            )}
            {bulk.results && bulk.results.length > 0 && (
              <div className="bulk-result-list">
                {bulk.results
                  .slice(-12)
                  .reverse()
                  .map((item, index) => (
                    <div
                      key={`${item.treasureId}-${index}`}
                      className="list-row"
                      style={{ padding: '6px 0' }}
                    >
                      <span className="grow" style={{ fontSize: '13px' }}>
                        {item.name}
                        {item.reason ? (
                          <span className="muted" style={{ fontSize: '11px', marginLeft: 6 }}>
                            {item.reason}
                          </span>
                        ) : null}
                      </span>
                      <span
                        className={`badge ${
                          item.status === 'success'
                            ? 'badge-success'
                            : item.status === 'failed'
                              ? 'badge-danger'
                              : 'badge-muted'
                        }`}
                      >
                        {item.status === 'success'
                          ? '成功'
                          : item.status === 'failed'
                            ? '失败'
                            : '跳过'}
                      </span>
                    </div>
                  ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="card">
        <div className="row between mb-8">
          <h3 className="card-title" style={{ marginBottom: 0 }}>
            <Icon name="sparkles" size={17} /> AI 出题助手
          </h3>
          <span className={`badge ${statusTone}`}>{statusText}</span>
        </div>
        <p className="muted" style={{ fontSize: '12.5px', lineHeight: 1.7, marginBottom: '14px' }}>
          选择一处地标，生成故事碎片和 3 道题（选择 / 填空 / 发现）。结果是草稿，检查并改到能对上现场后再采纳入库；
          采纳只替换「AI 生成」的题目，手工题不会被动到。
        </p>

        <div className="input-group">
          <label>地标</label>
          <select value={treasureId} onChange={(e) => setTreasureId(e.target.value)}>
            <option value="">请选择一处地标</option>
            {landmarks.map((item) => (
              <option key={item._id} value={item._id}>
                {item.name}（{item.markerId}）
              </option>
            ))}
          </select>
        </div>

        {selected && (
          <p className="muted mb-8" style={{ fontSize: '12px' }}>
            重新生成会替换该地标已有的 AI 题，手工题保留。
          </p>
        )}

        <div className="row gap-8 mt-8">
          <button
            className="btn btn-primary"
            onClick={handleGenerate}
            disabled={!treasureId || generating}
          >
            <Icon name="sparkles" size={17} />
            {generating ? '生成中…' : 'AI 生成内容'}
          </button>
          {draft && (
            <button className="btn btn-ghost" onClick={() => setDraft(null)} disabled={applying}>
              丢弃草稿
            </button>
          )}
        </div>

        {generating && (
          <div className="row gap-8 muted mt-12" style={{ fontSize: '13px' }}>
            <div className="spinner" style={{ width: 18, height: 18, borderWidth: 2 }} />
            正在构思故事与题目，通常需要 5–15 秒…
          </div>
        )}

        {meta.warning && (
          <div className="ai-warning mt-12">
            <Icon name="alert" size={15} /> {meta.warning}
          </div>
        )}

        {draft && (
          <p className="muted mt-12" style={{ fontSize: '12px' }}>
            来源：{meta.provider === 'llm' ? '云端模型' : '本地模板'}
            {meta.latencyMs ? ` · 耗时 ${(meta.latencyMs / 1000).toFixed(1)}s` : ''}
          </p>
        )}
      </div>

      {draft && (
        <>
          <div className="card">
            <h3 className="card-title">故事碎片</h3>
            <textarea
              rows={3}
              value={draft.storyFragment}
              onChange={(e) => setDraft((current) => ({ ...current, storyFragment: e.target.value }))}
            />
          </div>

          {draft.tasks.map((task, index) => (
            <div className="card ai-task" key={`${task.type}-${index}`}>
              <div className="row between mb-8">
                <span className="badge badge-muted">{TYPE_LABEL[task.type] || task.type}</span>
                <span className="muted" style={{ fontSize: '12px' }}>
                  +{task.rewardPoints} 积分 · 难度 {task.difficulty}
                </span>
              </div>

              <div className="input-group">
                <label>题干</label>
                <textarea
                  rows={2}
                  value={task.question}
                  onChange={(e) => patchTask(index, { question: e.target.value })}
                />
              </div>

              {task.type === 'quiz' && (
                <div className="ai-option-grid">
                  {(task.options || []).map((option, optionIndex) => (
                    <input
                      key={optionIndex}
                      type="text"
                      value={option}
                      placeholder={`选项 ${optionIndex + 1}`}
                      onChange={(e) => patchOption(index, optionIndex, e.target.value)}
                    />
                  ))}
                </div>
              )}

              <div className="grid-2">
                <div className="input-group">
                  <label>正确答案</label>
                  <input
                    type="text"
                    value={task.answer}
                    onChange={(e) => patchTask(index, { answer: e.target.value })}
                  />
                </div>
                <div className="input-group">
                  <label>提示</label>
                  <input
                    type="text"
                    value={task.hint || ''}
                    onChange={(e) => patchTask(index, { hint: e.target.value })}
                  />
                </div>
              </div>

              <div className="input-group">
                <label>答对后的解析</label>
                <textarea
                  rows={2}
                  value={task.explanation || ''}
                  onChange={(e) => patchTask(index, { explanation: e.target.value })}
                />
              </div>
            </div>
          ))}

          <button className="btn btn-success" onClick={handleApply} disabled={applying}>
            <Icon name="check" size={17} />
            {applying ? '入库中…' : '检查无误，采纳入库'}
          </button>
        </>
      )}

      {applied && (
        <div className="card mt-16">
          <h3 className="card-title">
            <Icon name="check" size={17} /> 已入库
          </h3>
          <p className="muted" style={{ fontSize: '13px', lineHeight: 1.7 }}>
            已为「{applied.treasure?.name}」写入故事碎片与 {applied.created} 道新任务（替换 {applied.replaced} 道旧 AI 题）。
            玩家现在能在任务中心看到这些题目。
          </p>
        </div>
      )}
    </div>
  )
}

export default AdminAIPanel
