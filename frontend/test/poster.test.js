import test from 'node:test'
import assert from 'node:assert/strict'

import {
  POSTER_WIDTH,
  POSTER_HEIGHT,
  formatPosterNumber,
  normalizePosterData
} from '../src/utils/poster.js'

test('海报尺寸为 1080×1440', () => {
  assert.equal(POSTER_WIDTH, 1080)
  assert.equal(POSTER_HEIGHT, 1440)
})

test('海报数字格式化', () => {
  assert.equal(formatPosterNumber(0), '0')
  assert.equal(formatPosterNumber(860), '860')
  assert.equal(formatPosterNumber(123456), '12.3w')
})

test('海报数据：截断长昵称并约束进度范围', () => {
  const data = normalizePosterData({
    schoolName: '江西农业大学东校区非常长的名字',
    nickname: '一个名字特别特别长的寻宝玩家同学',
    points: '128',
    unlockedCount: 9,
    totalCount: 5,
    achievement: '校园探险家',
    url: 'https://example.com'
  })
  assert.ok(data.schoolName.length <= 20)
  assert.equal(data.nickname.length, 16)
  assert.equal(data.points, 128)
  assert.equal(data.unlockedCount, 5)
  assert.equal(data.percent, 100)
  assert.equal(data.achievement, '校园探险家')
  assert.equal(data.url, 'https://example.com')
})

test('海报数据：缺省值与空章节进度', () => {
  const data = normalizePosterData({})
  assert.equal(data.nickname, '寻宝玩家')
  assert.equal(data.schoolName, '我的校园')
  assert.equal(data.percent, 0)
  assert.equal(data.totalCount, 0)
})
