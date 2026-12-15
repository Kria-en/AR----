import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import {
  ROUTE_STATIONS,
  TRY_SAMPLES,
  samplesForStation,
  stationById,
  stationLandmark,
  normalizeTrialProgress,
  readTrialProgress,
  stampTrialProgress,
  writeTrialProgress,
  clearTrialProgress,
  canUseWebGL,
  TRY_STORAGE_KEY
} from '../src/services/journeyTrial.js'

const SOURCE = readFileSync(
  fileURLToPath(new URL('../src/services/journeyTrial.js', import.meta.url)),
  'utf8'
)

const normalize = (value) =>
  String(value === undefined || value === null ? '' : value).replace(
    /[\s，。、；：！？,.;:!?「」『』“”"'（）()《》\-—–_/\\|｜]/g,
    ''
  )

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

test('每题只保留一套 hints，不再出现后定义覆盖前一份', () => {
  const steps = ROUTE_STATIONS.reduce((sum, station) => sum + station.steps.length, 0)
  const declared = SOURCE.match(/^\s*hints:\s*\{/gm) || []
  assert.equal(declared.length, steps, 'hints 出现次数应与题目数量一致')
})

test('分级提示与答错反馈都不直接报出正确答案', () => {
  for (const station of ROUTE_STATIONS) {
    for (const step of station.steps) {
      const answerLabel = normalize(step.options[step.answer])
      const answerValue = normalize(step.options[step.answer])
      assert.ok(answerLabel.length > 0)
      for (const level of [1, 2]) {
        const hint = normalize(step.hints[level])
        assert.ok(!hint.includes(answerLabel), `${station.id}/${step.id} ${level} 级提示泄题`)
      }
      const feedback = normalize(step.wrongFeedback || '')
      if (feedback) {
        assert.ok(
          !feedback.includes(answerValue) || answerValue.length <= 1,
          `${station.id}/${step.id} 答错反馈泄题`
        )
      }
    }
  }
})

test('正确答案不再固定在第一项，区间题保留自然顺序', () => {
  const statue = stationById('statue')
  assert.equal(statue.steps[0].answer, 1)
  assert.equal(statue.steps[0].options[1], '江西实业学堂')

  const library = stationById('library')
  assert.equal(library.steps[0].options[library.steps[0].answer], 'S3-62/17')
  // 书架与楼层保留自然顺序，只把错项位置固定下来，重渲染不会跳位
  assert.deepEqual(library.steps[1].options, [
    'S1–S3（农学与农业基础）',
    'S4–S6（植物保护与园艺）',
    'S7–S9（畜牧与水产）'
  ])
  assert.deepEqual(stationById('building').steps[0].options, ['2 楼', '3 楼', '4 楼', '5 楼'])
})

test('答题时可原地查看线索卡、馆藏卡与楼层索引', () => {
  assert.equal(stationById('statue').content.type, 'clue')
  assert.ok(stationById('statue').content.facts.length > 0)
  assert.equal(stationById('library').content.type, 'catalog')
  assert.ok(stationById('library').content.fields.some((field) => field.label === '索书号'))
  assert.equal(stationById('building').content.type, 'floorIndex')
  assert.ok(stationById('building').content.rows.length > 0)
})

test('每站完成后可带走一条本站技巧', () => {
  for (const station of ROUTE_STATIONS) {
    assert.ok(station.tip && station.tip.length > 4, `${station.id} 缺本站技巧`)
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

test('进度不连续时不跳站，只从第一个未完成的站点继续', () => {
  globalThis.localStorage = memoryStorage()
  const broken = normalizeTrialProgress({
    version: 1,
    stamps: { building: { at: '2026-12-01T00:00:00.000Z' } }
  })
  assert.equal(broken.current, 0)
  assert.ok(broken.stamps.building)
})

test('存储不可用时如实标记未持久化，当前页面仍可继续', () => {
  globalThis.localStorage = {
    getItem: () => null,
    setItem: () => {
      throw new Error('QuotaExceededError')
    },
    removeItem: () => {}
  }
  const result = stampTrialProgress(normalizeTrialProgress(null), 'statue', {})
  assert.equal(result.persisted, false)
  assert.equal(result.current, 1)

  globalThis.localStorage = memoryStorage()
  const ok = writeTrialProgress(normalizeTrialProgress(null))
  assert.equal(ok.persisted, true)
})

test('试玩进度不写入登录信息与校区偏好', () => {
  globalThis.localStorage = memoryStorage()
  globalThis.localStorage.setItem('token', 'keep-me')
  globalThis.localStorage.setItem('schoolId', 'school-1')
  clearTrialProgress()
  assert.equal(globalThis.localStorage.getItem('token'), 'keep-me')
  assert.equal(globalThis.localStorage.getItem('schoolId'), 'school-1')
})

test('无 WebGL 环境可判定，用于展示简化开箱', () => {
  assert.equal(typeof canUseWebGL(), 'boolean')
})
