import test from 'node:test'
import assert from 'node:assert/strict'

// 最小存储桩：api.js 通过 authStorage 读取登录态与校区
function createStorage() {
  const map = new Map()
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key)
  }
}

globalThis.sessionStorage = createStorage()
globalThis.localStorage = createStorage()
globalThis.window = { location: { pathname: '/', search: '' } }

let fetchCount = 0
let responders = {}

globalThis.fetch = async (url) => {
  fetchCount += 1
  const path = String(url).replace('/api', '')
  const responder = responders[path] || (() => ({ path, count: fetchCount }))
  return {
    ok: true,
    status: 200,
    text: async () => JSON.stringify(responder())
  }
}

const { api } = await import('../src/services/api.js')

function reset(school = 'test-school') {
  fetchCount = 0
  responders = {}
  sessionStorage.setItem('schoolId', school)
}

test('列表接口短时间内复用缓存，只发一次请求且返回副本', async () => {
  reset('cache-read')
  const first = await api.treasures.list()
  const second = await api.treasures.list()
  assert.equal(fetchCount, 1)
  assert.deepEqual(first, second)
  // 返回副本：调用方就地修改不会污染缓存
  assert.notEqual(first, second)
})

test('写操作后缓存失效，读取会重新请求', async () => {
  reset('cache-write')
  await api.treasures.list()
  assert.equal(fetchCount, 1)
  await api.treasures.create({ name: '新宝藏' })
  await api.treasures.list()
  assert.equal(fetchCount, 3)
})

test('个人数据与通知类接口不缓存', async () => {
  reset('cache-private')
  await api.users.me()
  await api.users.me()
  await api.notifications.list()
  await api.notifications.list()
  assert.equal(fetchCount, 4)
})

test('切换校区后不会命中上一个校区的缓存', async () => {
  reset('school-a')
  await api.treasures.list()
  sessionStorage.setItem('schoolId', 'school-b')
  await api.treasures.list()
  assert.equal(fetchCount, 2)
})
