const test = require('node:test');
const assert = require('node:assert/strict');
const { schedulePasswordTask, stats } = require('../src/utils/passwordQueue');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('并发密码计算不超过闸门上限', async () => {
  let active = 0;
  let peak = 0;
  const tasks = Array.from({ length: 8 }, () =>
    schedulePasswordTask(async () => {
      active += 1;
      peak = Math.max(peak, active);
      await sleep(15);
      active -= 1;
      return 'ok';
    })
  );
  const results = await Promise.all(tasks);
  assert.deepEqual(results, Array(8).fill('ok'));
  assert.ok(peak <= stats().concurrency, `并发峰值 ${peak} 超过上限`);
  assert.equal(stats().running, 0);
});

test('任务报错只影响自己，不阻塞后续排队任务', async () => {
  const failing = schedulePasswordTask(async () => {
    await sleep(5);
    throw new Error('hash failed');
  });
  const following = schedulePasswordTask(async () => 'done');

  await assert.rejects(() => failing, /hash failed/);
  assert.equal(await following, 'done');
  assert.equal(stats().running, 0);
});

test('非函数任务被拒绝', async () => {
  await assert.rejects(() => schedulePasswordTask(null), /task 必须是函数/);
});
