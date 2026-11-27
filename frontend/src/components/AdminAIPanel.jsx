import { useState, useEffect } from 'react'
import { api } from '../services/api'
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

  function patchPersona(patch) {
    setDraft((current) => ({ ...current, persona: { ...current.persona, ...patch } }))
  }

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
      else if (result.provider === 'mock') show('已使用本地预置内容（未配置 AI Key）', 'info')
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

  const statusText = !status
    ? '检查 AI 状态…'
    : status.configured
      ? `AI 在线 · ${status.model}`
      : '模拟模式（未配置 AI_API_KEY）'

  const statusTone = !status ? 'badge-muted' : status.configured ? 'badge-success' : 'badge-warn'

  return (
    <div>
      <div className="card">
        <div className="row between mb-8">
          <h3 className="card-title" style={{ marginBottom: 0 }}>
            <Icon name="sparkles" size={17} /> AI 内容工坊
          </h3>
          <span className={`badge ${statusTone}`}>{statusText}</span>
        </div>
        <p className="muted" style={{ fontSize: '12.5px', lineHeight: 1.7, marginBottom: '14px' }}>
          选择一处地标，让 AI 生成它的角色人格、故事碎片和 3 道题。生成结果是草稿，检查并微调后再采纳入库；
          采纳只替换「AI 生成」的任务，手工任务不会被动到。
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

        {selected && selected.aiPersona && selected.aiPersona.name && (
          <p className="muted mb-8" style={{ fontSize: '12px' }}>
            已有 AI 人格：{selected.aiPersona.name} · 重新生成会覆盖当前人格与 AI 任务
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
            正在构思角色与题目，通常需要 5–15 秒…
          </div>
        )}

        {meta.warning && (
          <div className="ai-warning mt-12">
            <Icon name="alert" size={15} /> {meta.warning}
          </div>
        )}

        {draft && (
          <p className="muted mt-12" style={{ fontSize: '12px' }}>
            来源：{meta.provider === 'llm' ? '云端模型' : '本地预置'}
            {meta.latencyMs ? ` · 耗时 ${(meta.latencyMs / 1000).toFixed(1)}s` : ''}
          </p>
        )}
      </div>

      {draft && (
        <>
          <div className="card">
            <h3 className="card-title">角色人格</h3>
            <div className="grid-2">
              <div className="input-group">
                <label>角色名</label>
                <input
                  type="text"
                  value={draft.persona.name}
                  onChange={(e) => patchPersona({ name: e.target.value })}
                />
              </div>
              <div className="input-group">
                <label>身份</label>
                <input
                  type="text"
                  value={draft.persona.title}
                  onChange={(e) => patchPersona({ title: e.target.value })}
                />
              </div>
            </div>
            <div className="input-group">
              <label>语气</label>
              <input
                type="text"
                value={draft.persona.tone}
                onChange={(e) => patchPersona({ tone: e.target.value })}
              />
            </div>
            <div className="input-group">
              <label>初次见面的话</label>
              <textarea
                rows={2}
                value={draft.persona.greeting}
                onChange={(e) => patchPersona({ greeting: e.target.value })}
              />
            </div>
            <div className="input-group">
              <label>冷知识（每行一条，3–5 条）</label>
              <textarea
                rows={4}
                value={(draft.persona.knowledge || []).join('\n')}
                onChange={(e) =>
                  patchPersona({ knowledge: e.target.value.split('\n').filter((line) => line.trim()) })
                }
              />
            </div>
          </div>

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
            已为「{applied.treasure?.name}」写入 AI 人格与 {applied.created} 道新任务（替换 {applied.replaced} 道旧 AI 任务）。
            玩家现在在 AR 命中该地标后就能和 {applied.treasure?.aiPersona?.name || 'AI 角色'} 对话，并在任务中心看到新题。
          </p>
        </div>
      )}
    </div>
  )
}

export default AdminAIPanel
