const test = require('node:test');
const assert = require('node:assert/strict');

const {
  normalizeShopItem,
  checkRedeemEligibility,
  checkCampusLocation,
  generateRedemptionCode,
  formatRedemptionCode,
  normalizeRedemptionCode,
  isCodeExpired
} = require('../src/services/shop');

test('商品参数：合法数据清洗通过', () => {
  const result = normalizeShopItem({
    name: ' 定制徽章 ',
    description: '校园限定',
    cost: '120',
    stock: '5',
    limitPerUser: '1'
  });
  assert.equal(result.ok, true);
  assert.equal(result.value.name, '定制徽章');
  assert.equal(result.value.cost, 120);
  assert.equal(result.value.stock, 5);
  assert.equal(result.value.limitPerUser, 1);
  assert.equal(result.value.isActive, true);
});

test('商品参数：名称/积分/库存/限兑非法时拒绝', () => {
  assert.equal(normalizeShopItem({ name: '', cost: 10, stock: 1 }).ok, false);
  assert.equal(normalizeShopItem({ name: 'x', cost: 0, stock: 1 }).ok, false);
  assert.equal(normalizeShopItem({ name: 'x', cost: 10, stock: -1 }).ok, false);
  assert.equal(normalizeShopItem({ name: 'x', cost: 10, stock: 1.5 }).ok, false);
  assert.equal(normalizeShopItem({ name: 'x', cost: 10, stock: 1, limitPerUser: 100 }).ok, false);
});

test('兑换资格：库存、限兑与积分三条分支', () => {
  const base = { isActive: true, cost: 100, stock: 1, limitPerUser: 0 };
  assert.equal(checkRedeemEligibility({ item: base, points: 100, redeemedCount: 0 }), null);
  assert.equal(
    checkRedeemEligibility({ item: { ...base, stock: 0 }, points: 999, redeemedCount: 0 }).code,
    'OUT_OF_STOCK'
  );
  assert.equal(
    checkRedeemEligibility({
      item: { ...base, limitPerUser: 1 },
      points: 999,
      redeemedCount: 1
    }).code,
    'LIMIT_REACHED'
  );
  assert.equal(
    checkRedeemEligibility({ item: base, points: 99, redeemedCount: 0 }).code,
    'INSUFFICIENT_POINTS'
  );
  assert.equal(
    checkRedeemEligibility({ item: { ...base, isActive: false }, points: 999, redeemedCount: 0 }).code,
    'NOT_FOUND'
  );
});

test('兑换定位：位于校区范围内放行，未定位或超出范围拦下', () => {
  const school = { center: { lat: 28.6828, lng: 115.8589 } };
  // 校区中心可直接兑换
  assert.equal(checkCampusLocation({ school, coords: { lat: 28.6828, lng: 115.8589 } }), null);
  // 校区未配置中心坐标时不拦截
  assert.equal(checkCampusLocation({ school: { center: {} }, coords: {} }), null);
  assert.equal(
    checkCampusLocation({
      school: { center: { lat: 39.908823, lng: 116.39747 } },
      coords: { lat: 28.6828, lng: 115.8589 }
    }),
    null
  );
  // 未定位：空对象、null 都算未定位
  assert.equal(checkCampusLocation({ school, coords: {} }).code, 'LOCATION_REQUIRED');
  assert.equal(
    checkCampusLocation({ school, coords: { lat: null, lng: null } }).code,
    'LOCATION_REQUIRED'
  );
  // 约 2 公里外：默认半径内可兑换，半径调小时拦下
  const nearby = { lat: 28.7008, lng: 115.8589 };
  assert.equal(checkCampusLocation({ school, coords: nearby }), null);
  assert.equal(checkCampusLocation({ school, coords: nearby, radius: 500 }).code, 'OUT_OF_CAMPUS');
  // 异地城市：提示里带距离
  const far = checkCampusLocation({ school, coords: { lat: 39.9088, lng: 116.3975 } });
  assert.equal(far.code, 'OUT_OF_CAMPUS');
  assert.match(far.message, /公里/);
});

test('兑换码：8 位且不含易混淆字符', () => {
  for (let i = 0; i < 50; i += 1) {
    const code = generateRedemptionCode();
    assert.equal(code.length, 8);
    assert.match(code, /^[0-9A-HJKMNP-TV-Z]{8}$/);
  }
});

test('兑换码：展示格式与输入清洗', () => {
  assert.equal(formatRedemptionCode('ABCD1234'), 'ABCD-1234');
  assert.equal(formatRedemptionCode('ABC'), 'ABC');
  assert.equal(normalizeRedemptionCode(' abcd-1234 '), 'ABCD1234');
  assert.equal(normalizeRedemptionCode('ab cd_12'), 'ABCD12');
});

test('兑换码：过期判断', () => {
  const now = new Date('2026-01-10T00:00:00Z');
  assert.equal(isCodeExpired({ expiresAt: null }, now), false);
  assert.equal(isCodeExpired({ expiresAt: new Date('2026-01-11T00:00:00Z') }, now), false);
  assert.equal(isCodeExpired({ expiresAt: new Date('2026-01-09T00:00:00Z') }, now), true);
});

