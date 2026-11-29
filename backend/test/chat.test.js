const test = require('node:test');
const assert = require('node:assert/strict');

const { canAccess } = require('../src/services/chat');

test('聊天权限：私聊仅参与者可访问', () => {
  const conversation = {
    schoolId: 'school1',
    type: 'direct',
    participants: ['u1', 'u2']
  };
  assert.equal(canAccess(conversation, 'u1', 'school1'), true);
  assert.equal(canAccess(conversation, 'u2', 'school1'), true);
  assert.equal(canAccess(conversation, 'u3', 'school1'), false);
});

test('聊天权限：校区广场同校可访问、跨校拒绝，自建群仅成员可见', () => {
  const plaza = { schoolId: 'school1', type: 'group', key: 'group:main', participants: [] };
  assert.equal(canAccess(plaza, 'u9', 'school1'), true);
  assert.equal(canAccess(plaza, 'u9', 'school2'), false);
  assert.equal(canAccess(null, 'u9', 'school1'), false);

  const custom = { schoolId: 'school1', type: 'group', key: 'group:custom', participants: ['u1'] };
  assert.equal(canAccess(custom, 'u1', 'school1'), true);
  assert.equal(canAccess(custom, 'u9', 'school1'), false);
});
