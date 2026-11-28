// 角色判断：superadmin 可跨校区，admin 只能管理自己绑定的校区
export function isSuperAdmin(user) {
  if (!user) return false
  if (user.role === 'superadmin') return true
  if (user.role === 'admin') return false
  if (user.username === 'admin') return true
  return user.isAdmin === true && !user.schoolId
}

export function isAdminUser(user) {
  if (!user) return false
  if (user.role === 'admin' || user.role === 'superadmin') return true
  return user.isAdmin === true || user.username === 'admin'
}
