// 登录态按浏览器标签页隔离：
// 写入时同时存 sessionStorage（当前标签）与 localStorage（新标签兜底），
// 读取时优先 sessionStorage，避免多个标签登录不同账号后互相覆盖。
const TOKEN_KEY = 'token'
const USER_KEY = 'user'
const SCHOOL_KEY = 'schoolId'

export function getToken() {
  return sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY) || ''
}

export function saveToken(token) {
  if (!token) return
  sessionStorage.setItem(TOKEN_KEY, token)
  localStorage.setItem(TOKEN_KEY, token)
}

export function saveUser(user) {
  if (!user) return
  const raw = JSON.stringify(user)
  sessionStorage.setItem(USER_KEY, raw)
  localStorage.setItem(USER_KEY, raw)
}

export function getSchoolId() {
  return sessionStorage.getItem(SCHOOL_KEY) || localStorage.getItem(SCHOOL_KEY) || ''
}

export function saveSchoolId(id) {
  if (!id) return
  const value = String(id)
  sessionStorage.setItem(SCHOOL_KEY, value)
  localStorage.setItem(SCHOOL_KEY, value)
}

export function clearSchoolId() {
  sessionStorage.removeItem(SCHOOL_KEY)
  localStorage.removeItem(SCHOOL_KEY)
}

// 退出登录：清掉本标签与兜底存储，其他标签仍保留各自会话
// 当前浏览校区属于浏览偏好而非登录凭据，必须保留：清掉后请求会丢失 X-School-Id，
// 后端回落到默认校区，出现「顶部显示 A 校、内容却是 B 校」的串台
export function clearAuth() {
  sessionStorage.removeItem(TOKEN_KEY)
  sessionStorage.removeItem(USER_KEY)
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(USER_KEY)
}
