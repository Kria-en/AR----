// AI 接口冒烟测试：需要后端已在运行。
// 用法：cd backend && node scripts/smoke-ai.js
// 环境变量：SMOKE_BASE（默认 http://127.0.0.1:3000/api）
const BASE = process.env.SMOKE_BASE || 'http://127.0.0.1:3000/api';

let passed = 0;
let failed = 0;

function check(name, condition, detail) {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failed += 1;
    console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`);
  }
}

async function request(path, { method = 'GET', token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });

  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch (err) {
    data = { raw: text };
  }
  return { status: response.status, data };
}

async function main() {
  console.log(`Smoke test -> ${BASE}\n`);

  const login = await request('/auth/login', {
    method: 'POST',
    body: { username: 'admin', password: 'admin123' }
  });
  check('管理员登录', login.status === 200 && Boolean(login.data.token), `status=${login.status}`);
  const token = login.data && login.data.token;

  const status = await request('/ai/status', { token });
  check('AI 状态接口', status.status === 200 && typeof status.data.mock === 'boolean');
  console.log(`        模式：${status.data && status.data.mock ? 'mock（本地预置）' : `llm（${status.data && status.data.model}）`}`);

  const treasures = await request('/treasures');
  const treasure = (treasures.data || []).find((item) => item.markerId === 'marker-001');
  check('读取内置地标', Boolean(treasure));

  const generated = await request('/ai/generate', { method: 'POST', token, body: { treasureId: treasure._id } });
  check(
    '生成草稿（故事 + 3 题）',
    generated.status === 200 &&
      generated.data.draft &&
      generated.data.draft.tasks.length === 3 &&
      Boolean(generated.data.draft.storyFragment),
    `status=${generated.status}`
  );

  const applied = await request('/ai/apply', {
    method: 'POST',
    token,
    body: { treasureId: treasure._id, draft: generated.data.draft }
  });
  check('采纳入库', applied.status === 200 && applied.data.created === 3, `status=${applied.status}`);

  const guide = await request('/ai/guide', {
    method: 'POST',
    token,
    body: { treasureId: treasure._id, question: '这里有什么故事？', history: [] }
  });
  check(
    'AI 向导回复',
    guide.status === 200 && typeof guide.data.reply === 'string' && guide.data.reply.length > 0,
    `status=${guide.status}`
  );

  const suffix = String(Date.now()).slice(-6);
  const registered = await request('/auth/register', {
    method: 'POST',
    body: {
      username: `smoke${suffix}`,
      password: 'smoke1234',
      nickname: '冒烟测试',
      studentId: 'x',
      email: `smoke${suffix}@example.com`
    }
  });
  const userToken = registered.data && registered.data.token;
  const forbidden = await request('/treasures', {
    method: 'POST',
    token: userToken,
    body: { name: '无权创建', markerId: `smoke-${suffix}` }
  });
  check('普通用户写接口被拒绝（403）', forbidden.status === 403, `status=${forbidden.status}`);

  console.log(`\n结果：${passed} 通过，${failed} 失败`);
  process.exitCode = failed === 0 ? 0 : 1;
}

main().catch((error) => {
  console.error('冒烟测试异常：', error.message);
  process.exitCode = 1;
});
