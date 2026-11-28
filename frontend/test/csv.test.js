import test from 'node:test'
import assert from 'node:assert/strict'
import { parseCsv, toCsv } from '../src/utils/csv.js'

test('解析带引号、逗号与换行的 CSV', () => {
  const text = 'name,code,address\r\n"南昌,大学",ncu,"江西省南昌市"\r\n第二学校,no2,"含""引号""地址"'
  const result = parseCsv(text)
  assert.deepEqual(result.headers, ['name', 'code', 'address'])
  assert.equal(result.rows.length, 2)
  assert.equal(result.rows[0].name, '南昌,大学')
  assert.equal(result.rows[1].address, '含"引号"地址')
  assert.equal(result.rows[0].line, 2)
})

test('导出 CSV 自动转义并带 BOM', () => {
  const csv = toCsv([{ name: '南昌,大学', code: 'ncu' }], ['name', 'code'])
  assert.ok(csv.startsWith('\uFEFF'))
  assert.ok(csv.includes('"南昌,大学"'))
})

test('空文本返回空结构', () => {
  assert.deepEqual(parseCsv(''), { headers: [], rows: [] })
})
