import test from 'node:test'
import assert from 'node:assert/strict'
import { isEmail, normalizeEmail } from '../src/utils/email.js'

test('邮箱统一小写并去掉首尾空格', () => {
  assert.equal(normalizeEmail('  Student@Example.COM '), 'student@example.com')
})

test('合法邮箱通过校验', () => {
  assert.equal(isEmail('stu001@jxau.edu.cn'), true)
  assert.equal(isEmail('a.b-c@mail.example.com'), true)
})

test('非法邮箱被拒绝', () => {
  ;['', '   ', 'abc', 'a@b', 'a b@c.com', 'x@y.c', null, undefined].forEach((value) => {
    assert.equal(isEmail(value), false)
    assert.equal(normalizeEmail(value), '')
  })
})
