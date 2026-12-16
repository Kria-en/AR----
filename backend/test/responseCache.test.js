const test = require('node:test');
const assert = require('node:assert/strict');
const { cached, invalidate } = require('../src/services/responseCache');

test('同一 key 在 TTL 内只执行一次加载', async () => {
  let calls = 0;
  const key = `t-hit-${Date.now()}`;
  const load = async () => {
    calls += 1;
    return [{ name: '地标' }];
  };
  const [a, b] = await Promise.all([cached(key, 50, load), cached(key, 50, load)]);
  const c = await cached(key, 50, load);
  assert.equal(calls, 1);
  assert.deepEqual(a, b);
  assert.deepEqual(b, c);
});

test('TTL 过期后重新加载', async () => {
  let calls = 0;
  const key = `t-expire-${Date.now()}`;
  const load = async () => {
    calls += 1;
    return calls;
  };
  assert.equal(await cached(key, 20, load), 1);
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(await cached(key, 20, load), 2);
});

test('按前缀失效，不影响其他 key', async () => {
  let treasureCalls = 0;
  let taskCalls = 0;
  const stamp = Date.now();
  const treasureKey = `treasures:${stamp}`;
  const taskKey = `tasks:${stamp}`;
  const loadTreasure = async () => {
    treasureCalls += 1;
    return 'treasure';
  };
  const loadTask = async () => {
    taskCalls += 1;
    return 'task';
  };

  await cached(treasureKey, 5000, loadTreasure);
  await cached(taskKey, 5000, loadTask);
  invalidate('treasures:');
  await cached(treasureKey, 5000, loadTreasure);
  await cached(taskKey, 5000, loadTask);

  assert.equal(treasureCalls, 2);
  assert.equal(taskCalls, 1);
  invalidate(`tasks:${stamp}`);
});

test('加载失败不写入缓存，下次仍会重试', async () => {
  let calls = 0;
  const key = `t-error-${Date.now()}`;
  const load = async () => {
    calls += 1;
    if (calls === 1) throw new Error('db down');
    return 'ok';
  };
  await assert.rejects(() => cached(key, 5000, load), /db down/);
  assert.equal(await cached(key, 5000, load), 'ok');
  assert.equal(calls, 2);
});
