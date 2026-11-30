const test = require('node:test');
const assert = require('node:assert/strict');

const { saveDataUrl, materializeImages, buildS3Key } = require('../src/services/assetStore');

test('非图片 DataURL 返回 null', async () => {
  assert.equal(await saveDataUrl('data:text/plain;base64,aGVsbG8='), null);
  assert.equal(await saveDataUrl('not-a-data-url'), null);
});

test('超过 6MB 的图片被拒绝', async () => {
  const big = Buffer.alloc(6 * 1024 * 1024 + 1, 1).toString('base64');
  await assert.rejects(
    () => saveDataUrl(`data:image/png;base64,${big}`),
    (err) => err.code === 'IMAGE_TOO_LARGE'
  );
});

test('materializeImages 保留普通 URL 并丢弃空值', async () => {
  const result = await materializeImages([
    'https://cdn.example.com/a.jpg',
    '',
    null,
    '   '
  ]);
  assert.deepEqual(result, ['https://cdn.example.com/a.jpg']);
});

test('S3 对象键按内容哈希与扩展名生成', () => {
  assert.equal(buildS3Key('abc123', 'webp'), 'assets/abc123.webp');
  assert.equal(buildS3Key('def456', 'jpg'), 'assets/def456.jpg');
});
