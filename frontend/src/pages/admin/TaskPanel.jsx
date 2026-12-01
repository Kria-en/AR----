import { useState } from 'react'
import { api } from '../../services/api'
import Icon from '../../components/Icon'
import EmptyState from '../../components/EmptyState'
import Skeleton from '../../components/Skeleton'
import { useToast } from '../../components/Toast'

const emptyTask = {
  treasure: '',
  type: 'quiz',
  question: '',
  options: ['', '', '', ''],
  answer: '',
  hint: '',
  rewardPoints: 5,
  difficulty: 1
}

// 任务管理：列表与新增/编辑，按宝藏关联
function TaskPanel({ tasks = [], treasures = [], loading = false, onChanged }) {
  const { show } = useToast()
  const [showForm, setShowForm] = useState(false)
  const [editingTask, setEditingTask] = useState(null)
  const [formData, setFormData] = useState(emptyTask)

  const cancelEdit = () => {
    setShowForm(false)
    setEditingTask(null)
    setFormData(emptyTask)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    try {
      const taskData = {
        ...formData,
        options: formData.options.filter((opt) => opt.trim())
      }
      if (editingTask) {
        await api.tasks.update(editingTask._id, taskData)
        show('任务已更新', 'success')
      } else {
        await api.tasks.create(taskData)
        show('任务已创建', 'success')
      }
      cancelEdit()
      onChanged?.()
    } catch (err) {
      show(err.message, 'error')
    }
  }

  const handleEdit = (task) => {
    setEditingTask(task)
    setFormData({
      treasure: task.treasure ? String(task.treasure._id || task.treasure) : '',
      type: task.type || 'quiz',
      question: task.question || '',
      options:
        task.options && task.options.length > 0
          ? [...task.options, ...Array(Math.max(0, 4 - task.options.length)).fill('')]
          : ['', '', '', ''],
      answer: task.answer || '',
      hint: task.hint || '',
      rewardPoints: task.rewardPoints || 5,
      difficulty: task.difficulty || 1
    })
    setShowForm(true)
  }

  const handleDelete = async (taskId) => {
    if (!confirm('确定要删除这个任务吗？')) return
    try {
      await api.tasks.delete(taskId)
      show('已删除', 'success')
      onChanged?.()
    } catch (err) {
      show(err.message, 'error')
    }
  }

  const getTreasureName = (treasureId) => {
    const treasure = treasures.find((t) => String(t._id) === String(treasureId))
    return treasure ? treasure.name : '未知宝藏'
  }

  return (
    <>
      <div className="admin-head">
        <h3 style={{ fontSize: '16px' }}>任务管理</h3>
        <button
          className="btn btn-primary btn-sm"
          onClick={() => {
            setFormData(emptyTask)
            setEditingTask(null)
            setShowForm(true)
          }}
        >
          <Icon name="plus" size={16} /> 添加
        </button>
      </div>

      {showForm && (
        <div className="modal-backdrop" onClick={cancelEdit}>
          <div className="modal" onClick={(event) => event.stopPropagation()}>
          <h3 className="card-title">{editingTask ? '编辑任务' : '添加新任务'}</h3>
          <form onSubmit={handleSubmit}>
            <div className="input-group">
              <label>关联宝藏 *</label>
              <select
                value={formData.treasure}
                onChange={(e) => setFormData({ ...formData, treasure: e.target.value })}
                required
              >
                <option value="">请选择宝藏</option>
                {treasures.map((t) => (
                  <option key={t._id} value={t._id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="input-group">
              <label>任务类型</label>
              <select
                value={formData.type}
                onChange={(e) => setFormData({ ...formData, type: e.target.value })}
              >
                <option value="quiz">选择题</option>
                <option value="puzzle">填空题</option>
                <option value="spot">发现题</option>
              </select>
            </div>
            <div className="input-group">
              <label>题目内容 *</label>
              <textarea
                className="textarea"
                value={formData.question}
                onChange={(e) => setFormData({ ...formData, question: e.target.value })}
                required
                placeholder="输入题目内容…"
              />
            </div>
            <div className="input-group">
              <label>选项（选择题填写）</label>
              {formData.options.map((opt, index) => (
                <input
                  key={index}
                  className="input"
                  type="text"
                  value={opt}
                  onChange={(e) => {
                    const newOptions = [...formData.options]
                    newOptions[index] = e.target.value
                    setFormData({ ...formData, options: newOptions })
                  }}
                  placeholder={`选项 ${index + 1}`}
                  style={{ marginBottom: '8px' }}
                />
              ))}
            </div>
            <div className="input-group">
              <label>正确答案 *</label>
              <input
                type="text"
                value={formData.answer}
                onChange={(e) => setFormData({ ...formData, answer: e.target.value })}
                required
                placeholder="输入正确答案"
              />
            </div>
            <div className="input-group">
              <label>提示</label>
              <input
                type="text"
                value={formData.hint}
                onChange={(e) => setFormData({ ...formData, hint: e.target.value })}
                placeholder="可选"
              />
            </div>
            <div className="field-row">
              <div className="input-group">
                <label>奖励积分</label>
                <input
                  type="number"
                  min="1"
                  value={formData.rewardPoints}
                  onChange={(e) => setFormData({ ...formData, rewardPoints: e.target.value })}
                />
              </div>
              <div className="input-group">
                <label>难度 (1-5)</label>
                <input
                  type="number"
                  min="1"
                  max="5"
                  value={formData.difficulty}
                  onChange={(e) => setFormData({ ...formData, difficulty: e.target.value })}
                />
              </div>
            </div>
            <div className="grid-2">
              <button type="button" className="btn btn-secondary" onClick={cancelEdit}>
                取消
              </button>
              <button type="submit" className="btn btn-success">
                {editingTask ? '保存修改' : '创建任务'}
              </button>
            </div>
          </form>
          </div>
        </div>
      )}

      {loading ? (
        <Skeleton rows={3} />
      ) : tasks.length === 0 ? (
        <div className="card">
          <EmptyState icon="list" title="暂无任务" text="点击上方按钮添加任务" />
        </div>
      ) : (
        tasks.map((task) => (
          <div key={task._id} className="admin-item">
            <div className="admin-item-head">
              <div className="grow">
                <div style={{ fontWeight: 700, fontSize: '14.5px' }}>
                  {task.question?.substring(0, 40)}
                  {task.question?.length > 40 ? '…' : ''}
                </div>
                <div className="admin-meta">
                  关联：{getTreasureName(task.treasure)} ·{' '}
                  {task.type === 'quiz' ? '选择题' : task.type === 'puzzle' ? '填空题' : '发现题'} · +
                  {task.rewardPoints} 积分 · 难度 {task.difficulty}
                </div>
              </div>
              <div className="admin-item-actions">
                <button className="btn btn-secondary btn-sm" onClick={() => handleEdit(task)}>
                  编辑
                </button>
                <button className="btn btn-danger btn-sm" onClick={() => handleDelete(task._id)}>
                  删除
                </button>
              </div>
            </div>
          </div>
        ))
      )}
    </>
  )
}

export default TaskPanel
