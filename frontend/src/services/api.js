const API_BASE = '/api'

import { clearAuth, getSchoolId, getToken, saveSchoolId } from './authStorage.js'

// 排行榜范围参数：scope=school|province|national，province 仅省榜使用
function scopeQuery(params) {
  if (!params) return ''
  const search = new URLSearchParams()
  if (params.scope) search.set('scope', params.scope)
  if (params.province) search.set('province', params.province)
  const text = search.toString()
  return text ? `?${text}` : ''
}

// ---------- GET 短缓存：页面来回切换时直接复用最近结果，不必每次都等接口 ----------
const GET_CACHE_TTL = 20 * 1000
// 实时性要求高的接口用更短缓存（排行榜还有 Socket 推送兜底）
const SHORT_CACHE_TTL = 5 * 1000
const CACHEABLE_PATH = [
  /^\/treasures(\?|$)/,
  /^\/treasures\/landmarks(\?|$)/,
  /^\/tasks(\?|$)/,
  /^\/chapters(\?|$)/,
  /^\/activities\/active(\?|$)/,
  /^\/schools(\?|$)/,
  /^\/shop\/items(\?|$)/,
  /^\/merchants(\?|$)/,
  /^\/leaderboard(\?|$)/
]
const SHORT_CACHE_PATH = [/^\/leaderboard(\?|$)/]
// 缓存条目上限：长时间不刷新页面时也不会无限增长
const MAX_CACHE_ENTRIES = 60
const getCache = new Map()

function rememberCache(key, value) {
  getCache.set(key, { at: Date.now(), value })
  if (getCache.size <= MAX_CACHE_ENTRIES) return
  const oldest = getCache.keys().next()
  if (!oldest.done) getCache.delete(oldest.value)
}

function cacheTtlOf(endpoint) {
  if (!CACHEABLE_PATH.some((re) => re.test(endpoint))) return 0
  return SHORT_CACHE_PATH.some((re) => re.test(endpoint)) ? SHORT_CACHE_TTL : GET_CACHE_TTL
}

// 缓存按「登录态 + 校区 + 接口」隔离，切换账号或校区不会串数据
function cacheKeyOf(endpoint) {
  return `${getToken()}|${getSchoolId()}|${endpoint}`
}

function cloneData(data) {
  if (data === null || typeof data !== 'object') return data
  try {
    return structuredClone(data)
  } catch (err) {
    return JSON.parse(JSON.stringify(data))
  }
}

