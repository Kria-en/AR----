import test from 'node:test'
import assert from 'node:assert/strict'

import {
  normalizeJourneyCard,
  hintSourceLabel,
  hintModeCopy
} from '../src/utils/journeyCard.js'

test('纪念卡包含路线、三枚印章与日期', () => {
  const card = normalizeJourneyCard({
    routeName: '江农第一站',
    nickname: '小林',
    completedAt: '2026-11-30T10:00:00.000Z',
    stamps: [
      { glyph: '史', label: '校史印' },
      { glyph: '书', label: '书海印' },
      { glyph: '知', label: '知行印' }
    ],
    tips: ['先看楼层索引再上楼。']
  })
  assert.equal(card.routeName, '江农第一站')
  assert.equal(card.nickname, '小林')
  assert.deepEqual(
    card.stamps.map((stamp) => stamp.label),
    ['校史印', '书海印', '知行印']
  )
  assert.match(card.dateText, /2026/)
})

test('印章与提示不足三枚时补齐占位', () => {
  const card = normalizeJourneyCard({ stamps: [{ glyph: '史', label: '校史印' }] })
  assert.equal(card.stamps.length, 3)
  assert.equal(card.stamps[2].label, '待盖章')
  assert.equal(card.tips.length, 3)
})

test('提示来源与模式文案如实标注', () => {
  assert.equal(hintSourceLabel({ source: 'ai' }), 'AI 实时提示')
  assert.equal(hintSourceLabel({ remote: true }), '预置提示 · 不调用 AI')
  assert.equal(
    hintSourceLabel({ fallback: true, reason: 'AI_TIMEOUT' }),
    '预置提示 · 模型超时'
  )
  assert.equal(hintModeCopy('remote').label, '预置提示')
  assert.equal(hintModeCopy('onsite').label, '现场向导')
})
