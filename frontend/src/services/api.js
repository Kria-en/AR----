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

export const api = {
  auth: {
    login: (data) => request('/auth/login', { method: 'POST', body: JSON.stringify(data) }),
    register: (data) => request('/auth/register', { method: 'POST', body: JSON.stringify(data) })
  },
  users: {
    me: () => request('/users/me'),
    achievements: () => request('/users/me/achievements'),
    updateProfile: (data) => request('/users/profile', { method: 'PUT', body: JSON.stringify(data) }),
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
  campus: {
    getConfig: () => request('/campus/config'),
    updateConfig: (data) =>
      request('/campus/config', { method: 'PUT', body: JSON.stringify(data) })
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
