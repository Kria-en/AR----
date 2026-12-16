const test = require('node:test');
const assert = require('node:assert/strict');
const { isActivityLive } = require('../src/services/activityPoints');

const base = {
  isActive: true,
  startAt: new Date('2026-12-17T01:00:00.000Z'),
  endAt: new Date('2026-12-17T09:00:00.000Z')
};

test('活动时间窗内为进行中', () => {
  assert.equal(isActivityLive(base, new Date('2026-12-17T03:00:00.000Z')), true);
});

test('活动开始前与结束后都不可用', () => {
  assert.equal(isActivityLive(base, new Date('2026-12-17T00:59:00.000Z')), false);
  assert.equal(isActivityLive(base, new Date('2026-12-17T09:01:00.000Z')), false);
});

test('停用的活动即使时间窗内也不可用', () => {
  assert.equal(isActivityLive({ ...base, isActive: false }, new Date('2026-12-17T03:00:00.000Z')), false);
});

test('活动不存在时不可用', () => {
  assert.equal(isActivityLive(null), false);
});
