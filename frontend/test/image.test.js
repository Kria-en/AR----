import { test } from 'node:test';
import assert from 'node:assert';
import { calcTargetSize } from '../src/utils/image.js';

test('长边超过上限时等比缩放', () => {
  assert.deepStrictEqual(calcTargetSize(1280, 720, 640), { width: 640, height: 360 });
});

test('小图不放大', () => {
  assert.deepStrictEqual(calcTargetSize(320, 240, 640), { width: 320, height: 240 });
});

test('纵向图片按高度缩放', () => {
  assert.deepStrictEqual(calcTargetSize(600, 1200, 600), { width: 300, height: 600 });
});

test('非法尺寸回退为 1x1', () => {
  assert.deepStrictEqual(calcTargetSize(0, 100, 640), { width: 1, height: 1 });
});
