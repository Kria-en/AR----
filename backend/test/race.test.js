const test = require('node:test');
const assert = require('node:assert/strict');

const { aggregateRaceTeams } = require('../src/services/race');

test('竞赛聚合：按队员解锁数求和并排序', () => {
  const teams = [
    { _id: 't1', name: '一队', code: 'AAAA', members: [{ _id: 'u1' }, { _id: 'u2' }] },
    { _id: 't2', name: '二队', code: 'BBBB', members: [{ _id: 'u3' }] }
  ];
  const rows = [
    { _id: 'u1', unlocks: 2, points: 30 },
    { _id: 'u2', unlocks: 1, points: 10 },
    { _id: 'u3', unlocks: 4, points: 50 }
  ];
  const ranking = aggregateRaceTeams(teams, rows);
  assert.equal(ranking[0].teamId, 't2');
  assert.equal(ranking[0].rank, 1);
  assert.equal(ranking[0].unlocks, 4);
  assert.equal(ranking[1].teamId, 't1');
  assert.equal(ranking[1].unlocks, 3);
  assert.equal(ranking[1].points, 40);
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
