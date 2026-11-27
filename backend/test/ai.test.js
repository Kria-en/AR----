// AI 服务层单测：不依赖网络，不依赖 MongoDB。
// 运行：cd backend && npm test
process.env.AI_MOCK = '1';
delete process.env.AI_API_KEY;

const test = require('node:test');
const assert = require('node:assert/strict');

const { normalizeAnswer, isAnswerCorrect, isExactAnswer } = require('../src/services/answerMatch');
const { extractJson, extractContent, AIError } = require('../src/services/llm');
const { mockDraft, mockJudge, mockGuide } = require('../src/services/aiMock');
const {
  validateDraft,
  sanitizeDraft,
  generateDraft,
  judgeAnswer,
  guideReply,
  status
} = require('../src/services/aiContent');

const treasure = {
  _id: 't1',
  markerId: 'marker-001',
  name: '校史馆前雕像',
  description: '校园创始人的雕像，记录着学校的起源',
  storyFragment: '1920 年，第一任校长在这里埋下奠基石。',
  difficulty: 2
};

test('答案归一化忽略大小写、空白与标点', () => {
  assert.equal(normalizeAnswer('  送 别，'), '送别');
  assert.equal(normalizeAnswer('1920 年'), '1920年');
});

test('数字等价与合理包含判对', () => {
  assert.equal(isAnswerCorrect('1920年', '1920'), true);
  assert.equal(isAnswerCorrect('图书馆门口', '图书馆'), true);
  assert.equal(isAnswerCorrect('樱花大道', '樱花'), true);
});

test('中文数字与阿拉伯数字等价', () => {
  assert.equal(isAnswerCorrect('三分钟', '3分钟'), true);
  assert.equal(isAnswerCorrect('第七个', '第7个'), true);
  assert.equal(isAnswerCorrect('十年', '10年'), true);
  assert.equal(isAnswerCorrect('二十三年', '23年'), true);
  assert.equal(isAnswerCorrect('十二', '12'), true);
});

test('单字答案与不相关答案不判对', () => {
  assert.equal(isAnswerCorrect('学校', '是'), false);
  assert.equal(isAnswerCorrect('校史馆前雕像', '体育馆'), false);
  assert.equal(isAnswerCorrect('', '任何答案'), false);
});

test('选择题严格匹配，不做包含匹配', () => {
  assert.equal(isExactAnswer('送别', ' 送别 '), true);
  assert.equal(isExactAnswer('送别', '送别歌'), false);
});

test('extractJson 兼容代码块、前后夹杂文字与空行', () => {
  const fenced = '```json\n{"a": 1}\n```';
  assert.deepEqual(extractJson(fenced), { a: 1 });

  const chatty = '好的，这是结果：\n{"a": 2}\n希望有帮助。';
  assert.deepEqual(extractJson(chatty), { a: 2 });
});

test('extractJson 对非法内容抛出 AI_BAD_JSON', () => {
  assert.throws(() => extractJson('没有 JSON'), (error) => {
    assert.ok(error instanceof AIError);
    assert.equal(error.code, 'AI_BAD_JSON');
    return true;
  });
  assert.throws(() => extractJson('[1,2,3]'), AIError);
});

test('extractContent 兼容字符串与分段内容', () => {
  assert.equal(extractContent({ choices: [{ message: { content: 'hello' } }] }), 'hello');
  assert.equal(
    extractContent({ choices: [{ message: { content: [{ type: 'text', text: '你' }, { type: 'text', text: '好' }] } }] }),
    '你好'
  );
  assert.throws(() => extractContent({ choices: [{}] }), AIError);
});

test('合法 draft 通过校验', () => {
  const result = validateDraft(mockDraft(treasure));
  assert.equal(result.ok, true, result.errors.join('；'));
  assert.equal(result.draft.tasks.length, 3);
  assert.deepEqual(
    result.draft.tasks.map((task) => task.type),
    ['quiz', 'puzzle', 'spot']
  );
});

test('非法 draft 给出具体错误', () => {
  const draft = mockDraft(treasure);
  draft.tasks = draft.tasks.slice(0, 2);
  draft.tasks[0].answer = '不在选项里的答案';
  const result = validateDraft(draft);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((message) => message.includes('3 条')));
  assert.ok(result.errors.some((message) => message.includes('不在选项中')));
});

test('sanitizeDraft 截断超长字段并补默认值', () => {
  const cleaned = sanitizeDraft({
    persona: { name: '很'.repeat(50), title: '', knowledge: ['a', 'b'] },
    storyFragment: '长'.repeat(500),
    tasks: [{ type: 'unknown', question: '问'.repeat(300), answer: '答'.repeat(200) }]
  });
  assert.equal(cleaned.persona.name.length, 20);
  assert.equal(cleaned.storyFragment.length, 200);
  assert.equal(cleaned.tasks[0].type, 'puzzle');
  assert.equal(cleaned.tasks[0].rewardPoints, 10);
  assert.equal(cleaned.tasks[0].difficulty, 2);
});

test('未知地标使用通用人格', () => {
  const draft = mockDraft({ markerId: 'marker-999', name: '实验楼', description: '做实验的地方', difficulty: 4 });
  assert.equal(draft.persona.name, '小寻');
  assert.equal(validateDraft(draft).ok, true);
});

test('mock 模式下 generateDraft 返回可用内容', async () => {
  const result = await generateDraft(treasure);
  assert.equal(result.provider, 'mock');
  assert.equal(validateDraft(result.draft).ok, true);
});

test('mock 判题：数字等价判对，答错给提示', async () => {
  const task = { type: 'puzzle', answer: '1920年', hint: '建校初期', explanation: '建校于 1920 年' };
  const right = await judgeAnswer({ task, answer: '1920' });
  assert.equal(right.correct, true);
  assert.equal(right.judgedBy, 'mock');

  const wrong = await judgeAnswer({ task, answer: '1888' });
  assert.equal(wrong.correct, false);
  assert.ok(wrong.feedback.length > 0);
});

test('mock 向导返回角色化回复与建议问题', async () => {
  const persona = mockDraft(treasure).persona;
  const story = await guideReply({ treasure, persona, question: '这里有什么故事？' });
  assert.ok(story.reply.length > 0);
  assert.equal(story.provider, 'mock');
  assert.ok(Array.isArray(story.suggestions) && story.suggestions.length >= 3);
});

test('未配置 Key 时状态为 mock', () => {
  const state = status();
  assert.equal(state.configured, false);
  assert.equal(state.mock, true);
  assert.equal(state.model, 'mock');
});
