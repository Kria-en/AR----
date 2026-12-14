// 需要登录态的 CSV 下载：带 Authorization 与当前校区，触发浏览器下载
import { getSchoolId, getToken } from '../services/authStorage'

export async function downloadFromApi(path, filename) {
  const headers = {}
  const token = getToken()
  const schoolId = getSchoolId()
  if (token) headers.Authorization = `Bearer ${token}`
  if (schoolId) headers['X-School-Id'] = schoolId

  const response = await fetch(`/api${path}`, { headers })
  if (!response.ok) {
    let message = '导出失败'
    try {
      const data = await response.json()
      message = data.error || message
    } catch (err) {
      // 非 JSON 响应保持默认提示
    }
    throw new Error(message)
  }

  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}
