import test from 'node:test'
import assert from 'node:assert/strict'

import {
  ROUTE_STATIONS,
  TRY_SAMPLES,
  samplesForStation,
  stationById,
  stationLandmark,
  normalizeTrialProgress,
  readTrialProgress,
  stampTrialProgress,
  clearTrialProgress,
  TRY_STORAGE_KEY
} from '../src/services/journeyTrial.js'

function memoryStorage() {
  const map = new Map()
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key)
  }
}

test('三站印章命名', () => {
  assert.deepEqual(
    ROUTE_STATIONS.map((station) => station.stamp.label),
    ['校史印', '书海印', '知行印']
  )
})

test('第一站先阅读校史故事再答题', () => {
  const statue = stationById('statue')
  assert.equal(statue.steps[0].id, 'quiz')
  assert.ok(statue.story.includes('1905'))
})

test('第二站按索书号再选书架区间', () => {
  const library = stationById('library')
  assert.deepEqual(
    library.steps.map((step) => step.id),
    ['callno', 'shelf']
  )
})

test('第三站根据楼层索引判断教室楼层', () => {
  const building = stationById('building')
  assert.deepEqual(
    building.steps.map((step) => step.id),
    ['floor']
  )
  assert.equal(building.steps[0].answer, 1)
})

test('每站都配置两级提示，避免空线索', () => {
  for (const station of ROUTE_STATIONS) {
    for (const step of station.steps) {
      assert.ok(step.hints[1], `${station.id}/${step.id} 缺一级提示`)
      assert.ok(step.hints[2], `${station.id}/${step.id} 缺二级提示`)
    }
  }
})

test('样张覆盖每站正例与反例', () => {
  for (const station of ROUTE_STATIONS) {
    const samples = samplesForStation(station.id)
    assert.ok(samples.some((sample) => sample.stationId === station.id))
    assert.ok(samples.some((sample) => sample.kind === 'wrong'))
    assert.ok(samples.some((sample) => sample.kind === 'distractor'))
  }
  assert.ok(TRY_SAMPLES.some((sample) => sample.kind === 'positive'))
})

test('地标结构复用站点阈值与围栏半径', () => {
  const statue = stationById('statue')
  const landmark = stationLandmark(statue)
  assert.equal(landmark.markerId, statue.markerId)
  assert.equal(landmark.recognitionThreshold, statue.threshold)
  assert.equal(landmark.recognitionRadius, statue.recognitionRadius)
  assert.deepEqual(landmark.landmarkImages, statue.referenceImages)
})

test('本机进度可续玩、可重开，并记录完成时间', () => {
  globalThis.localStorage = memoryStorage()
  clearTrialProgress()

  const first = stampTrialProgress(normalizeTrialProgress(null), 'statue', { score: 0.8 })
  assert.equal(first.current, 1)
  assert.equal(readTrialProgress().current, 1)

  const second = stampTrialProgress(first, 'library', {})
  const third = stampTrialProgress(second, 'building', { simulated: true })
  assert.equal(third.current, ROUTE_STATIONS.length)
  assert.ok(third.completedAt)
  assert.equal(readTrialProgress().completedAt, third.completedAt)
  assert.equal(readTrialProgress().stamps.building.simulated, true)

  clearTrialProgress()
  assert.equal(readTrialProgress().current, 0)
  assert.equal(globalThis.localStorage.getItem(TRY_STORAGE_KEY), null)
})

test('损坏的本机存档回退到空进度', () => {
  globalThis.localStorage = memoryStorage()
  globalThis.localStorage.setItem(TRY_STORAGE_KEY, '{bad json')
  const progress = readTrialProgress()
  assert.equal(progress.current, 0)
  assert.deepEqual(progress.stamps, {})
})
