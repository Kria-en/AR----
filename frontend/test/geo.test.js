import test from 'node:test'
import assert from 'node:assert/strict'

import { distanceMeters, bearing, formatDistance } from '../src/services/geo.js'

test('同一点距离为 0', () => {
  assert.equal(distanceMeters({ lat: 30, lng: 120 }, { lat: 30, lng: 120 }), 0)
})

test('纬度相差 1 度约 111 公里', () => {
  const meters = distanceMeters({ lat: 0, lng: 0 }, { lat: 1, lng: 0 })
  assert.ok(meters > 110000 && meters < 112500)
})

test('缺少或非法坐标返回 null', () => {
  assert.equal(distanceMeters(null, { lat: 0, lng: 0 }), null)
  assert.equal(distanceMeters({ lat: 'a', lng: 0 }, { lat: 0, lng: 0 }), null)
})

test('方位角四象限', () => {
  const origin = { lat: 30, lng: 120 }
  assert.ok(Math.abs(bearing(origin, { lat: 31, lng: 120 }) - 0) < 1)
  assert.ok(Math.abs(bearing(origin, { lat: 30, lng: 121 }) - 90) < 1)
  assert.ok(Math.abs(bearing(origin, { lat: 29, lng: 120 }) - 180) < 1)
  assert.ok(Math.abs(bearing(origin, { lat: 30, lng: 119 }) - 270) < 1)
})

test('距离格式化', () => {
  assert.equal(formatDistance(0), '0 m')
  assert.equal(formatDistance(999), '999 m')
  assert.equal(formatDistance(1500), '1.5 km')
  assert.equal(formatDistance(null), '--')
})
