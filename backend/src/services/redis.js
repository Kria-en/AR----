// 共享 Redis 连接：仅在配置 REDIS_URL 时启用。
// 未配置或连接失败时保持单进程行为，不影响服务启动。
const { createClient } = require('redis');

// 连接超时：Redis 配了地址但不可达时不能阻塞服务启动，超时后回退单进程
const CONNECT_TIMEOUT_MS = Number(process.env.REDIS_CONNECT_TIMEOUT_MS || 3000);

let commandClient = null;
let pubClient = null;
let subClient = null;
let ready = false;

function attachErrorHandler(client, label) {
  client.on('error', (err) => {
    console.error(`[redis] ${label} error:`, err.message);
  });
}

function connectWithTimeout(client) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error(`连接超时（${CONNECT_TIMEOUT_MS}ms）`));
    }, CONNECT_TIMEOUT_MS);
    client.connect().then(
      () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(client);
      },
      (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function safeDisconnect(client) {
  if (!client) return;
  try {
    await client.disconnect();
  } catch (err) {
    try {
      if (typeof client.destroy === 'function') client.destroy();
    } catch (destroyErr) {
      // 已在关闭过程中，忽略
    }
  }
}

// 通用命令连接：供限流等场景复用
async function initRedis() {
  const url = process.env.REDIS_URL;
  if (!url) return null;
  if (ready && commandClient) return commandClient;

  const client = createClient({ url });
  attachErrorHandler(client, 'client');
  try {
    await connectWithTimeout(client);
  } catch (err) {
    console.error('[redis] 连接失败，退回单进程模式:', err.message);
    await safeDisconnect(client);
    return null;
  }
  commandClient = client;
  ready = true;
  console.log('[redis] connected');
  return client;
}

// Socket.IO adapter 需要一条独立订阅连接
async function initRealtime() {
  const url = process.env.REDIS_URL;
  if (!url) return null;
  if (pubClient && subClient) return { pubClient, subClient };

  const pub = createClient({ url });
  const sub = pub.duplicate();
  attachErrorHandler(pub, 'pub');
  attachErrorHandler(sub, 'sub');
  try {
    await Promise.all([connectWithTimeout(pub), connectWithTimeout(sub)]);
  } catch (err) {
    console.error('[redis] 实时广播连接失败，退回单进程模式:', err.message);
    await Promise.all([safeDisconnect(pub), safeDisconnect(sub)]);
    return null;
  }
  pubClient = pub;
  subClient = sub;
  return { pubClient, subClient };
}

function getRedis() {
  return ready ? commandClient : null;
}

async function closeRedis() {
  const clients = [commandClient, pubClient, subClient].filter(Boolean);
  commandClient = null;
  pubClient = null;
  subClient = null;
  ready = false;
  await Promise.all(
    clients.map((client) => client.quit().catch(() => undefined))
  );
}

module.exports = { initRedis, initRealtime, getRedis, closeRedis };
