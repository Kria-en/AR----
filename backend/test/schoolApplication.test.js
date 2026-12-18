const test = require('node:test');
const assert = require('node:assert/strict');

const {
  generateInviteCode,
  normalizeInviteCode,
  isValidInviteCode
} = require('../src/services/invite');
const { normalizeApplication } = require('../src/services/schoolApplication');

test('邀请码为 8 位且不含易混淆字符', () => {
  for (let i = 0; i < 20; i += 1) {
    const code = generateInviteCode();
    assert.equal(code.length, 8);
    assert.match(code, /^[A-HJ-NP-Z2-9]{8}$/);
  }
});

test('邀请码输入容错：忽略空格连字符并转大写', () => {
  assert.equal(normalizeInviteCode(' ab-12 cd '), 'AB12CD');
  assert.equal(isValidInviteCode('AB12CD'), true);
  assert.equal(isValidInviteCode('ab12'), false);
});

test('申请表单：合法数据清洗通过', () => {
  const result = normalizeApplication({
    name: ' 示例大学 ',
    code: 'SAMPLE_UNI',
    address: '南昌市某某路 1 号',
    contactName: '张老师',
    contactPhone: '13800000000',
    contactEmail: 'a@b.com',
    expectedUsers: '1200'
  });
  assert.equal(result.ok, true);
  assert.equal(result.value.name, '示例大学');
  assert.equal(result.value.code, 'sample_uni');
  assert.equal(result.value.expectedUsers, 1200);
});

test('申请表单：缺少必要字段或格式错误会失败', () => {
  const base = {
    name: '示例大学',
    code: 'sample_uni',
    address: '南昌市',
    contactName: '张老师',
    contactPhone: '13800000000',
    contactEmail: 'school@example.com'
  };
  assert.equal(normalizeApplication({ ...base, name: '' }).ok, false);
  assert.equal(normalizeApplication({ ...base, code: 'A' }).ok, false);
  assert.equal(normalizeApplication({ ...base, address: '' }).ok, false);
  assert.equal(normalizeApplication({ ...base, contactName: '' }).ok, false);
  assert.equal(normalizeApplication({ ...base, contactPhone: 'abc' }).ok, false);
  assert.equal(normalizeApplication({ ...base, contactEmail: '' }).ok, false);
  assert.equal(normalizeApplication({ ...base, contactEmail: 'bad-mail' }).ok, false);
  assert.equal(normalizeApplication({ ...base, expectedUsers: 999999 }).ok, false);
});
