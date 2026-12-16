// 邮箱校验（前端统一入口）：与后端一致，缺失或格式错误返回空串
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export function normalizeEmail(value) {
  const email = String(value || '').trim().toLowerCase()
  if (!email || email.length > 128 || !EMAIL_PATTERN.test(email)) return ''
  return email
}

export function isEmail(value) {
  return normalizeEmail(value) !== ''
}