async function request(endpoint, options = {}) {
  const method = String(options.method || 'GET').toUpperCase()
  const ttl = method === 'GET' ? cacheTtlOf(endpoint) : 0
  const cacheKey = ttl > 0 ? cacheKeyOf(endpoint) : ''
  if (cacheKey) {
    const hit = getCache.get(cacheKey)
    if (hit && Date.now() - hit.at < ttl) return cloneData(hit.value)
  }

  const token = getToken()
  const headers = {
    'Content-Type': 'application/json',
    ...options.headers
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`
  }
  // 多校区：所有请求自动携带当前校区
  const schoolId = getSchoolId()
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
    // 会话失效统一处理：清除本地登录态并回到登录页（登录/注册页自身除外），带上原地址便于回跳
    if (response.status === 401 && token) {
      clearAuth()
      const { pathname, search } = window.location
      if (pathname !== '/login' && pathname !== '/register') {
        window.location.assign(`/login?redirect=${encodeURIComponent(pathname + search)}`)
      }
    }
    const error = new Error((data && data.error) || '请求失败')
    error.status = response.status
    error.code = data && data.code
    error.data = data
    throw error
  }

  // 写操作后清空缓存，保证下一次读取拿到最新数据
  if (method !== 'GET') getCache.clear()
  else if (cacheKey) rememberCache(cacheKey, data)

  return data
}

// 下载需要鉴权的文件（如核销明细 CSV）
async function downloadFile(endpoint, filename) {
  const token = getToken()
  const schoolId = getSchoolId()
  const headers = {}
  if (token) headers.Authorization = `Bearer ${token}`
  if (schoolId) headers['X-School-Id'] = schoolId
  const response = await fetch(`${API_BASE}${endpoint}`, { headers })
  if (!response.ok) {
    const text = await response.text()
    let message = '下载失败'
    try {
      message = JSON.parse(text).error || message
    } catch (err) {
      // 保持默认提示
    }
    throw new Error(message)
  }
  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

// 登录/注册后同步用户归属校区，减少一次上下文切换
function rememberSchool(data) {
  const id = data && data.user && data.user.schoolId
  if (id) saveSchoolId(id)
  return data
}

export const api = {
  auth: {
    login: (data) =>
      request('/auth/login', { method: 'POST', body: JSON.stringify(data) }).then(rememberSchool),
    register: (data) =>
      request('/auth/register', { method: 'POST', body: JSON.stringify(data) }).then(rememberSchool),
    logout: () => request('/auth/logout', { method: 'POST' }),
    refresh: () => request('/auth/refresh', { method: 'POST' }),
    // 忘记密码：向绑定邮箱发验证码，再用验证码换新密码
    forgotPassword: (account) =>
      request('/auth/password/forgot', { method: 'POST', body: JSON.stringify({ account }) }),
    resetPassword: (data) =>
      request('/auth/password/reset', { method: 'POST', body: JSON.stringify(data) }),
    // 个人中心绑定邮箱：先发验证码再提交校验
    sendEmailCode: (email) =>
      request('/auth/email/code', { method: 'POST', body: JSON.stringify({ email }) }),
    bindEmail: (data) =>
      request('/auth/email/bind', { method: 'POST', body: JSON.stringify(data) })
  },
  users: {
    me: () => request('/users/me'),
    achievements: () => request('/users/me/achievements'),
    streak: () => request('/users/me/streak'),
    weekly: () => request('/users/me/weekly'),
    pointsLog: () => request('/users/me/points-log'),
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
    // 按地址本地推断补齐省份，不调地理编码
    fillProvinces: () => request('/schools/fill-provinces', { method: 'POST' }),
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
      request(`/schools/${id}/invite-code/reset`, { method: 'POST' }),
    // 由高校名录一键创建正式校区（仅超级管理员）
    fromUniversity: (id) => request(`/schools/from-university/${id}`, { method: 'POST' })
  },
  universities: {
    // 名校录规模：总高校数与已开通校区数，用于首页页脚的数据脚注
    stats: () => request('/universities/stats'),
    search: (params = {}) => {
      const query = []
      if (params.q) query.push(`q=${encodeURIComponent(params.q)}`)
      if (params.province) query.push(`province=${encodeURIComponent(params.province)}`)
      if (params.level) query.push(`level=${encodeURIComponent(params.level)}`)
      if (params.limit) query.push(`limit=${params.limit}`)
      if (params.offset) query.push(`offset=${params.offset}`)
      return request(`/universities${query.length ? `?${query.join('&')}` : ''}`)
    },
    nearest: ({ lat, lng, maxKm }) => {
      const query = [`lat=${lat}`, `lng=${lng}`]
      if (maxKm) query.push(`maxKm=${maxKm}`)
      return request(`/universities/nearest?${query.join('&')}`)
    },
    stats: () => request('/universities/stats')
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
  adminUsers: {
    list: ({ keyword = '', role = 'all', schoolId = '', page = 1, pageSize = 20 } = {}) => {
      const params = new URLSearchParams({
        keyword,
        role,
        page: String(page),
        pageSize: String(pageSize)
      })
      if (schoolId) params.set('schoolId', schoolId)
      return request(`/admin/users?${params.toString()}`)
    },
    update: (id, data) =>
      request(`/admin/users/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    resetPassword: (id, password) =>
      request(`/admin/users/${id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ password })
      }),
    remove: (id) => request(`/admin/users/${id}`, { method: 'DELETE' }),
    bulkRemove: (ids) =>
      request('/admin/users/bulk-delete', {
        method: 'POST',
        body: JSON.stringify({ ids })
      })
  },
  activities: {
    active: () => request('/activities/active'),
    list: () => request('/activities'),
    create: (data) => request('/activities', { method: 'POST', body: JSON.stringify(data) }),
    update: (id, data) => request(`/activities/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    delete: (id) => request(`/activities/${id}`, { method: 'DELETE' }),
    checkin: (id) => request(`/activities/${id}/checkin`, { method: 'POST' }),
    result: (id) => request(`/activities/${id}/result`),
    treasures: (id) => request(`/activities/${id}/treasures`),
    // 我的限时积分余额（活动结束后自动失效）
    myPoints: (id) => request(`/activities/${id}/my-points`),
    // 活动限时积分排行榜（累计获得，兑换消耗不影响名次）
    leaderboard: (id) => request(`/activities/${id}/leaderboard`)
  },
  journey: {
    get: () => request('/journey/jxau-first-stop'),
    answer: (stationId, stepId, answer) =>
      request('/journey/jxau-first-stop/answer', {
        method: 'POST',
        body: JSON.stringify({ stationId, stepId, answer })
      }),
    hint: (stationId, stepId, level, mode) =>
      request('/journey/jxau-first-stop/hint', {
        method: 'POST',
        body: JSON.stringify({ stationId, stepId, level, mode })
      })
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
    items: (category) =>
      request(`/shop/items${category ? `?category=${encodeURIComponent(category)}` : ''}`),
    redeem: (itemId, coords) =>
      request('/shop/redeem', {
        method: 'POST',
        body: JSON.stringify({
          itemId,
          lat: coords && coords.lat,
          lng: coords && coords.lng
        })
      }),
    myRedemptions: () => request('/shop/redemptions'),
    adminRedemptions: (params = {}) => {
      const query = new URLSearchParams()
      if (params.status) query.set('status', params.status)
      if (params.keyword) query.set('keyword', params.keyword)
      const qs = query.toString()
      return request(`/shop/redemptions/admin${qs ? `?${qs}` : ''}`)
    },
    verifyRedemption: (code) =>
      request('/shop/redemptions/verify', {
        method: 'POST',
        body: JSON.stringify({ code })
      }),
    adminStats: (days = 7) => request(`/shop/admin/stats?days=${days}`),
    exportRedemptions: (days = 30) =>
      downloadFile(`/shop/redemptions/admin/export?days=${days}`, `redemptions-${days}d.csv`),
    adminItems: () => request('/shop/items/admin'),
    createItem: (data) => request('/shop/items', { method: 'POST', body: JSON.stringify(data) }),
    updateItem: (id, data) =>
      request(`/shop/items/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    deleteItem: (id) => request(`/shop/items/${id}`, { method: 'DELETE' }),
    fulfill: (id) => request(`/shop/redemptions/${id}/fulfill`, { method: 'POST' }),
    reject: (id) => request(`/shop/redemptions/${id}/reject`, { method: 'POST' })
  },
  skins: {
    // 皮肤目录：带「已拥有 / 使用中」标记，随登录态变化，不做短缓存
    list: () => request('/skins'),
    unlock: (id) => request(`/skins/${id}/unlock`, { method: 'POST' }),
    apply: (id) => request(`/skins/${id}/apply`, { method: 'POST' })
  },
  merchants: {
    list: () => request('/merchants'),
    get: (id) => request(`/merchants/${id}`),
    click: (id) => request(`/merchants/${id}/click`, { method: 'POST' }),
    adminList: () => request('/merchants/admin'),
    create: (data) => request('/merchants/admin', { method: 'POST', body: JSON.stringify(data) }),
    update: (id, data) =>
      request(`/merchants/admin/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    remove: (id) => request(`/merchants/admin/${id}`, { method: 'DELETE' })
  },
  teams: {
    current: (activityId) => request(`/teams/current?activityId=${activityId}`),
    create: (data) => request('/teams', { method: 'POST', body: JSON.stringify(data) }),
    join: (code) => request('/teams/join', { method: 'POST', body: JSON.stringify({ code }) }),
    leave: (teamId) => request('/teams/leave', { method: 'POST', body: JSON.stringify({ teamId }) }),
    reportLocation: (teamId, payload) =>
      request(`/teams/${teamId}/location`, { method: 'POST', body: JSON.stringify(payload) }),
    locations: (teamId) => request(`/teams/${teamId}/locations`)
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
    // 不传参数时仍请求原地址，保持首页「本周榜单」等旧调用不变
    list: (params) => request(`/leaderboard${scopeQuery(params)}`),
    rank: (params) => request(`/leaderboard/rank${scopeQuery(params)}`)
  },
  notifications: {
    list: () => request('/notifications'),
    read: (id) => request(`/notifications/${id}/read`, { method: 'POST' }),
    readAll: () => request('/notifications/read-all', { method: 'POST' }),
    adminList: () => request('/notifications/admin'),
    create: (data) => request('/notifications', { method: 'POST', body: JSON.stringify(data) }),
    remove: (id) => request(`/notifications/${id}`, { method: 'DELETE' })
  },
  friends: {
    list: () => request('/friends'),
    requests: () => request('/friends/requests'),
    suggestions: () => request('/friends/suggestions'),
    search: (q) => request(`/friends/search?q=${encodeURIComponent(q)}`),
    profile: (userId) => request(`/friends/users/${userId}`),
    request: (userId) =>
      request('/friends/requests', { method: 'POST', body: JSON.stringify({ userId }) }),
    accept: (id) => request(`/friends/requests/${id}/accept`, { method: 'POST' }),
    reject: (id) => request(`/friends/requests/${id}/reject`, { method: 'POST' }),
    remove: (friendId) => request(`/friends/${friendId}`, { method: 'DELETE' })
  },
  memories: {
    list: (treasureId) => request(`/memories?treasureId=${encodeURIComponent(treasureId)}`),
    create: (data) => request('/memories', { method: 'POST', body: JSON.stringify(data) }),
    remove: (id) => request(`/memories/${id}`, { method: 'DELETE' })
  },
  chat: {
    conversations: () => request('/chat/conversations'),
    group: () => request('/chat/group'),
    direct: (userId) =>
      request('/chat/direct', { method: 'POST', body: JSON.stringify({ userId }) }),
    createGroup: (name, memberIds) =>
      request('/chat/groups', {
        method: 'POST',
        body: JSON.stringify({ name, memberIds })
      }),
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

// 兼容部分页面使用默认导入（与具名导出指向同一实例）
export default api
