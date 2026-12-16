import test from 'node:test'
import assert from 'node:assert/strict'

import {
  REQUIRED_STATIONS,
  buildTrialRoute,
  buildSchoolTrialRoute,
  isJxauSchool,
  officialTrialRoute
} from '../src/services/trialRoute.js'
import { createTrialStore } from '../src/services/trialStore.js'
import { TRY_STORAGE_KEY, ROUTE_STATIONS } from '../src/services/journeyTrial.js'

function memoryStorage() {
  const map = new Map()
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key)
  }
}

const otherSchool = { _id: 'school-2', name: '江西师范大学（瑶湖校区）' }

function landmark(id, name, extra = {}) {
  return {
    _id: id,
    markerId: `m-${id}`,
    name,
    description: `${name}是本校区的标志性建筑之一。走到门前就能看到名称牌。`,
    landmarkImages: [`https://cdn.example.com/${id}.jpg`],
    recognitionThreshold: 0.66,
    recognitionRadius: 160,
    location: { lat: 28.68, lng: 115.85 },
    ...extra
  }
}

const landmarks = [
  landmark('a', '瑶湖图书馆'),
  landmark('b', '方荫楼'),
  landmark('c', '先骕广场'),
  landmark('d', '白鹿厅')
]

test('江农校区仍使用官方三站示例', () => {
  assert.equal(isJxauSchool({ name: '江西农业大学（东区）' }), true)
  const route = buildTrialRoute({ school: { _id: 'jxau', name: '江西农业大学（东区）' }, landmarks })
  assert.equal(route.kind, 'official')
  assert.equal(route.routeName, '江农第一站')
  assert.equal(route.storageKey, TRY_STORAGE_KEY)
  assert.deepEqual(
    route.stations.map((station) => station.id),
    ROUTE_STATIONS.map((station) => station.id)
  )
})

test('其他校区按本校宝藏点生成三站', () => {
  const route = buildTrialRoute({ school: otherSchool, landmarks })
  assert.equal(route.kind, 'school')
  assert.equal(route.stations.length, REQUIRED_STATIONS)
  assert.deepEqual(
    route.stations.map((station) => station.name),
    ['瑶湖图书馆', '方荫楼', '先骕广场']
  )
  assert.equal(route.routeName, '江西师范大学三站试玩')
  assert.equal(route.storageKey, 'trial_route_v1_school-2')
  assert.ok(!route.routeName.includes('江农'))
  assert.ok(!String(route.cardMeta.footerText).includes('江农'))
})

test('生成的站点带参考图、地标资料与可判分的题目', () => {
  const route = buildSchoolTrialRoute({ school: otherSchool, landmarks })
  for (const station of route.stations) {
    assert.ok(station.referenceImages.length > 0)
    assert.equal(station.content.type, 'brief')
    assert.ok(station.content.text.length > 4)
    assert.equal(station.steps.length, 1)
    const step = station.steps[0]
    assert.equal(step.options[step.answer], station.name)
    assert.equal(step.options.length, 4)
    // 提示与答错反馈不直接写出答案
    assert.ok(!step.hints[1].includes(station.name))
    assert.ok(!step.wrongFeedback.includes(station.name))
  }
})

test('正确答案不固定在第一项，且顺序稳定可复现', () => {
  const first = buildSchoolTrialRoute({ school: otherSchool, landmarks })
  const second = buildSchoolTrialRoute({ school: otherSchool, landmarks })
  assert.deepEqual(
    first.stations.map((station) => station.steps[0].options),
    second.stations.map((station) => station.steps[0].options)
  )
  const answers = first.stations.map((station) => station.steps[0].answer)
  assert.ok(answers.some((answer) => answer !== 0), '正确答案不应全部落在第一项')
})

test('每站样张覆盖参考图与非地标画面', () => {
  const route = buildSchoolTrialRoute({ school: otherSchool, landmarks })
  for (const station of route.stations) {
    const samples = route.samplesFor(station.id)
    assert.ok(samples.some((sample) => sample.image === station.referenceImages[0]))
    assert.ok(samples.some((sample) => sample.kind === 'distractor'))
  }
})

test('宝藏点不足三处时给出未开放状态', () => {
  const route = buildSchoolTrialRoute({ school: otherSchool, landmarks: landmarks.slice(0, 2) })
  assert.equal(route.kind, 'insufficient')
  assert.equal(route.count, 2)
  assert.equal(route.stations.length, 0)
})

test('缺参考图的宝藏点不参与生成', () => {
  const mixed = [landmark('a', '瑶湖图书馆'), { _id: 'x', name: '没有参考图的地标' }]
  const route = buildSchoolTrialRoute({ school: otherSchool, landmarks: mixed })
  assert.equal(route.kind, 'insufficient')
  assert.equal(route.count, 1)
})

test('不同校区的试玩存档互不覆盖', () => {
  globalThis.localStorage = memoryStorage()
  const schoolRoute = buildSchoolTrialRoute({ school: otherSchool, landmarks })
  const schoolStore = createTrialStore({
    storageKey: schoolRoute.storageKey,
    stationIds: schoolRoute.stations.map((station) => station.id)
  })
  const officialStore = createTrialStore({
    storageKey: officialTrialRoute().storageKey,
    stationIds: ROUTE_STATIONS.map((station) => station.id)
  })

  officialStore.clear()
  schoolStore.clear()
  const stamped = schoolStore.stamp(schoolStore.read(), schoolRoute.stations[0].id, { score: 0.8 })
  assert.equal(stamped.current, 1)
  assert.equal(schoolStore.read().current, 1)
  // 官方路线进度不受影响
  assert.equal(officialStore.read().current, 0)
  assert.equal(globalThis.localStorage.getItem(TRY_STORAGE_KEY), null)
})
