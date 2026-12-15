const test = require('node:test');
const assert = require('node:assert/strict');

const { JOURNEY } = require('../src/data/journeyJxauFirstStop');
const {
  buildJourneyState,
  answerJourneyStep,
  landmarkKey,
  stepKey,
  completionKey,
  unlockedStations,
  toStepSet
} = require('../src/services/journey');
const { hintForJourneyStep } = require('../src/services/journeyHint');
const { buildJourneyHintMessages } = require('../src/services/prompts');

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

test('解锁后可直接答题，按顺序解锁下一站', () => {
  const wrong = answerJourneyStep({
    journey: JOURNEY,
    stationId: 'statue',
    stepId: 'quiz',
    answer: 'jiangxi-agricultural',
    journeySteps: []
  });
  assert.equal(wrong.ok, true);
  assert.equal(wrong.correct, false);
  assert.match(wrong.feedback, /线索卡/);

  const correct = answerJourneyStep({
    journey: JOURNEY,
    stationId: 'statue',
    stepId: 'quiz',
    answer: 'jiangxi-industrial',
    journeySteps: []
  });
  assert.equal(correct.correct, true);
  assert.equal(correct.justStamped, true);

  const keys = [stepKey(JOURNEY.id, 'statue', 'quiz')];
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

// ---- 正式路线 AI 提示：用可控制的模拟响应验证返回值与真实调用次数 ----

function withModelEnv(run) {
  const savedKey = process.env.AI_API_KEY;
  const savedMock = process.env.AI_MOCK;
  process.env.AI_API_KEY = 'test-key';
  delete process.env.AI_MOCK;
  return Promise.resolve()
    .then(run)
    .finally(() => {
      if (savedKey === undefined) delete process.env.AI_API_KEY;
      else process.env.AI_API_KEY = savedKey;
      if (savedMock === undefined) delete process.env.AI_MOCK;
      else process.env.AI_MOCK = savedMock;
    });
}

// 轻量 fetch 替身：只实现 llm.requestOnce 用到的字段，避免依赖真实网络
function stubFetch(handler) {
  const original = global.fetch;
  let calls = 0;
  global.fetch = async (...args) => {
    calls += 1;
    return handler(...args);
  };
  return {
    count: () => calls,
    restore: () => {
      global.fetch = original;
    }
  };
}

function chatResponse(payload) {
  return {
    ok: true,
    status: 200,
    text: async () =>
      JSON.stringify({
        model: 'deepseek-chat',
        choices: [{ message: { content: JSON.stringify(payload) } }]
      })
  };
}

test('现场提示：模型可用时真正调用一次，并返回 ai 来源', async () => {
  const statue = JOURNEY.stations[0];
  const step = statue.steps[0];
  let sawMessages = null;
  const stub = stubFetch(async (url, options) => {
    assert.match(String(url), /\/chat\/completions$/);
    sawMessages = JSON.parse(options.body).messages;
    return chatResponse({ hint: '先看线索卡里最早的年份，再读那一行写的是创办还是更名。', focus: '线索卡第一条' });
  });

  try {
    await withModelEnv(async () => {
      const result = await hintForJourneyStep({
        journey: JOURNEY,
        station: statue,
        step,
        level: 2,
        mode: 'onsite'
      });
      assert.equal(result.source, 'ai');
      assert.equal(result.fallback, false);
      assert.equal(result.level, 2);
      assert.ok(result.hint.length > 0);
      assert.ok(result.focus.length > 0);
    });
    assert.equal(stub.count(), 1);

    // 上下文只带本题所需信息：不含答案值、解析与答错反馈
    const context = JSON.stringify(sawMessages);
    assert.ok(!context.includes(step.answer));
    assert.ok(!context.includes(step.explanation.slice(0, 10)));
    assert.ok(!context.includes(step.wrongFeedback.slice(0, 10)));
    assert.ok(!context.includes('marker-002'), '不应把其他站点的资料拼进上下文');
  } finally {
    stub.restore();
  }
});

test('远程试玩提示不消耗模型额度', async () => {
  const stub = stubFetch(async () => chatResponse({ hint: '不该被调用', focus: '' }));
  try {
    await withModelEnv(async () => {
      const result = await hintForJourneyStep({
        journey: JOURNEY,
        station: JOURNEY.stations[1],
        step: JOURNEY.stations[1].steps[0],
        level: 1,
        mode: 'remote'
      });
      assert.equal(result.source, 'preset');
      assert.equal(result.remote, true);
      assert.equal(result.fallback, false);
    });
    assert.equal(stub.count(), 0);
  } finally {
    stub.restore();
  }
});

test('模型泄题或格式异常时回退预置线索并标注原因', async () => {
  const library = JOURNEY.stations[1];
  const step = library.steps[1];
  const cases = [
    { payload: { hint: '正确答案就是 S1–S3 这个区间。', focus: '书架' }, reason: 'AI_LEAK' },
    { payload: { hint: '应该选第一个选项。', focus: '书架' }, reason: 'AI_LEAK' },
    { payload: { hint: '', focus: '书架' }, reason: 'AI_EMPTY' },
    { payload: { hint: '长'.repeat(200), focus: '书架' }, reason: 'AI_TOO_LONG' }
  ];

  for (const item of cases) {
    const stub = stubFetch(async () => chatResponse(item.payload));
    try {
      await withModelEnv(async () => {
        const result = await hintForJourneyStep({
          journey: JOURNEY,
          station: library,
          step,
          level: 2,
          mode: 'onsite'
        });
        assert.equal(result.source, 'preset', item.reason);
        assert.equal(result.fallback, true, item.reason);
        assert.equal(result.reason, item.reason);
        assert.ok(result.hint.length > 0);
        assert.ok(!result.hint.includes('S1–S3') || item.reason !== 'AI_LEAK');
      });
    } finally {
      stub.restore();
    }
  }
});

test('模型超时或 HTTP 失败时仍可拿到预置线索', async () => {
  const statue = JOURNEY.stations[0];
  const step = statue.steps[0];

  const timeoutStub = stubFetch(
    (url, options) =>
      new Promise((resolve, reject) => {
        options.signal.addEventListener('abort', () => {
          const error = new Error('aborted');
          error.name = 'AbortError';
          reject(error);
        });
      })
  );
  try {
    await withModelEnv(async () => {
      const result = await hintForJourneyStep({
        journey: JOURNEY,
        station: statue,
        step,
        level: 1,
        mode: 'onsite',
        timeoutMs: 40
      });
      assert.equal(result.source, 'preset');
      assert.equal(result.reason, 'AI_TIMEOUT');
      assert.ok(result.hint.length > 0);
    });
  } finally {
    timeoutStub.restore();
  }

  const httpStub = stubFetch(async () => ({ ok: false, status: 500, text: async () => 'boom' }));
  try {
    await withModelEnv(async () => {
      const result = await hintForJourneyStep({
        journey: JOURNEY,
        station: statue,
        step,
        level: 1,
        mode: 'onsite'
      });
      assert.equal(result.source, 'preset');
      assert.equal(result.reason, 'AI_HTTP_500');
    });
  } finally {
    httpStub.restore();
  }
});

test('未配置模型时现场提示回退预置线索', async () => {
  const savedKey = process.env.AI_API_KEY;
  const savedMock = process.env.AI_MOCK;
  delete process.env.AI_API_KEY;
  process.env.AI_MOCK = '1';
  try {
    const statue = JOURNEY.stations[0];
    const result = await hintForJourneyStep({
      journey: JOURNEY,
      station: statue,
      step: statue.steps[0],
      level: 1,
      mode: 'onsite'
    });
    assert.equal(result.source, 'preset');
    assert.equal(result.reason, 'AI_NOT_CONFIGURED');
    assert.equal(result.fallback, true);
  } finally {
    if (savedKey === undefined) delete process.env.AI_API_KEY;
    else process.env.AI_API_KEY = savedKey;
    if (savedMock === undefined) delete process.env.AI_MOCK;
    else process.env.AI_MOCK = savedMock;
  }
});

test('提示构造函数只暴露当前站点材料，不含答案与解析字段', () => {
  const statue = JOURNEY.stations[0];
  const step = statue.steps[0];
  const messages = buildJourneyHintMessages({ journey: JOURNEY, station: statue, step, level: 1 });
  const text = JSON.stringify(messages);
  assert.ok(text.includes(statue.landmarkName));
  assert.ok(!text.includes('answer'));
  assert.ok(!text.includes(step.explanation.slice(0, 10)));
  assert.ok(!text.includes('marker-002'));
});

test('三站提示不直接报出正确答案', () => {
  const normalize = (value) => String(value || '').replace(/[\s，。、；：！？,.;:!?「」『』（）()\-—–_/\\]/g, '');
  for (const station of JOURNEY.stations) {
    for (const step of station.steps) {
      const correct = (step.options || []).find(
        (option) => normalize(option.value) === normalize(step.answer)
      );
      const answerLabel = normalize(correct ? correct.label : '');
      const answerValue = normalize(step.answer);
      for (const level of [1, 2]) {
        const hint = normalize(step.hints[level]);
        assert.ok(hint.length > 0, `${station.id}/${step.id} 缺 ${level} 级提示`);
        if (answerLabel.length >= 2) {
          assert.ok(!hint.includes(answerLabel), `${station.id}/${step.id} ${level} 级提示泄题`);
        }
        assert.ok(!hint.includes(answerValue), `${station.id}/${step.id} ${level} 级提示泄题`);
      }
      const feedback = normalize(step.wrongFeedback);
      if (answerLabel.length >= 2) {
        assert.ok(!feedback.includes(answerLabel), `${station.id}/${step.id} 答错反馈泄题`);
      }
    }
  }
});

test('通关时间以键的形式保存，便于纪念卡复用原始时间', () => {
  const iso = '2026-12-01T02:03:04.000Z';
  const steps = JOURNEY.stations.flatMap((station) =>
    station.steps.map((step) => stepKey(JOURNEY.id, station.id, step.id))
  );
  const state = buildJourneyState(JOURNEY, steps);
  assert.equal(state.progress.completed, true);
  assert.equal(state.progress.completedAt, null);

  const withTime = buildJourneyState(JOURNEY, [...steps, completionKey(JOURNEY.id, iso)]);
  assert.equal(withTime.progress.completedAt, iso);
});
