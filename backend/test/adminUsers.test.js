const test = require('node:test');
const assert = require('node:assert/strict');

const {
  buildUserScope,
  canManageUser,
  profilePatch,
  passwordError,
  parsePage,
  parsePageSize
} = require('../src/services/adminUsers');

const SCHOOL_A = '507f1f77bcf86cd799439011';
const SCHOOL_B = '507f1f77bcf86cd799439012';
const USER_A = '507f1f77bcf86cd799439021';
const USER_B = '507f1f77bcf86cd799439022';

const schoolAdmin = { _id: 'admin-a', role: 'admin', schoolId: SCHOOL_A };
const superAdmin = { _id: 'super-a', role: 'superadmin' };

test('范围：校区管理员被强制锁定在本校区普通用户', () => {
  const { filter } = buildUserScope(schoolAdmin, {
    role: 'admin',
    schoolId: SCHOOL_B,
    keyword: '测试'
  });
  assert.equal(String(filter.schoolId), SCHOOL_A);
  assert.equal(filter.role, 'user');
  assert.equal(filter.$or.length, 3);
});

test('范围：超级管理员可按校区/角色筛选，并始终排除超级管理员', () => {
  const all = buildUserScope(superAdmin, { schoolId: 'all' });
  assert.equal(all.filter.schoolId, undefined);
  assert.deepEqual(all.filter.role, { $ne: 'superadmin' });

  const bySchool = buildUserScope(superAdmin, { schoolId: SCHOOL_B, role: 'admin' });
  assert.equal(String(bySchool.filter.schoolId), SCHOOL_B);
  assert.equal(bySchool.filter.role, 'admin');

  const invalid = buildUserScope(superAdmin, { schoolId: 'not-an-id' });
  assert.equal(invalid.error, 'INVALID_SCHOOL');
});

test('范围：关键词按字面量转义，不会被当作正则', () => {
  const { filter } = buildUserScope(superAdmin, { keyword: 'a+b' });
  const regex = filter.$or[0].username;
  assert.equal(regex.test('a+b'), true);
  assert.equal(regex.test('aab'), false);
});

test('权限：校区管理员不能跨校区或管理管理员', () => {
  const normalUser = { _id: USER_A, role: 'user', schoolId: SCHOOL_A };
  const otherSchoolUser = { _id: USER_B, role: 'user', schoolId: SCHOOL_B };
  const peerAdmin = { _id: USER_B, role: 'admin', schoolId: SCHOOL_A };
  const targetSuper = { _id: USER_B, role: 'superadmin', schoolId: SCHOOL_A };

  assert.equal(canManageUser(schoolAdmin, normalUser).ok, true);
  assert.equal(canManageUser(schoolAdmin, otherSchoolUser).code, 'SCHOOL_FORBIDDEN');
  assert.equal(canManageUser(schoolAdmin, peerAdmin).code, 'ROLE_FORBIDDEN');
  assert.equal(canManageUser(schoolAdmin, targetSuper).code, 'SUPERADMIN_FORBIDDEN');
  assert.equal(canManageUser(schoolAdmin, schoolAdmin).code, 'SELF_FORBIDDEN');
  assert.equal(canManageUser(schoolAdmin, null).code, 'NOT_FOUND');
});

test('权限：超级管理员可管理其他校区的普通用户与校区管理员', () => {
  assert.equal(canManageUser(superAdmin, { _id: USER_A, role: 'user', schoolId: SCHOOL_B }).ok, true);
  assert.equal(canManageUser(superAdmin, { _id: USER_A, role: 'admin', schoolId: SCHOOL_B }).ok, true);
  assert.equal(
    canManageUser(superAdmin, { _id: USER_A, role: 'superadmin', schoolId: SCHOOL_A }).code,
    'SUPERADMIN_FORBIDDEN'
  );
});

test('校验：资料更新只接受合法字段，空更新被拒绝', () => {
  const valid = profilePatch({
    username: '  new_name  ',
    nickname: ' 新昵称 ',
    studentId: ' 20260001 '
  });
  assert.equal(valid.error, undefined);
  assert.deepEqual(valid.patch, {
    username: 'new_name',
    nickname: '新昵称',
    studentId: '20260001'
  });

  assert.equal(profilePatch({ nickname: '   ' }).error, 'INVALID_NICKNAME');
  assert.equal(profilePatch({ username: 'ab' }).error, 'INVALID_USERNAME');
  assert.equal(profilePatch({ studentId: 'x'.repeat(33) }).error, 'INVALID_STUDENT_ID');
  assert.equal(profilePatch({ password: '123' }).error, 'WEAK_PASSWORD');
  assert.equal(profilePatch({}).error, 'EMPTY_UPDATE');
  assert.equal(passwordError('12345'), 'WEAK_PASSWORD');
  assert.equal(passwordError('123456'), '');
});

test('分页参数做了下限与上限保护', () => {
  assert.equal(parsePage('0'), 1);
  assert.equal(parsePage('3'), 3);
  assert.equal(parsePage('abc'), 1);
  assert.equal(parsePageSize('500'), 100);
  assert.equal(parsePageSize('10'), 10);
  assert.equal(parsePageSize('-1'), 20);
});
