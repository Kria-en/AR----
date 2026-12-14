import test from 'node:test'
import assert from 'node:assert/strict'
import {
  PROVINCES,
  UNSET_PROVINCE,
  groupSchoolsByProvince,
  matchesSchoolQuery,
  provinceOptions,
  schoolsMissingProvince
} from '../src/utils/provinces.js'

test('省份列表包含 34 个省级行政区', () => {
  assert.equal(PROVINCES.length, 34)
  assert.ok(PROVINCES.includes('江西省'))
})

test('按省份分组：标准省份在前，未设置地区固定最后', () => {
  const groups = groupSchoolsByProvince([
    { name: 'A', province: '江苏省' },
    { name: 'B', province: '' },
    { name: 'C', province: '江西省' },
    { name: 'D', province: '江西省' }
  ])
  assert.deepEqual(
    groups.map((group) => group.province),
    ['江苏省', '江西省', UNSET_PROVINCE]
  )
  assert.equal(groups[1].items.length, 2)
})

test('筛选下拉只列出已使用省份并保持标准顺序', () => {
  const options = provinceOptions([
    { province: '江西省' },
    { province: '北京市' },
    { province: '' },
    { province: '江西省' }
  ])
  assert.deepEqual(options, ['北京市', '江西省'])
})

test('搜索匹配名称、编码、地址与管理员账号', () => {
  const school = {
    name: '江西农业大学',
    code: 'jxau',
    address: '江西省南昌市',
    admin: { username: 'jxau_admin', nickname: '农大管理员' }
  }
  assert.equal(matchesSchoolQuery(school, '农业'), true)
  assert.equal(matchesSchoolQuery(school, 'JXAU'), true)
  assert.equal(matchesSchoolQuery(school, '南昌'), true)
  assert.equal(matchesSchoolQuery(school, 'jxau_admin'), true)
  assert.equal(matchesSchoolQuery(school, '不存在'), false)
  assert.equal(matchesSchoolQuery(school, '  '), true)
})

test('缺少省份但有地址的校区才会进入补齐队列', () => {
  const list = schoolsMissingProvince([
    { _id: '1', province: '', address: '江西省南昌市' },
    { _id: '2', province: '江西省', address: '江西省南昌市' },
    { _id: '3', province: '', address: '   ' }
  ])
  assert.deepEqual(list.map((item) => item._id), ['1'])
})
