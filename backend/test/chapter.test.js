const test = require('node:test');
const assert = require('node:assert/strict');

const {
  chapterProgress,
  buildTimeline,
  countCompleted,
  normalizeChapterPayload
} = require('../src/services/chapter');

test('章节进度：按已解锁宝藏求交集', () => {
  const chapter = { treasureIds: ['a', 'b', 'c'] };
  assert.deepEqual(chapterProgress(chapter, new Set(['a', 'c'])), {
    total: 3,
    unlocked: 2,
    percent: 67,
    completed: false
  });
  assert.equal(chapterProgress({ treasureIds: [] }, new Set(['a'])).completed, false);
  assert.equal(chapterProgress({ treasureIds: ['a'] }, new Set(['a'])).completed, true);
});

test('章节时间线：前置章节未完成时锁定', () => {
  const chapters = [
    { _id: 'c1', order: 1, treasureIds: ['a'] },
    { _id: 'c2', order: 2, treasureIds: ['b'], requiredChapterId: 'c1' }
  ];
  const locked = buildTimeline(chapters, []);
  assert.equal(locked[0].locked, false);
  assert.equal(locked[1].locked, true);

  const unlocked = buildTimeline(chapters, ['a']);
  assert.equal(unlocked[1].locked, false);
  assert.equal(countCompleted(chapters, ['a']), 1);
});

test('章节参数：合法数据清洗通过，非法数据被拒', () => {
  const ok = normalizeChapterPayload({
    title: ' 第一章 启程 ',
    summary: '从校门出发',
    order: '2',
    treasureIds: ['5f5f5f5f5f5f5f5f5f5f5f5f'],
    storyIntro: '开场',
    storyOutro: '结尾',
    isActive: false
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.title, '第一章 启程');
  assert.equal(ok.value.order, 2);
  assert.equal(ok.value.isActive, false);

  assert.equal(normalizeChapterPayload({ title: '' }).ok, false);
  assert.equal(normalizeChapterPayload({ title: 'x', order: -1 }).ok, false);
  assert.equal(normalizeChapterPayload({ title: 'x', treasureIds: ['bad'] }).ok, false);
  assert.equal(
    normalizeChapterPayload({ title: 'x', requiredChapterId: 'bad' }).ok,
    false
  );
});
