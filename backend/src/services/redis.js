// 共享 Redis 连接：仅在配置 REDIS_URL 时启用。
// 未配置或连接失败时保持单进程行为，不影响服务启动。
const { createClient } = require('redis');

let commandClient = null;
let pubClient = null;
let subClient = null;
let ready = false;

function attachErrorHandler(client, label) {
  client.on('error', (err) => {
    console.error(`[redis] ${label} error:`, err.message);
  });
}

// 通用命令连接：供限流等场景复用
async function initRedis() {
  const url = process.env.REDIS_URL;
  if (!url) return null;
  if (ready && commandClient) return commandClient;

  const client = createClient({ url });
  attachErrorHandler(client, 'client');
  await client.connect();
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
  await Promise.all([pub.connect(), sub.connect()]);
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
