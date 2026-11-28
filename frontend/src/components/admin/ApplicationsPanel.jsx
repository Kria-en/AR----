import { useEffect, useState } from 'react'
import { api } from '../../services/api'
import { useToast } from '../Toast'
import Icon from '../Icon'

const STATUS_LABELS = {
  pending: '待审核',
  approved: '已通过',
  rejected: '已驳回'
}

const STATUS_BADGE = {
  pending: 'badge-warn',
  approved: 'badge-success',
  rejected: 'badge-muted'
}

// 学校入驻申请审核：仅超级管理员可见
function ApplicationsPanel() {
  const { show } = useToast()
  const [status, setStatus] = useState('pending')
  const [list, setList] = useState([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState('')
  const [approved, setApproved] = useState(null)

  const load = async () => {
    setLoading(true)
    try {
      const data = await api.schools.applications(status)
      setList(Array.isArray(data) ? data : [])
    } catch (err) {
      show(err.message || '加载申请失败', 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status])

  const handleApprove = async (item) => {
    setBusyId(item._id)
    try {
      const result = await api.schools.approveApplication(item._id)
      setApproved({ application: item, admin: result.admin, school: result.school })
      show('已通过并创建校区', 'success')
      await load()
    } catch (err) {
      show(err.message || '审核失败', 'error')
    } finally {
      setBusyId('')
    }
  }

  const handleReject = async (item) => {
    const note = window.prompt(`驳回「${item.name}」的申请，可填写原因：`, '')
    if (note === null) return
    setBusyId(item._id)
    try {
      await api.schools.rejectApplication(item._id, note)
      show('已驳回该申请', 'success')
      await load()
    } catch (err) {
      show(err.message || '驳回失败', 'error')
    } finally {
      setBusyId('')
    }
  }

  const handleCopy = async () => {
    if (!approved) return
    try {
      await navigator.clipboard.writeText(
        `${approved.admin.username}\t${approved.admin.password}`
      )
      show('账号信息已复制', 'success')
    } catch (err) {
      show('复制失败，请手动选择文本', 'error')
    }
  }

  return (
    <>
      <div className="admin-head">
        <h3 style={{ fontSize: '16px' }}>学校入驻申请</h3>
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="pending">待审核</option>
          <option value="approved">已通过</option>
          <option value="rejected">已驳回</option>
        </select>
      </div>

      {approved && (
        <div className="card notice-card">
          <h3 className="card-title">审核通过 · 管理员账号（仅显示一次）</h3>
          <p className="upload-hint mb-16">
            {approved.school?.name} 已创建，请把以下账号密码交给学校联系人，并提醒首次登录后修改密码。
          </p>
          <div className="notice-credential">
            <span>账号：<strong>{approved.admin.username}</strong></span>
            <span>初始密码：<strong>{approved.admin.password}</strong></span>
            <button className="btn btn-secondary btn-sm" onClick={handleCopy}>
              <Icon name="copy" size={15} /> 复制
            </button>
            <button className="btn btn-ghost btn-sm" onClick={() => setApproved(null)}>
              关闭
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="card muted">加载中…</div>
      ) : list.length === 0 ? (
        <div className="card">
          <p className="muted" style={{ fontSize: '13px' }}>暂无{STATUS_LABELS[status]}的申请。</p>
        </div>
      ) : (
        list.map((item) => (
          <div key={item._id} className="admin-item">
            <div className="admin-item-head">
              <div className="grow">
                <div style={{ fontWeight: 700, fontSize: '15px' }}>
                  {item.name}
                  <span className={`badge ${STATUS_BADGE[item.status]}`} style={{ marginLeft: 8 }}>
                    {STATUS_LABELS[item.status]}
                  </span>
                  <span className="muted" style={{ fontSize: '12px', marginLeft: 8 }}>
                    #{item.applicationNo}
                  </span>
                </div>
                <div className="admin-meta">
                  编码 {item.code} · 预计 {item.expectedUsers || 0} 人
                  <br />
                  地址：{item.address || '—'}
                  <br />
                  联系人：{item.contactName} · {item.contactPhone}
                  {item.contactEmail ? ` · ${item.contactEmail}` : ''}
                  <br />
                  提交于 {new Date(item.createdAt).toLocaleString('zh-CN')}
                  {item.reviewNote ? ` · 审核备注：${item.reviewNote}` : ''}
                </div>
              </div>
              {item.status === 'pending' && (
                <div className="admin-item-actions">
                  <button
                    className="btn btn-success btn-sm"
                    disabled={busyId === item._id}
                    onClick={() => handleApprove(item)}
                  >
                    {busyId === item._id ? '处理中…' : '通过'}
                  </button>
                  <button
                    className="btn btn-danger btn-sm"
                    disabled={busyId === item._id}
                    onClick={() => handleReject(item)}
                  >
                    驳回
                  </button>
                </div>
              )}
            </div>
          </div>
        ))
      )}
    </>
  )
}

export default ApplicationsPanel
