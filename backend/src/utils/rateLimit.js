// 极简内存限流：按用户维度，单进程足够应付演示与比赛环境。
// 多实例部署时应替换为 Redis 等共享存储。
function createRateLimiter({ windowMs = 60000, max = 20 } = {}) {
  const buckets = new Map();
  let lastSweep = Date.now();

  return function consume(key) {
    const now = Date.now();

    // 每 5 分钟清理一次过期 bucket，避免长期运行内存增长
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
  };
}

module.exports = { createRateLimiter };
