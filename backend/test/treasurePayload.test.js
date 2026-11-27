const test = require('node:test');
const assert = require('node:assert/strict');

const { normalizeTreasurePayload, MAX_IMAGE_LENGTH } = require('../src/services/treasurePayload');

test('参考图最多保留 3 张并回填首图', () => {
  const payload = normalizeTreasurePayload({
    landmarkImages: ['a', 'b', 'c', 'd'],
    landmarkImage: ''
  });
  assert.deepEqual(payload.landmarkImages, ['a', 'b', 'c']);
  assert.equal(payload.landmarkImage, 'a');
});

test('非字符串与空字符串参考图被过滤', () => {
  const payload = normalizeTreasurePayload({ landmarkImages: ['a', null, '', 123] });
  assert.deepEqual(payload.landmarkImages, ['a']);
});

test('单张参考图超限抛出 IMAGE_TOO_LARGE', () => {
  assert.throws(
    () => normalizeTreasurePayload({ landmarkImages: ['x'.repeat(MAX_IMAGE_LENGTH + 1)] }),
    (err) => err.code === 'IMAGE_TOO_LARGE'
  );
});

test('识别围栏半径被限制在 20-1000', () => {
  assert.equal(normalizeTreasurePayload({ recognitionRadius: 10 }).recognitionRadius, 20);
  assert.equal(normalizeTreasurePayload({ recognitionRadius: 5000 }).recognitionRadius, 1000);
  assert.equal(normalizeTreasurePayload({ recognitionRadius: 'abc' }).recognitionRadius, 150);
  assert.equal(normalizeTreasurePayload({ recognitionRadius: 80 }).recognitionRadius, 80);
});

test('未传识别半径时不注入字段', () => {
  const payload = normalizeTreasurePayload({ name: '图书馆' });
  assert.equal('recognitionRadius' in payload, false);
});
