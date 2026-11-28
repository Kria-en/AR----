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
    // 会话失效统一处理：清除本地登录态并回到登录页（登录接口本身除外）
    if (response.status === 401 && token) {
      localStorage.removeItem('token')
      localStorage.removeItem('user')
      localStorage.removeItem('schoolId')
      if (window.location.pathname !== '/login') window.location.assign('/login')
    }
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
      request('/auth/register', { method: 'POST', body: JSON.stringify(data) }).then(rememberSchool),
    logout: () => request('/auth/logout', { method: 'POST' }),
    refresh: () => request('/auth/refresh', { method: 'POST' })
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
    list: (params = {}) => {
      const query = []
      if (params.all) query.push('all=1')
      if (params.withAdmins) query.push('withAdmins=1')
      return request(`/schools${query.length ? `?${query.join('&')}` : ''}`)
    },
    get: (id) => request(`/schools/${id}`),
    create: (data) => request('/schools', { method: 'POST', body: JSON.stringify(data) }),
    import: (rows) =>
      request('/schools/import', { method: 'POST', body: JSON.stringify({ rows }) }),
    update: (id, data) => request(`/schools/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    deactivate: (id) => request(`/schools/${id}`, { method: 'DELETE' }),
    remove: (id, force = false) =>
      request(`/schools/${id}${force ? '?force=1' : ''}`, { method: 'DELETE' }),
    getAdmin: (id) => request(`/schools/${id}/admin`),
    setAdmin: (id, data) =>
      request(`/schools/${id}/admin`, { method: 'PUT', body: JSON.stringify(data) }),
    apply: (data) => request('/schools/apply', { method: 'POST', body: JSON.stringify(data) }),
    applications: (status) =>
      request(`/schools/applications${status ? `?status=${status}` : ''}`),
    approveApplication: (id) =>
      request(`/schools/applications/${id}/approve`, { method: 'POST' }),
    rejectApplication: (id, reviewNote) =>
      request(`/schools/applications/${id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reviewNote })
      }),
    resetInviteCode: (id) =>
      request(`/schools/${id}/invite-code/reset`, { method: 'POST' })
  },
  system: {
    getMapKey: () => request('/system/map-key'),
    saveMapKey: (data) =>
      request('/system/map-key', { method: 'PUT', body: JSON.stringify(data) }),
    geocode: (address) =>
      request('/system/geocode', { method: 'POST', body: JSON.stringify({ address }) })
  },
  admins: {
    list: () => request('/admins'),
    create: (data) => request('/admins', { method: 'POST', body: JSON.stringify(data) }),
    update: (id, data) =>
      request(`/admins/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    remove: (id) => request(`/admins/${id}`, { method: 'DELETE' })
  },
  activities: {
    active: () => request('/activities/active'),
    list: () => request('/activities'),
    create: (data) => request('/activities', { method: 'POST', body: JSON.stringify(data) }),
    update: (id, data) => request(`/activities/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    delete: (id) => request(`/activities/${id}`, { method: 'DELETE' }),
    checkin: (id) => request(`/activities/${id}/checkin`, { method: 'POST' }),
    result: (id) => request(`/activities/${id}/result`)
  },
  chapters: {
    list: () => request('/chapters'),
    manage: () => request('/chapters/manage'),
    create: (data) => request('/chapters', { method: 'POST', body: JSON.stringify(data) }),
    update: (id, data) =>
      request(`/chapters/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    remove: (id) => request(`/chapters/${id}`, { method: 'DELETE' })
  },
  shop: {
    items: () => request('/shop/items'),
    redeem: (itemId) =>
      request('/shop/redeem', { method: 'POST', body: JSON.stringify({ itemId }) }),
    myRedemptions: () => request('/shop/redemptions'),
    adminRedemptions: () => request('/shop/redemptions/admin'),
    adminItems: () => request('/shop/items/admin'),
    createItem: (data) => request('/shop/items', { method: 'POST', body: JSON.stringify(data) }),
    updateItem: (id, data) =>
      request(`/shop/items/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    deleteItem: (id) => request(`/shop/items/${id}`, { method: 'DELETE' }),
    fulfill: (id) => request(`/shop/redemptions/${id}/fulfill`, { method: 'POST' }),
    reject: (id) => request(`/shop/redemptions/${id}/reject`, { method: 'POST' })
  },
  teams: {
    current: (activityId) => request(`/teams/current?activityId=${activityId}`),
    create: (data) => request('/teams', { method: 'POST', body: JSON.stringify(data) }),
    join: (code) => request('/teams/join', { method: 'POST', body: JSON.stringify({ code }) }),
    leave: (teamId) => request('/teams/leave', { method: 'POST', body: JSON.stringify({ teamId }) })
  },
  admin: {
    stats: (days = 7, schoolId) =>
      request(`/admin/stats?days=${days}${schoolId ? `&schoolId=${schoolId}` : ''}`),
    audit: (days = 7, schoolId) =>
      request(`/admin/audit?days=${days}${schoolId ? `&schoolId=${schoolId}` : ''}`),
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
  notifications: {
    list: () => request('/notifications'),
    read: (id) => request(`/notifications/${id}/read`, { method: 'POST' }),
    readAll: () => request('/notifications/read-all', { method: 'POST' }),
    adminList: () => request('/notifications/admin'),
    create: (data) => request('/notifications', { method: 'POST', body: JSON.stringify(data) }),
    remove: (id) => request(`/notifications/${id}`, { method: 'DELETE' })
  },
  chat: {
    conversations: () => request('/chat/conversations'),
    group: () => request('/chat/group'),
    direct: (userId) =>
      request('/chat/direct', { method: 'POST', body: JSON.stringify({ userId }) }),
    contacts: () => request('/chat/contacts'),
    messages: (id, before) =>
      request(`/chat/conversations/${id}/messages${before ? `?before=${encodeURIComponent(before)}` : ''}`),
    read: (id) => request(`/chat/conversations/${id}/read`, { method: 'POST' }),
    send: (id, content) =>
      request(`/chat/conversations/${id}/messages`, {
        method: 'POST',
        body: JSON.stringify({ content })
      })
  },
  ai: {
    status: () => request('/ai/status'),
    generate: (treasureId) =>
      request('/ai/generate', { method: 'POST', body: JSON.stringify({ treasureId }) }),
    apply: (treasureId, draft) =>
      request('/ai/apply', { method: 'POST', body: JSON.stringify({ treasureId, draft }) }),
    guide: ({ treasureId, question, history }) =>
      request('/ai/guide', { method: 'POST', body: JSON.stringify({ treasureId, question, history }) }),
    generateSchool: (overwrite) =>
      request('/ai/generate-school', {
        method: 'POST',
        body: JSON.stringify({ overwrite: Boolean(overwrite) })
      }),
    identify: ({ image, candidates }) =>
      request('/ai/identify', { method: 'POST', body: JSON.stringify({ image, candidates }) })
  }
}
