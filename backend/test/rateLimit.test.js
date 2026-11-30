const test = require('node:test');
const assert = require('node:assert/strict');
const { createRateLimiter } = require('../src/utils/rateLimit');

test('未配置 Redis 时按进程内存限流，窗口结束后恢复', async () => {
  const limiter = createRateLimiter({
    windowMs: 40,
    max: 2,
    name: 't-memory',
    getClient: () => null
  });

  assert.equal(await limiter('1.1.1.1'), true);
  assert.equal(await limiter('1.1.1.1'), true);
  assert.equal(await limiter('1.1.1.1'), false);
  assert.equal(await limiter('2.2.2.2'), true);

  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.equal(await limiter('1.1.1.1'), true);
});

test('配置 Redis 时使用共享计数器，超出上限拒绝', async () => {
  const counts = new Map();
  const client = {
    eval: async (_script, { keys, arguments: args }) => {
      const key = keys[0];
      const next = (counts.get(key) || 0) + 1;
      counts.set(key, next);
      return next <= Number(args[1]) ? 1 : 0;
    }
  };

  const limiter = createRateLimiter({
    windowMs: 60000,
    max: 2,
    name: 't-redis',
    getClient: () => client
  });

  assert.equal(await limiter('k'), true);
  assert.equal(await limiter('k'), true);
  assert.equal(await limiter('k'), false);
  assert.ok(counts.has('rl:t-redis:k'));
});

test('Redis 异常时退回内存限流而不是直接放行', async () => {
  const client = {
    eval: async () => {
      throw new Error('boom');
    }
  };
  const original = console.error;
  console.error = () => {};
  try {
    const limiter = createRateLimiter({
      windowMs: 60000,
      max: 1,
      name: 't-fail',
      getClient: () => client
    });
    assert.equal(await limiter('k'), true);
    assert.equal(await limiter('k'), false);
  } finally {
    console.error = original;
  }
});
