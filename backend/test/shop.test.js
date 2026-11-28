const test = require('node:test');
const assert = require('node:assert/strict');

const { normalizeShopItem, checkRedeemEligibility } = require('../src/services/shop');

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
