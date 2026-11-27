import test from 'node:test'
import assert from 'node:assert/strict'

import { wgs84ToGcj02, gcj02ToWgs84 } from '../src/services/coord.js'

test('境外坐标不做偏移', () => {
  const input = { lat: 48.8566, lng: 2.3522 } // 巴黎
  assert.deepEqual(wgs84ToGcj02(input.lat, input.lng), input)
})

test('境内 GPS 坐标转为 GCJ-02 后有合理偏移', () => {
  // 北京天安门附近 WGS-84
  const gcj = wgs84ToGcj02(39.9087, 116.3975)
  assert.ok(gcj.lat > 39.9087 && gcj.lat < 39.92)
  assert.ok(gcj.lng > 116.3975 && gcj.lng < 116.41)
})

test('WGS-84 与 GCJ-02 往返误差小于 1e-4', () => {
  const original = { lat: 31.2304, lng: 121.4737 } // 上海
  const gcj = wgs84ToGcj02(original.lat, original.lng)
  const back = gcj02ToWgs84(gcj.lat, gcj.lng)
  assert.ok(Math.abs(back.lat - original.lat) < 1e-4)
  assert.ok(Math.abs(back.lng - original.lng) < 1e-4)
})

test('非法输入原样返回', () => {
  assert.deepEqual(wgs84ToGcj02(NaN, 116), { lat: NaN, lng: 116 })
})
