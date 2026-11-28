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

test('聊天权限：群聊同校区可访问，跨校区拒绝', () => {
  const group = { schoolId: 'school1', type: 'group', participants: [] };
  assert.equal(canAccess(group, 'u9', 'school1'), true);
  assert.equal(canAccess(group, 'u9', 'school2'), false);
  assert.equal(canAccess(null, 'u9', 'school1'), false);
});
