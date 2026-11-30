// 限流：配置 REDIS_URL 时用 Redis 做跨实例共享计数，否则回退单进程内存。
const { getRedis } = require('../services/redis');

// INCR + 首次设置过期时间；超过上限返回 0，允许返回 1
const REDIS_SCRIPT = `
local current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
if current > tonumber(ARGV[2]) then
  return 0
end
return 1
`;

function createRateLimiter({
  windowMs = 60000,
  max = 20,
  name = 'default',
  getClient = getRedis
} = {}) {
  const buckets = new Map();
  let lastSweep = Date.now();

  // 单进程兜底：每 5 分钟清理过期 bucket，避免长期运行内存增长
  function consumeMemory(key) {
    const now = Date.now();
    if (now - lastSweep > 5 * 60 * 1000) {
      for (const [bucketKey, bucket] of buckets) {
        if (now - bucket.start > windowMs) buckets.delete(bucketKey);
      }
      lastSweep = now;
    }

    const bucket = buckets.get(key);
    if (!bucket || now - bucket.start > windowMs) {
      buckets.set(key, { start: now, count: 1 });
      return true;
    }
    if (bucket.count >= max) return false;
    bucket.count += 1;
    return true;
  }

  return async function consume(key) {
    const client = getClient();
    if (client) {
      try {
        const allowed = await client.eval(REDIS_SCRIPT, {
          keys: [`rl:${name}:${key}`],
          arguments: [String(windowMs), String(max)]
        });
        return Number(allowed) === 1;
      } catch (err) {
        // Redis 异常时退回本进程限流，避免直接放行
        console.error('[ratelimit] redis failed, fallback to memory:', err.message);
      }
    }
    return consumeMemory(key);
  };
}

module.exports = { createRateLimiter };
