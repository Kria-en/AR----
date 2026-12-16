// 进程内短缓存：数据库延迟较高时，把公开只读列表的重复查询收敛成一次。
// TTL 很短（默认 15 秒），写操作会按前缀主动失效；跨实例部署时靠 TTL 自然过期兜底。
const DEFAULT_TTL = 15 * 1000;
const MAX_ENTRIES = 200;

const store = new Map();

function prune(ttlMs) {
  if (store.size <= MAX_ENTRIES) return;
  const now = Date.now();
  for (const [key, entry] of store) {
    if (now - entry.at >= ttlMs) store.delete(key);
  }
  // 仍然超限时按写入顺序清理最旧的，避免内存无上限增长
  while (store.size > MAX_ENTRIES) {
    const oldest = store.keys().next();
    if (oldest.done) break;
    store.delete(oldest.value);
  }
}

// 命中缓存直接复用同一个 Promise，天然避免并发穿透
function cached(key, ttlMs, loader) {
  const ttl = Number(ttlMs) > 0 ? Number(ttlMs) : DEFAULT_TTL;
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.promise;

  const promise = Promise.resolve()
    .then(loader)
    .catch((error) => {
      store.delete(key);
      throw error;
    });
  store.set(key, { at: Date.now(), promise });
  prune(ttl);
  return promise;
}

// 写操作后立即失效：prefix 为空时清空全部
function invalidate(prefix) {
  if (!prefix) {
    store.clear();
    return;
  }
  for (const key of store.keys()) {
    if (key.startsWith(prefix)) store.delete(key);
  }
}

module.exports = { cached, invalidate, DEFAULT_TTL };
