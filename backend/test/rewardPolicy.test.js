const test = require('node:test');
const assert = require('node:assert/strict');
const {
  visitorTreasureReward,
  visitorBlockedReward,
  canAwardInvite,
  isTreasureRewardableForVisitor
} = require('../src/services/rewardPolicy');

const treasureWithLocation = {
  requireLocation: true,
  location: { lat: 28.68, lng: 115.86 }
};
const treasureWithoutLocation = { requireLocation: false, location: null };
const treasureMissingCoords = { requireLocation: true, location: {} };

const visitorReq = { isVisitor: true };
const localReq = { isVisitor: false };

test('本校用户解锁宝藏正常得分', () => {
  assert.equal(visitorTreasureReward(localReq, treasureWithoutLocation, 20), 20);
});

test('访客实地解锁（开启定位且有坐标）同样得分', () => {
  assert.equal(isTreasureRewardableForVisitor(treasureWithLocation), true);
  assert.equal(visitorTreasureReward(visitorReq, treasureWithLocation, 20), 20);
});

test('访客解锁未配置定位的宝藏只发徽章不给分', () => {
  assert.equal(visitorTreasureReward(visitorReq, treasureWithoutLocation, 20), 0);
  assert.equal(visitorTreasureReward(visitorReq, treasureMissingCoords, 20), 0);
});

test('答题与签到：访客一律 0 分，本校保持原分', () => {
  assert.equal(visitorBlockedReward(visitorReq, 10), 0);
  assert.equal(visitorBlockedReward(localReq, 10), 10);
});

test('邀请积分仅同校区发放', () => {
  assert.equal(canAwardInvite({ schoolId: 'a' }, { schoolId: 'a' }), true);
  assert.equal(canAwardInvite({ schoolId: 'a' }, { schoolId: 'b' }), false);
  assert.equal(canAwardInvite({ schoolId: 'a' }, {}), false);
  assert.equal(canAwardInvite(null, { schoolId: 'a' }), false);
});
