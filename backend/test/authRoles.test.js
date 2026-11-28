const test = require('node:test');
const assert = require('node:assert/strict');

const { isAdminUser, isSuperAdmin, isSchoolAdmin } = require('../src/middleware/auth');

test('校区管理员只管理自己的校区', () => {
  const user = { role: 'admin', isAdmin: true, schoolId: 'school-a' };
  assert.equal(isAdminUser(user), true);
  assert.equal(isSuperAdmin(user), false);
  assert.equal(isSchoolAdmin(user), true);
});

test('超级管理员可跨校区', () => {
  const user = { role: 'superadmin', isAdmin: true, schoolId: null };
  assert.equal(isAdminUser(user), true);
  assert.equal(isSuperAdmin(user), true);
  assert.equal(isSchoolAdmin(user), false);
});

test('兼容旧数据：admin 用户名或 isAdmin 视为超级管理员', () => {
  assert.equal(isSuperAdmin({ username: 'admin', isAdmin: false }), true);
  assert.equal(isSuperAdmin({ username: 'someone', isAdmin: true }), true);
  assert.equal(isSuperAdmin({ username: 'someone', isAdmin: true, schoolId: 'school-a' }), true);
});

test('普通用户没有任何管理权限', () => {
  const user = { username: 'demo', isAdmin: false };
  assert.equal(isAdminUser(user), false);
  assert.equal(isSuperAdmin(user), false);
  assert.equal(isSchoolAdmin(user), false);
});
