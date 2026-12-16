const test = require('node:test');
const assert = require('node:assert/strict');

const { validateConfig, DEFAULT_JWT_SECRET } = require('../src/config');

const BASE = {
  NODE_ENV: 'development',
  PORT: '3000',
  MONGODB_URI: 'mongodb://localhost:27017/campus_treasure',
  JWT_SECRET: 'dev-secret-1234567890',
  CORS_ORIGIN: 'http://localhost:5174'
};

test('合法配置通过并完成类型转换', () => {
  const result = validateConfig(BASE);
  assert.equal(result.ok, true);
  assert.equal(result.config.port, 3000);
  assert.deepEqual(result.config.corsOrigin, ['http://localhost:5174']);
  assert.equal(result.config.logLevel, 'info');
});

test('非法端口被发现', () => {
  const result = validateConfig({ ...BASE, PORT: '70000' });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((msg) => msg.includes('PORT')));
});

test('缺少 MONGODB_URI 被发现', () => {
  const result = validateConfig({ ...BASE, MONGODB_URI: '  ' });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((msg) => msg.includes('MONGODB_URI')));
});

test('生产环境默认 JWT_SECRET 直接报错', () => {
  const result = validateConfig({
    ...BASE,
    NODE_ENV: 'production',
    JWT_SECRET: DEFAULT_JWT_SECRET
  });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((msg) => msg.includes('JWT_SECRET')));
});

test('开发环境缺少 JWT_SECRET 仅给出警告', () => {
  const env = { ...BASE };
  delete env.JWT_SECRET;
  const result = validateConfig(env);
  assert.equal(result.ok, true);
  assert.ok(result.warnings.some((msg) => msg.includes('JWT_SECRET')));
});

test('生产环境缺少 CORS_ORIGIN 直接报错', () => {
  const env = { ...BASE, NODE_ENV: 'production' };
  delete env.CORS_ORIGIN;
  const result = validateConfig(env);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((msg) => msg.includes('CORS_ORIGIN')));
});

test('开发环境未配置 CORS 时使用本地默认值', () => {
  const env = { ...BASE };
  delete env.CORS_ORIGIN;
  const result = validateConfig(env);
  assert.equal(result.ok, true);
  assert.ok(result.config.corsOrigin.includes('http://localhost:5174'));
  assert.ok(result.config.corsOrigin.includes('http://localhost:4173'));
});

test('对象存储配置不完整会报错', () => {
  const result = validateConfig({
    ...BASE,
    S3_BUCKET: 'campus-assets',
    S3_ENDPOINT: 'https://s3.example.com'
  });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((msg) => msg.includes('对象存储配置不完整')));
});

test('对象存储配置完整时通过', () => {
  const result = validateConfig({
    ...BASE,
    S3_BUCKET: 'campus-assets',
    S3_ENDPOINT: 'https://s3.example.com',
    S3_ACCESS_KEY_ID: 'key',
    S3_SECRET_ACCESS_KEY: 'secret',
    S3_PUBLIC_BASE_URL: 'https://cdn.example.com'
  });
  assert.equal(result.ok, true);
});

test('ASSET_STORAGE 单个 JSON 变量配置完整时通过', () => {
  const result = validateConfig({
    ...BASE,
    ASSET_STORAGE: JSON.stringify({
      endpoint: 'https://s3.example.com',
      bucket: 'campus-assets',
      accessKeyId: 'key',
      secretAccessKey: 'secret',
      publicBaseUrl: 'https://cdn.example.com'
    })
  });
  assert.equal(result.ok, true);
});

test('ASSET_STORAGE 非法 JSON 被拒绝', () => {
  const result = validateConfig({ ...BASE, ASSET_STORAGE: 'not-json' });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((msg) => msg.includes('ASSET_STORAGE')));
});

test('ASSET_STORAGE 缺少字段被拒绝', () => {
  const result = validateConfig({
    ...BASE,
    ASSET_STORAGE: JSON.stringify({ endpoint: 'https://s3.example.com' })
  });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((msg) => msg.includes('ASSET_STORAGE')));
});

test('邮件服务配置未填时不影响启动（可选能力）', () => {
  const result = validateConfig(BASE);
  assert.equal(result.ok, true);
});

test('MAIL_CONFIG 完整时通过', () => {
  const result = validateConfig({
    ...BASE,
    MAIL_CONFIG: JSON.stringify({
      host: 'smtp.example.com',
      user: 'noreply@example.com',
      pass: 'authorization-code'
    })
  });
  assert.equal(result.ok, true);
});

test('MAIL_CONFIG 非法 JSON 或缺字段被拒绝', () => {
  const badJson = validateConfig({ ...BASE, MAIL_CONFIG: 'not-json' });
  assert.equal(badJson.ok, false);
  assert.ok(badJson.errors.some((msg) => msg.includes('MAIL_CONFIG')));

  const missing = validateConfig({
    ...BASE,
    MAIL_CONFIG: JSON.stringify({ host: 'smtp.example.com' })
  });
  assert.equal(missing.ok, false);
  assert.ok(missing.errors.some((msg) => msg.includes('MAIL_CONFIG')));
});

test('SMTP_* 变量不完整会报错', () => {
  const result = validateConfig({ ...BASE, SMTP_HOST: 'smtp.example.com' });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((msg) => msg.includes('邮件服务配置不完整')));
});
