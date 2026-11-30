const test = require('node:test');
const assert = require('node:assert/strict');

const { JOURNEY } = require('../src/data/journeyJxauFirstStop');
const {
  buildJourneyState,
  answerJourneyStep,
  landmarkKey,
  stepKey,
  unlockedStations,
  toStepSet
} = require('../src/services/journey');
const { hintForJourneyStep } = require('../src/services/journeyHint');

const MARK = (stationId) => landmarkKey(JOURNEY.id, stationId);

test('三站印章命名', () => {
  const labels = JOURNEY.stations.map((station) => station.stamp.label);
  assert.deepEqual(labels, ['校史印', '书海印', '知行印']);
});

test('综合楼单步判断楼层', () => {
  const building = JOURNEY.stations.find((station) => station.id === 'building');
  assert.deepEqual(
    building.steps.map((step) => step.id),
    ['floor']
  );
  assert.equal(building.steps[0].answer, '3F');
  assert.ok(building.content.rows.length > 0);
});

test('图书馆两步：索书号与书架区间', () => {
  const library = JOURNEY.stations.find((station) => station.id === 'library');
  assert.deepEqual(
    library.steps.map((step) => step.id),
    ['callno', 'shelf']
  );
  const shelf = library.steps.find((step) => step.id === 'shelf');
  assert.match(shelf.wrongFeedback, /数字区间/);
});

test('路线首页不提前下发答案与解析', () => {
  const state = buildJourneyState(JOURNEY, []);
  const statue = state.stations[0];
  assert.equal(statue.steps[0].answered, false);
  assert.equal(statue.steps[0].explanation, undefined);
  assert.equal(statue.steps[0].answer, undefined);
  assert.equal(statue.stamp.label, '校史印');
});

test('未识别地标不能答题；识别后按顺序解锁', () => {
  const blocked = answerJourneyStep({
    journey: JOURNEY,
    stationId: 'statue',
    stepId: 'quiz',
    answer: 'jiangxi-industrial',
    journeySteps: []
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.code, 'LANDMARK_REQUIRED');

  const wrong = answerJourneyStep({
    journey: JOURNEY,
    stationId: 'statue',
    stepId: 'quiz',
    answer: 'jiangxi-agricultural',
    journeySteps: [MARK('statue')]
  });
  assert.equal(wrong.ok, true);
  assert.equal(wrong.correct, false);
  assert.match(wrong.feedback, /线索卡/);

  const correct = answerJourneyStep({
    journey: JOURNEY,
    stationId: 'statue',
    stepId: 'quiz',
    answer: 'jiangxi-industrial',
    journeySteps: [MARK('statue')]
  });
  assert.equal(correct.correct, true);
  assert.equal(correct.justStamped, true);

  const keys = [MARK('statue'), stepKey(JOURNEY.id, 'statue', 'quiz')];
  const unlocked = unlockedStations(JOURNEY, toStepSet(keys));
  assert.deepEqual(unlocked, [true, true, false]);
});

test('图书馆与综合楼可按自身地标依次完成全部步骤', () => {
  const libraryKeys = [MARK('statue'), stepKey(JOURNEY.id, 'statue', 'quiz')];
  const callno = answerJourneyStep({
    journey: JOURNEY,
    stationId: 'library',
    stepId: 'callno',
    answer: 'S3-62/17',
    journeySteps: [...libraryKeys, MARK('library')]
  });
  assert.equal(callno.correct, true);
  libraryKeys.push(stepKey(JOURNEY.id, 'library', 'callno'));

  const shelf = answerJourneyStep({
    journey: JOURNEY,
    stationId: 'library',
    stepId: 'shelf',
    answer: 'shelf-s1-s3',
    journeySteps: [...libraryKeys, MARK('library')]
  });
  assert.equal(shelf.correct, true);
  assert.equal(shelf.stationCompleted, true);
  libraryKeys.push(stepKey(JOURNEY.id, 'library', 'shelf'));

  const floor = answerJourneyStep({
    journey: JOURNEY,
    stationId: 'building',
    stepId: 'floor',
    answer: '3F',
    journeySteps: [...libraryKeys, MARK('building')]
  });
  assert.equal(floor.correct, true);
  assert.equal(floor.stationCompleted, true);
  assert.equal(floor.justStamped, true);
});

test('已完成站点可以回顾，重复提交不重复盖章', () => {
  const steps = [
    MARK('statue'),
    stepKey(JOURNEY.id, 'statue', 'quiz')
  ];
  const again = answerJourneyStep({
    journey: JOURNEY,
    stationId: 'statue',
    stepId: 'quiz',
    answer: '江西实业学堂',
    journeySteps: steps
  });
  assert.equal(again.correct, true);
  assert.equal(again.alreadyStamped, true);
  assert.equal(again.justStamped, false);
});

test('远程提示直接返回预置线索并标注来源', async () => {
  const statue = JOURNEY.stations[0];
  const step = statue.steps[0];
  const result = await hintForJourneyStep({
    journey: JOURNEY,
    station: statue,
    step,
    level: 1,
    mode: 'remote'
  });
  assert.equal(result.ok, true);
  assert.equal(result.remote, true);
  assert.equal(result.source, 'preset');
  assert.ok(result.hint.length > 0);
});
