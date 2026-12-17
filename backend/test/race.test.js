const test = require('node:test');
const assert = require('node:assert/strict');

const { aggregateRaceTeams } = require('../src/services/race');

test('竞赛聚合：同一宝藏多人解锁只计一次并按积分排序', () => {
  const teams = [
    { _id: 't1', name: '一队', code: 'AAAA', members: [{ _id: 'u1' }, { _id: 'u2' }] },
    { _id: 't2', name: '二队', code: 'BBBB', members: [{ _id: 'u3' }] }
  ];
  const rows = [
    { _id: 'u1', treasureId: 'a', points: 10, createdAt: '2026-01-01T00:00:10.000Z' },
    // 组队共享解锁：队友解锁同一宝藏会再写一条事件，队伍进度只应计一次
    { _id: 'u2', treasureId: 'a', points: 10, createdAt: '2026-01-01T00:00:12.000Z' },
    { _id: 'u2', treasureId: 'b', points: 20, createdAt: '2026-01-01T00:00:20.000Z' },
    { _id: 'u3', treasureId: 'c', points: 50, createdAt: '2026-01-01T00:00:15.000Z' },
    { _id: 'u3', treasureId: 'd', points: 5, createdAt: '2026-01-01T00:00:25.000Z' }
  ];
  const ranking = aggregateRaceTeams(teams, rows, { startAt: '2026-01-01T00:00:00.000Z' });
  assert.equal(ranking[0].teamId, 't2');
  assert.equal(ranking[0].rank, 1);
  assert.equal(ranking[0].unlocks, 2);
  assert.equal(ranking[0].points, 55);
  assert.equal(ranking[1].teamId, 't1');
  assert.equal(ranking[1].rank, 2);
  // 宝藏 a 被两名队员解锁，只计一个点位；分数取该点位的事件分数，不随人数累加
  assert.equal(ranking[1].unlocks, 2);
  assert.equal(ranking[1].points, 30);
  assert.equal(ranking[1].memberCount, 2);
});

test('竞赛聚合：成员以字符串存储时也能匹配', () => {
  const ranking = aggregateRaceTeams(
    [{ _id: 't1', name: '一队', members: ['u1'] }],
    [{ _id: 'u1', unlocks: 1, points: 5 }]
  );
  assert.equal(ranking[0].unlocks, 1);
  assert.equal(ranking[0].points, 5);
});

test('竞赛聚合：无事件时全部为 0 且名次稳定', () => {
  const ranking = aggregateRaceTeams(
    [
      { _id: 't1', name: 'B 队', members: [] },
      { _id: 't2', name: 'A 队', members: [] }
    ],
    []
  );
  assert.equal(ranking.length, 2);
  assert.ok(ranking.every((team) => team.unlocks === 0 && team.points === 0));
  assert.deepEqual(
    ranking.map((team) => team.rank),
    [1, 2]
  );
});
