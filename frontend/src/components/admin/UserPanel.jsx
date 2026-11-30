import { useEffect, useState } from 'react'
import { api } from '../../services/api'
import Icon from '../Icon'
import Skeleton from '../Skeleton'
import { useToast } from '../Toast'

const PAGE_SIZE = 20
const ROLE_LABEL = {
  user: '普通用户',
  admin: '校区管理员',
  superadmin: '超级管理员'
}

function formatDate(value) {
  const date = new Date(value)
  if (!value || Number.isNaN(date.getTime())) return '-'
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

// 后台账号管理：搜索、编辑资料、重置密码、单个/批量删除
function UserPanel({ isSuperAdmin, currentSchool, currentUser }) {
  const { show } = useToast()
  const [keywordInput, setKeywordInput] = useState('')
  const [keyword, setKeyword] = useState('')
  const [role, setRole] = useState('all')
  const [schoolScope, setSchoolScope] = useState('current')
  const [page, setPage] = useState(1)
  const [data, setData] = useState({ items: [], total: 0, page: 1, totalPages: 1 })
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState([])
  const [editing, setEditing] = useState(null)
  const [editForm, setEditForm] = useState({ username: '', nickname: '', studentId: '' })
  const [resetTarget, setResetTarget] = useState(null)
  const [newPassword, setNewPassword] = useState('')
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [busy, setBusy] = useState(false)

  const schoolId = isSuperAdmin
    ? schoolScope === 'all'
      ? 'all'
      : currentSchool
        ? currentSchool._id
        : ''
    : ''

  const load = async () => {
    setLoading(true)
    try {
      const result = await api.adminUsers.list({
        keyword,
        role: isSuperAdmin ? role : 'all',
        schoolId,
        page,
        pageSize: PAGE_SIZE
      })
      setData(result)
      setSelected([])
    } catch (err) {
      show(err.message || '加载账号列表失败', 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keyword, role, schoolId, page])

  const applySearch = (event) => {
    event.preventDefault()
    setPage(1)
    setKeyword(keywordInput.trim())
  }

  const resetFilters = () => {
    setKeywordInput('')
    setKeyword('')
    setRole('all')
    setPage(1)
  }

  const openEdit = (item) => {
    setEditing(item)
    setEditForm({
      username: item.username,
      nickname: item.nickname,
      studentId: item.studentId || ''
    })
  }

  const submitEdit = async (event) => {
    event.preventDefault()
    if (!editing || busy) return
    setBusy(true)
    try {
      await api.adminUsers.update(editing._id, editForm)
      show('账号资料已更新', 'success')
      setEditing(null)
      await load()
    } catch (err) {
      show(err.message || '更新账号失败', 'error')
    } finally {
      setBusy(false)
    }
  }

  const submitReset = async (event) => {
    event.preventDefault()
    if (!resetTarget || busy) return
    if (newPassword.length < 6) {
      show('密码至少 6 位', 'error')
      return
    }
    setBusy(true)
    try {
      await api.adminUsers.resetPassword(resetTarget._id, newPassword)
      show('密码已重置，该账号需要重新登录', 'success')
      setResetTarget(null)
      setNewPassword('')
    } catch (err) {
      show(err.message || '重置密码失败', 'error')
    } finally {
      setBusy(false)
    }
  }

  const confirmDelete = async () => {
    if (!deleteTarget || busy) return
    setBusy(true)
    try {
      if (deleteTarget.type === 'bulk') {
        const result = await api.adminUsers.bulkRemove(selected)
        show(
          result.skipped > 0
            ? `已删除 ${result.deleted} 个账号，跳过 ${result.skipped} 个无权限账号`
            : `已删除 ${result.deleted} 个账号`,
          'success'
        )
      } else {
        await api.adminUsers.remove(deleteTarget.user._id)
        show(`已删除账号 ${deleteTarget.user.username}`, 'success')
      }
      setDeleteTarget(null)
      await load()
    } catch (err) {
      show(err.message || '删除账号失败', 'error')
    } finally {
      setBusy(false)
    }
  }

  const pageItems = data.items || []
  const allChecked = pageItems.length > 0 && pageItems.every((item) => selected.includes(item._id))
  const toggleAll = () => {
    setSelected(allChecked ? [] : pageItems.map((item) => item._id))
  }
  const toggleOne = (id) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((value) => value !== id) : [...prev, id]))
  }

  return (
    <div className="card um-panel">
      <div className="um-panel-head">
        <div>
          <h3 className="card-title">
            <Icon name="user" size={17} /> 账号管理
          </h3>
          <p className="um-sub">
            {isSuperAdmin
              ? '可管理所有校区的普通用户与校区管理员，超级管理员账号不在此处操作。'
              : '仅可管理本校区普通用户，可重置密码或清理测试账号。'}
          </p>
        </div>
        <span className="um-count">共 {data.total} 个账号</span>
      </div>

      <form className="um-toolbar" onSubmit={applySearch}>
        <div className="um-search">
          <Icon name="search" size={15} />
          <input
            type="search"
            value={keywordInput}
            placeholder="搜索用户名 / 昵称 / 学号"
            onChange={(e) => setKeywordInput(e.target.value)}
          />
          <button type="submit" className="um-btn primary">
            搜索
          </button>
        </div>
        <div className="um-filters">
          {isSuperAdmin ? (
            <>
              <select
                value={role}
                onChange={(e) => {
                  setRole(e.target.value)
                  setPage(1)
                }}
              >
                <option value="all">全部角色</option>
                <option value="user">普通用户</option>
                <option value="admin">校区管理员</option>
              </select>
              <select
                value={schoolScope}
                onChange={(e) => {
                  setSchoolScope(e.target.value)
                  setPage(1)
                }}
              >
                <option value="current">当前校区</option>
                <option value="all">全部校区</option>
              </select>
            </>
          ) : (
            <span className="um-scope-note">当前范围：本校区普通用户</span>
          )}
          {(keyword || role !== 'all') && (
            <button type="button" className="um-btn ghost" onClick={resetFilters}>
              重置
            </button>
          )}
        </div>
      </form>

      <div className="um-bulkbar">
        <label className="um-check">
          <input type="checkbox" checked={allChecked} onChange={toggleAll} />
          <span>全选本页</span>
        </label>
        {selected.length > 0 && (
          <>
            <span className="um-selected">已选 {selected.length} 个</span>
            <button
              type="button"
              className="um-btn danger"
              onClick={() => setDeleteTarget({ type: 'bulk' })}
            >
              <Icon name="trash" size={14} /> 删除选中
            </button>
          </>
        )}
        <span className="um-hint">测试账号可按用户名搜索后勾选批量删除</span>
      </div>

      {loading ? (
        <Skeleton rows={5} />
      ) : pageItems.length === 0 ? (
        <div className="um-empty">
          <Icon name="user" size={26} />
          <p>{keyword ? '没有找到匹配的账号' : '当前范围还没有账号'}</p>
        </div>
      ) : (
        <div className="um-list">
          <div className="um-list-head">
            <span />
            <span>账号</span>
            <span>角色</span>
            <span>校区</span>
            <span>积分</span>
            <span>创建时间</span>
            <span>操作</span>
          </div>
          {pageItems.map((item) => {
            const isSelf = currentUser && String(currentUser._id) === String(item._id)
            return (
              <div key={item._id} className={`um-row ${selected.includes(item._id) ? 'selected' : ''}`}>
                <label className="um-check">
                  <input
                    type="checkbox"
                    checked={selected.includes(item._id)}
                    onChange={() => toggleOne(item._id)}
                  />
                </label>
                <div className="um-account">
                  <span className="um-avatar">{(item.nickname || item.username).slice(0, 1)}</span>
                  <div className="um-account-text">
                    <strong>{item.nickname || item.username}</strong>
                    <span>
                      @{item.username}
                      {item.studentId ? ` · ${item.studentId}` : ''}
                    </span>
                  </div>
                </div>
                <span className={`um-role ${item.role}`}>{ROLE_LABEL[item.role] || item.role}</span>
                <span className="um-school">{item.school ? item.school.name : '未分配校区'}</span>
                <span className="um-points">{item.points}</span>
                <span className="um-date">{formatDate(item.createdAt)}</span>
                <div className="um-actions">
                  {isSelf ? (
                    <span className="um-self">当前账号</span>
                  ) : (
                    <>
                      <button type="button" className="um-action" onClick={() => openEdit(item)}>
                        <Icon name="edit" size={13} /> 编辑
                      </button>
                      <button
                        type="button"
                        className="um-action"
                        onClick={() => {
                          setNewPassword('')
                          setResetTarget(item)
                        }}
                      >
                        <Icon name="lock" size={13} /> 重置密码
                      </button>
                      <button
                        type="button"
                        className="um-action danger"
                        onClick={() => setDeleteTarget({ type: 'single', user: item })}
                      >
                        <Icon name="trash" size={13} /> 删除
                      </button>
                    </>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      <div className="um-pagination">
        <button
          type="button"
          className="um-btn ghost"
          disabled={page <= 1}
          onClick={() => setPage((value) => Math.max(1, value - 1))}
        >
          上一页
        </button>
        <span>
          第 {data.page || page} / {data.totalPages || 1} 页
        </span>
        <button
          type="button"
          className="um-btn ghost"
          disabled={page >= (data.totalPages || 1)}
          onClick={() => setPage((value) => value + 1)}
        >
          下一页
        </button>
      </div>

      {editing && (
        <div className="um-modal-mask" role="presentation">
          <div className="um-modal" role="dialog" aria-modal="true" aria-label="编辑账号">
            <div className="um-modal-head">
              <h3>编辑账号</h3>
              <button type="button" className="um-icon-btn" onClick={() => setEditing(null)}>
                <Icon name="close" size={16} />
              </button>
            </div>
            <form onSubmit={submitEdit}>
              <div className="input-group">
                <label>用户名</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={32}
                  value={editForm.username}
                  onChange={(e) => setEditForm({ ...editForm, username: e.target.value })}
                />
              </div>
              <div className="input-group">
                <label>昵称</label>
                <input
                  type="text"
                  required
                  maxLength={32}
                  value={editForm.nickname}
                  onChange={(e) => setEditForm({ ...editForm, nickname: e.target.value })}
                />
              </div>
              <div className="input-group">
                <label>学号</label>
                <input
                  type="text"
                  maxLength={32}
                  value={editForm.studentId}
                  onChange={(e) => setEditForm({ ...editForm, studentId: e.target.value })}
                />
              </div>
              <p className="um-modal-note">角色与所属校区不在账号管理处修改。</p>
              <div className="um-modal-actions">
                <button type="button" className="um-btn ghost" onClick={() => setEditing(null)}>
                  取消
                </button>
                <button type="submit" className="um-btn primary" disabled={busy}>
                  保存
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {resetTarget && (
        <div className="um-modal-mask" role="presentation">
          <div className="um-modal" role="dialog" aria-modal="true" aria-label="重置密码">
            <div className="um-modal-head">
              <h3>重置密码</h3>
              <button
                type="button"
                className="um-icon-btn"
                onClick={() => setResetTarget(null)}
              >
                <Icon name="close" size={16} />
              </button>
            </div>
            <p className="um-modal-text">
              为 <strong>{resetTarget.nickname || resetTarget.username}</strong> 设置新密码。
            </p>
            <form onSubmit={submitReset}>
              <div className="input-group">
                <label>新密码</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={newPassword}
                  placeholder="至少 6 位"
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>
              <p className="um-modal-note">重置后，该账号已登录的设备会立即下线。</p>
              <div className="um-modal-actions">
                <button
                  type="button"
                  className="um-btn ghost"
                  onClick={() => setResetTarget(null)}
                >
                  取消
                </button>
                <button type="submit" className="um-btn primary" disabled={busy}>
                  确认重置
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="um-modal-mask" role="presentation">
          <div className="um-modal" role="dialog" aria-modal="true" aria-label="删除账号">
            <div className="um-modal-head">
              <h3>删除账号</h3>
              <button
                type="button"
                className="um-icon-btn"
                onClick={() => setDeleteTarget(null)}
              >
                <Icon name="close" size={16} />
              </button>
            </div>
            <p className="um-modal-text">
              {deleteTarget.type === 'bulk'
                ? `确定删除选中的 ${selected.length} 个账号吗？`
                : `确定删除账号 ${deleteTarget.user.username}（${deleteTarget.user.nickname}）吗？`}
            </p>
            <p className="um-modal-warn">
              好友关系、私聊、队伍与个人记录会一并清理，操作不可恢复。
            </p>
            <div className="um-modal-actions">
              <button type="button" className="um-btn ghost" onClick={() => setDeleteTarget(null)}>
                取消
              </button>
              <button type="button" className="um-btn danger" disabled={busy} onClick={confirmDelete}>
                <Icon name="trash" size={14} /> 确认删除
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default UserPanel
