const test = require('node:test');
const assert = require('node:assert/strict');

const {
  CODE_LENGTH,
  CODE_TTL_MS,
  MAX_ATTEMPTS,
  normalizeEmail,
  generateCode,
  hashCode,
  evaluateCode,
  isCodeFormatValid,
  buildResetMail,
  buildBindMail
} = require('../src/services/passwordReset');
const { readMailConfig } = require('../src/services/mailer');

test('邮箱统一小写并去掉首尾空格', () => {
  assert.equal(normalizeEmail('  Student@Example.COM '), 'student@example.com');
});

test('非法邮箱返回空串', () => {
  ['', '   ', 'abc', 'a@b', 'a b@c.com', 'x@y.c', null, undefined].forEach((value) => {
    assert.equal(normalizeEmail(value), '');
  });
});

test('验证码为固定位数的数字串，前导零保留', () => {
  assert.equal(generateCode(() => 5), '000005');
  assert.equal(generateCode(() => 123456), '123456');
  assert.equal(generateCode().length, CODE_LENGTH);
  assert.match(generateCode(), /^\d{6}$/);
});

test('验证码格式校验只接受 6 位数字', () => {
  assert.equal(isCodeFormatValid('012345'), true);
  assert.equal(isCodeFormatValid('12345'), false);
  assert.equal(isCodeFormatValid('1234567'), false);
  assert.equal(isCodeFormatValid('abcdef'), false);
});

test('哈希结果稳定且与密钥相关', () => {
  assert.equal(hashCode('123456', 'secret-a'), hashCode('123456', 'secret-a'));
  assert.notEqual(hashCode('123456', 'secret-a'), hashCode('123456', 'secret-b'));
  assert.notEqual(hashCode('123456', 'secret-a'), hashCode('123457', 'secret-a'));
});

test('验证码校验：无记录、已使用、过期、试错超限都会被拒绝', () => {
  const base = {
    codeHash: hashCode('123456', 'secret'),
    attempts: 0,
    expiresAt: new Date(Date.now() + CODE_TTL_MS)
  };
  assert.equal(evaluateCode({ record: null, code: '123456', secret: 'secret' }).reason, 'NO_CODE');
  assert.equal(
    evaluateCode({ record: { ...base, consumedAt: new Date() }, code: '123456', secret: 'secret' }).reason,
    'NO_CODE'
  );
  assert.equal(
    evaluateCode({
      record: { ...base, expiresAt: new Date(Date.now() - 1000) },
      code: '123456',
      secret: 'secret'
    }).reason,
    'EXPIRED'
  );
  assert.equal(
    evaluateCode({ record: { ...base, attempts: MAX_ATTEMPTS }, code: '123456', secret: 'secret' }).reason,
    'TOO_MANY_ATTEMPTS'
  );
});

test('验证码校验：错误码拒绝、正确码通过', () => {
  const record = {
    codeHash: hashCode('123456', 'secret'),
    attempts: 0,
    expiresAt: new Date(Date.now() + CODE_TTL_MS)
  };
  assert.deepEqual(evaluateCode({ record, code: '654321', secret: 'secret' }), {
    ok: false,
    reason: 'INVALID_CODE'
  });
  assert.deepEqual(evaluateCode({ record, code: '123456', secret: 'secret' }), { ok: true });
});

test('找密码邮件包含账号与验证码，且提示有效期', () => {
  const mail = buildResetMail({ code: '987654', account: 'stu001', minutes: 10 });
  assert.match(mail.subject, /找回密码/);
  assert.match(mail.text, /stu001/);
  assert.match(mail.text, /987654/);
  assert.match(mail.text, /10 分钟/);
  assert.match(mail.html, /987654/);
});

test('绑定邮箱邮件包含邮箱地址与验证码', () => {
  const mail = buildBindMail({ code: '123456', email: 'a@b.com', minutes: 10 });
  assert.match(mail.subject, /邮箱绑定/);
  assert.match(mail.text, /a@b\.com/);
  assert.match(mail.text, /123456/);
  assert.match(mail.html, /123456/);
});

test('MAIL_CONFIG 完整时解析出配置，默认 465 端口为隐式 TLS', () => {
  const config = readMailConfig({
    MAIL_CONFIG: JSON.stringify({
      host: 'smtp.example.com',
      user: 'noreply@example.com',
      pass: 'authorization-code',
      from: '校园AR寻宝 <noreply@example.com>'
    })
  });
  assert.equal(config.host, 'smtp.example.com');
  assert.equal(config.port, 465);
  assert.equal(config.secure, true);
  assert.equal(config.from, '校园AR寻宝 <noreply@example.com>');
});

test('MAIL_CONFIG 非法或缺字段时视为未配置', () => {
  assert.equal(readMailConfig({ MAIL_CONFIG: 'not-json' }), null);
  assert.equal(
    readMailConfig({ MAIL_CONFIG: JSON.stringify({ host: 'smtp.example.com' }) }),
    null
  );
});

test('未配置 MAIL_CONFIG 时回退到 SMTP_* 变量', () => {
  const config = readMailConfig({
    SMTP_HOST: 'smtp.example.com',
    SMTP_PORT: '587',
    SMTP_SECURE: '0',
    SMTP_USER: 'noreply@example.com',
    SMTP_PASS: 'pass'
  });
  assert.equal(config.port, 587);
  assert.equal(config.secure, false);
  assert.equal(config.from, 'noreply@example.com');
});

test('SMTP_* 变量不完整时视为未配置', () => {
  assert.equal(readMailConfig({ SMTP_HOST: 'smtp.example.com', SMTP_USER: 'x' }), null);
});
