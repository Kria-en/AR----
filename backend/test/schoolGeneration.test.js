const test = require('node:test');
const assert = require('node:assert/strict');

const { createJob, getJob, snapshot } = require('../src/services/schoolGeneration');

test('整校生成任务：创建后可查询，快照包含进度字段', () => {
  const job = createJob({ schoolId: 'school1', userId: 'user1', overwrite: true });
  assert.ok(job.id);
  assert.equal(job.status, 'queued');
  assert.equal(job.overwrite, true);

  const found = getJob(job.id);
  assert.equal(found, job);

  const snap = snapshot(job);
  assert.equal(snap.id, job.id);
  assert.equal(snap.status, 'queued');
  assert.equal(snap.total, 0);
  assert.equal(snap.done, 0);
  assert.deepEqual(snap.results, []);
  assert.equal(snap.error, '');
});

test('整校生成任务：未知 jobId 返回 null', () => {
  assert.equal(getJob('not-exists'), null);
});
