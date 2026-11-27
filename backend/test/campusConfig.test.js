const test = require('node:test');
const assert = require('node:assert/strict');

const { sanitizeCampusConfig } = require('../src/services/campusConfig');

const validBody = {
  name: '  测试大学  ',
  center: { lat: 39.9, lng: 116.4 },
  zoom: 16,
  amapKey: '  key-123  ',
  amapSecurityCode: '  code-456  '
};

test('合法配置通过并 trim 字符串', () => {
  const result = sanitizeCampusConfig(validBody);
  assert.equal(result.ok, true);
  assert.equal(result.value.name, '测试大学');
  assert.equal(result.value.amapKey, 'key-123');
  assert.equal(result.value.amapSecurityCode, 'code-456');
  assert.equal(result.value.zoom, 16);
});

test('纬度越界被拒绝', () => {
  const result = sanitizeCampusConfig({ ...validBody, center: { lat: 91, lng: 116.4 } });
  assert.equal(result.ok, false);
  assert.equal(result.code, 'INVALID_LAT');
});

test('经度越界被拒绝', () => {
  const result = sanitizeCampusConfig({ ...validBody, center: { lat: 39.9, lng: -181 } });
  assert.equal(result.ok, false);
  assert.equal(result.code, 'INVALID_LNG');
});

test('缩放级别越界被拒绝', () => {
  const low = sanitizeCampusConfig({ ...validBody, zoom: 2 });
  const high = sanitizeCampusConfig({ ...validBody, zoom: 21 });
  assert.equal(low.code, 'INVALID_ZOOM');
  assert.equal(high.code, 'INVALID_ZOOM');
});

test('名称为空时使用默认名，超长名称被截断', () => {
  const empty = sanitizeCampusConfig({ ...validBody, name: '   ' });
  assert.equal(empty.value.name, '我的校园');

  const long = sanitizeCampusConfig({ ...validBody, name: '校'.repeat(60) });
  assert.equal(long.value.name.length, 40);
});

test('缩放级别四舍五入为整数', () => {
  const result = sanitizeCampusConfig({ ...validBody, zoom: 16.6 });
  assert.equal(result.value.zoom, 17);
});
