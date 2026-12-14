const test = require('node:test');
const assert = require('node:assert/strict');

const {
  normalizeRow,
  generatePassword,
  buildAdminUsername
} = require('../src/services/schoolImport');

test('合法行可通过并补默认缩放', () => {
  const result = normalizeRow(
    { name: '测试大学', code: 'TEST_UNI', lat: '28.7', lng: '115.8' },
    0
  );
  assert.equal(result.ok, true);
  assert.equal(result.value.code, 'test_uni');
  assert.equal(result.value.zoom, 16);
  assert.equal(result.value.line, 2);
});

test('缺少名称、编码或地址坐标都会失败', () => {
  assert.equal(normalizeRow({ code: 'abc', lat: 1, lng: 1 }).ok, false);
  assert.equal(normalizeRow({ name: '学校', code: 'A', lat: 1, lng: 1 }).ok, false);
  assert.equal(normalizeRow({ name: '学校', code: 'abc' }).ok, false);
});

test('经纬度必须成对且范围合法', () => {
  assert.equal(normalizeRow({ name: '学校', code: 'abc', lat: 28.7 }).ok, false);
  assert.equal(normalizeRow({ name: '学校', code: 'abc', lat: 91, lng: 115 }).ok, false);
  assert.equal(normalizeRow({ name: '学校', code: 'abc', address: '南昌市' }).ok, true);
});

test('缩放级别限制在 10-19', () => {
  const low = normalizeRow({ name: '学校', code: 'abc', lat: 1, lng: 1, zoom: 5 });
  const high = normalizeRow({ name: '学校', code: 'abc', lat: 1, lng: 1, zoom: 25 });
  assert.equal(low.ok, false);
  assert.equal(high.ok, false);
});

test('管理员字段校验', () => {
  const short = normalizeRow({
    name: '学校',
    code: 'abc',
    lat: 1,
    lng: 1,
    adminPassword: '123'
  });
  const badName = normalizeRow({
    name: '学校',
    code: 'abc',
    lat: 1,
    lng: 1,
    adminUsername: 'a'
  });
  assert.equal(short.ok, false);
  assert.equal(badName.ok, false);
});

test('生成密码长度与字符集稳定', () => {
  const password = generatePassword();
  assert.equal(password.length, 10);
  assert.match(password, /^[A-HJ-NP-Za-km-z2-9]+$/);
});

test('默认管理员用户名来自学校编码且合法', () => {
  assert.equal(buildAdminUsername('ncu'), 'admin_ncu');
  assert.ok(buildAdminUsername('a'.repeat(40)).length <= 32);
});

test('省份列可选：填写时保留，缺失时为空（兼容旧 CSV）', () => {
  const withProvince = normalizeRow(
    { name: '测试大学', code: 'TEST_UNI', province: ' 江西省 ', lat: 28.7, lng: 115.8 },
    0
  );
  assert.equal(withProvince.ok, true);
  assert.equal(withProvince.value.province, '江西省');

  const legacy = normalizeRow({ name: '旧格式大学', code: 'old_uni', lat: 28.7, lng: 115.8 }, 1);
  assert.equal(legacy.ok, true);
  assert.equal(legacy.value.province, '');
});

test('省份超长自动截断到 20 字', () => {
  const long = normalizeRow(
    {
      name: '测试大学',
      code: 'long_uni',
      province: '江西省'.repeat(12),
      lat: 28.7,
      lng: 115.8
    },
    0
  );
  assert.equal(long.ok, true);
  assert.equal(long.value.province.length, 20);
});
