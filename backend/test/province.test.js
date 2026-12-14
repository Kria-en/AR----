const test = require('node:test');
const assert = require('node:assert/strict');
const { guessProvinceFromAddress } = require('../src/utils/province');

test('地址含标准省名时直接识别', () => {
  assert.equal(guessProvinceFromAddress('江西省南昌市新建区庐山中大道888号'), '江西省');
  assert.equal(guessProvinceFromAddress('北京市海淀区中关村大街1号'), '北京市');
  assert.equal(guessProvinceFromAddress('内蒙古自治区呼和浩特市'), '内蒙古自治区');
});

test('只有简称或城市时也能推断', () => {
  assert.equal(guessProvinceFromAddress('江西农业大学东区'), '江西省');
  assert.equal(guessProvinceFromAddress('南昌市经开区方志敏大道1101号'), '江西省');
  assert.equal(guessProvinceFromAddress('广西南宁市大学东路'), '广西壮族自治区');
});

test('识别不到或空值返回空字符串', () => {
  assert.equal(guessProvinceFromAddress(''), '');
  assert.equal(guessProvinceFromAddress(null), '');
  assert.equal(guessProvinceFromAddress('Unknown Campus Road'), '');
});
