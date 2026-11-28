const API_BASE = '/api'

async function request(endpoint, options = {}) {
  const token = localStorage.getItem('token')
  const headers = {
    'Content-Type': 'application/json',
    ...options.headers
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`
  }
  // 多校区：所有请求自动携带当前校区
  const schoolId = localStorage.getItem('schoolId')
  if (schoolId) {
    headers['X-School-Id'] = schoolId
  }

  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers
  })

  const text = await response.text()
  let data = null
  if (text) {
    try {
      data = JSON.parse(text)
    } catch (err) {
      data = { error: text }
    }
  }

  if (!response.ok) {
    const error = new Error((data && data.error) || '请求失败')
    error.status = response.status
    error.code = data && data.code
    error.data = data
    throw error
  }
  return data
}

// 登录/注册后同步用户归属校区，减少一次上下文切换
function rememberSchool(data) {
  const id = data && data.user && data.user.schoolId
  if (id) localStorage.setItem('schoolId', String(id))
  return data
}

export const api = {
  auth: {
    login: (data) =>
      request('/auth/login', { method: 'POST', body: JSON.stringify(data) }).then(rememberSchool),
    register: (data) =>
      request('/auth/register', { method: 'POST', body: JSON.stringify(data) }).then(rememberSchool)
  },
  users: {
    me: () => request('/users/me'),
    achievements: () => request('/users/me/achievements'),
    updateProfile: (data) => request('/users/profile', { method: 'PUT', body: JSON.stringify(data) }),
    updateSchool: (schoolId) =>
      request('/users/me/school', { method: 'PUT', body: JSON.stringify({ schoolId }) }),
    getFriends: () => request('/users/friends'),
    addFriend: (friendId) => request(`/users/friends/${friendId}`, { method: 'POST' })
  },
  treasures: {
    list: () => request('/treasures'),
    landmarks: () => request('/treasures/landmarks'),
    get: (id) => request(`/treasures/${id}`),
    unlock: (id, coords) =>
      request(`/treasures/${id}/unlock`, { method: 'POST', body: JSON.stringify(coords || {}) }),
    create: (data) => request('/treasures', { method: 'POST', body: JSON.stringify(data) }),
    update: (id, data) => request(`/treasures/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    delete: (id) => request(`/treasures/${id}`, { method: 'DELETE' })
  },
  tasks: {
    list: (treasureId) => (treasureId ? request(`/tasks/treasure/${treasureId}`) : request('/tasks')),
    answer: (id, answer) => request(`/tasks/${id}/answer`, { method: 'POST', body: JSON.stringify({ answer }) }),
    create: (data) => request('/tasks', { method: 'POST', body: JSON.stringify(data) }),
    update: (id, data) => request(`/tasks/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    delete: (id) => request(`/tasks/${id}`, { method: 'DELETE' })
  },
  schools: {
    list: (params) => request(`/schools${params && params.all ? '?all=1' : ''}`),
    get: (id) => request(`/schools/${id}`),
    create: (data) => request('/schools', { method: 'POST', body: JSON.stringify(data) }),
    update: (id, data) => request(`/schools/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    deactivate: (id) => request(`/schools/${id}`, { method: 'DELETE' })
  },
  activities: {
    active: () => request('/activities/active'),
    list: () => request('/activities'),
    create: (data) => request('/activities', { method: 'POST', body: JSON.stringify(data) }),
    update: (id, data) => request(`/activities/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    delete: (id) => request(`/activities/${id}`, { method: 'DELETE' })
  },
  admin: {
    stats: (days = 7, schoolId) =>
      request(`/admin/stats?days=${days}${schoolId ? `&schoolId=${schoolId}` : ''}`),
    importPreview: (payload) =>
      request('/admin/import/preview', { method: 'POST', body: JSON.stringify(payload) }),
    importContent: (payload) =>
      request('/admin/import', { method: 'POST', body: JSON.stringify(payload) }),
    copyContent: (sourceId, targetSchoolId) =>
      request(`/admin/schools/${sourceId}/copy-content`, {
        method: 'POST',
        body: JSON.stringify({ targetSchoolId })
      })
  },
  leaderboard: {
    list: () => request('/leaderboard'),
    rank: () => request('/leaderboard/rank')
  },
  ai: {
    status: () => request('/ai/status'),
    generate: (treasureId) =>
      request('/ai/generate', { method: 'POST', body: JSON.stringify({ treasureId }) }),
    apply: (treasureId, draft) =>
      request('/ai/apply', { method: 'POST', body: JSON.stringify({ treasureId, draft }) }),
    guide: ({ treasureId, question, history }) =>
      request('/ai/guide', { method: 'POST', body: JSON.stringify({ treasureId, question, history }) }),
    identify: ({ image, candidates }) =>
      request('/ai/identify', { method: 'POST', body: JSON.stringify({ image, candidates }) })
  }
}
