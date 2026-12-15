// 「江农第一站」第一阶段内容：面向江西农业大学东区新生的三站探索路线。
// 内容按稳定 markerId 与现有地标绑定；馆藏卡与楼层索引均为教学示例，非真实馆藏/楼层数据。
const SOURCES = {
  intro: {
    label: '江西农业大学官网《学校简介》',
    url: 'https://www.jxau.edu.cn/xqzl/xxjj.htm'
  },
  intro2021: {
    label: '江西农业大学信息公开网《2021年江西农业大学简介》',
    url: 'https://xiaoban.jxau.edu.cn/xxgk/info/1020/1027.htm'
  },
  charter: {
    label: '江西农业大学信息公开网《江西农业大学章程》',
    url: 'https://xiaoban.jxau.edu.cn/xxgk/info/1018/1021.htm'
  }
};

const JOURNEY = {
  id: 'jxau-first-stop',
  title: '江农第一站',
  subtitle: '新生校园探索手册 · 东区三站',
  description:
    '用三个真实地标，学会三件事：读懂校史、找到一本书、找到一间教室。每完成一站，就在手册上盖一枚印章。',
  coverNote: '本手册为江西农业大学东区新生校园探索活动而设计。',
  completionTitle: '通关 · 江农第一站',
  completionText:
    '三枚印章已经集齐。你已经知道江农从哪里来，也学会了在图书馆找书、在综合楼找教室。接下来，带着这本手册去认识更多校园角落吧。',
  nextStageHint:
    '下一阶段将接入真实地标识别：走近地标完成 AR 识别后，系统会触发「完成地标识别」事件，再进入本站任务。',
  disclaimer:
    '校史事实均来自江西农业大学官方公开信息；图书馆馆藏卡、书架区间与综合楼楼层索引均为教学示例，不代表真实馆藏与楼层安排。',
  // 复用现有 AI 向导「稼穑先生」的人格，只服务本路线的分级提示
  guide: {
    name: '稼穑先生',
    title: '江农第一站向导',
    tone: '温厚、耐心，只给观察线索，不直接报答案',
    greeting: '别急着选答案。先看看眼前的地标，我一步一步带你找线索。'
  },
  // 纪念卡上的三条校园提示，分别来自本路线三站的站点技巧
  campusTips: [
    '读懂校史先看年份：分清「创办」和「更名」，题目问的是创办时的名字。',
    '在图书馆找书，先查索书号，再按分类号去对应书架区间。',
    '先看楼层索引再上楼：教室号第一位数字，通常就是楼层。'
  ],
  stations: [
    {
      id: 'statue',
      order: 1,
      markerId: 'marker-001',
      landmarkName: '农大先贤雕像',
      title: '校史广场',
      eyebrow: 'STATION 01',
      stamp: { key: 'history', glyph: '史', label: '校史印' },
      taskSummary: '读校史线索卡，完成一道校史选择题',
      tip: '读懂校史先看年份：分清「创办」和「更名」。',
      intro:
        '校史广场中央，青铜雕像手执书卷。它守着的不是一个人的名字，而是一所学校从 1905 年走来的路。',
      content: {
        type: 'clue',
        badge: '正式校史 · 附出处',
        title: '校史线索卡',
        lead: '先读下面几条校史，再回答卡片下方的问题。',
        facts: [
          {
            official: true,
            text: '学校办学溯源于 1905 年创立的江西实业学堂。',
            source: SOURCES.intro
          },
          {
            official: true,
            text: '1908 年，学堂更名为江西高等农业学堂。',
            source: SOURCES.intro2021
          },
          {
            official: true,
            text: '1958 年，学校创办江西共产主义劳动大学总校。',
            source: SOURCES.intro
          },
          {
            official: true,
            text: '1980 年，学校更名为江西农业大学。',
            source: SOURCES.intro
          },
          {
            official: true,
            text: '学校章程规定，校训为「团结、勤奋、求实、创新」，并传承「厚德博学、抱朴守真」的精神。',
            source: SOURCES.charter
          }
        ]
      },
      steps: [
        {
          id: 'quiz',
          title: '校史选择题',
          prompt: '根据校史线索卡，江西农业大学的办学源头是 1905 年创办的哪所学堂？',
          options: [
            { value: 'jiangxi-agricultural', label: '江西高等农业学堂' },
            { value: 'jiangxi-industrial', label: '江西实业学堂' },
            { value: 'jiangxi-agri-college', label: '江西农学院' },
            { value: 'communist-labor', label: '江西共产主义劳动大学' }
          ],
          answer: 'jiangxi-industrial',
          hint: '线索卡第一条写的就是办学源头，先看年份。',
          guideFocus: '雕像基座铭文与校史线索卡第一条',
          hints: {
            1: '先看校史线索卡上最早的年份，读那一行写的是什么。',
            2: '分清「创办」和「更名」：题目问的是最早创办时的校名，不是后来更名后的名字。'
          },
          wrongFeedback: '还不正确。回到线索卡第一条，先找出最早的年份，再看那一行写的是创办还是更名。',
          explanation:
            '1905 年创办的江西实业学堂，是学校办学的源头；1908 年才更名为江西高等农业学堂。',
          sources: [SOURCES.intro, SOURCES.intro2021]
        }
      ]
    },
    {
      id: 'library',
      order: 2,
      markerId: 'marker-002',
      landmarkName: '东区图书馆',
      title: '借阅第一课',
      eyebrow: 'STATION 02',
      stamp: { key: 'library', glyph: '书', label: '书海印' },
      taskSummary: '从模拟馆藏卡找出索书号，再匹配书架区间',
      tip: '找书先查索书号，再按分类号去对应书架区间。',
      intro:
        '图书馆里，每本书都有自己的坐标。先读懂索书号，再去对应的书架区间，就能少走很多弯路。',
      content: {
        type: 'catalog',
        badge: '模拟馆藏卡 · 教学示例',
        title: '模拟馆藏卡',
        note: '本卡为教学演示用模拟馆藏卡，不是真实馆藏记录。',
        fields: [
          { label: '书名', value: '《赣鄱农书选读》' },
          { label: '责任者', value: '编写组（示例）' },
          { label: '索书号', value: 'S3-62/17' },
          { label: '馆藏地', value: '东区图书馆 3F · 农业科学区（示例）' },
          { label: '状态', value: '可借（示例）' }
        ],
        shelves: [
          {
            value: 'shelf-s1-s3',
            range: 'S1–S3',
            name: '农学与农业基础',
            note: '作物栽培、农学总论等'
          },
          {
            value: 'shelf-s4-s6',
            range: 'S4–S6',
            name: '植物保护与园艺',
            note: '病虫害防治、果树蔬菜等'
          },
          {
            value: 'shelf-s7-s9',
            range: 'S7–S9',
            name: '畜牧与水产',
            note: '家畜、家禽、水产养殖等'
          }
        ]
      },
      steps: [
        {
          id: 'callno',
          title: '找出索书号',
          prompt: '从上面的模拟馆藏卡中，找出这本书的索书号。',
          options: [
            { value: 'I247.5/88', label: 'I247.5/88' },
            { value: 'S3-62/17', label: 'S3-62/17' },
            { value: 'TP311.5/204', label: 'TP311.5/204' }
          ],
          answer: 'S3-62/17',
          hint: '索书号通常标在馆藏卡中部，由分类号、著者号等组成。',
          guideFocus: '模拟馆藏卡中部的「索书号」一行',
          hints: {
            1: '把目光放在模拟馆藏卡中部，找由字母、数字和斜杠组成的编号。',
            2: '依次看馆藏卡每一行的字段名，找到字段名是「索书号」的那一行，读它右边的编号。'
          },
          wrongFeedback: '再回到馆藏卡上看一眼：索书号通常由字母、数字和分隔符组合而成。',
          explanation:
            '卡片上标注的索书号是 S3-62/17。找到它，才能继续判断这本书应该放在哪个书架区间。',
          sources: []
        },
        {
          id: 'shelf',
          title: '选择书架区间',
          prompt: '索书号 S3-62/17 的分类号是 S3，应去哪个书架区间找？',
          options: [
            { value: 'shelf-s1-s3', label: 'S1–S3', note: '农学与农业基础' },
            { value: 'shelf-s4-s6', label: 'S4–S6', note: '植物保护与园艺' },
            { value: 'shelf-s7-s9', label: 'S7–S9', note: '畜牧与水产' }
          ],
          answer: 'shelf-s1-s3',
          hint: '先看字母后第一位数字：S3 落在 S1–S3 之间。',
          guideFocus: '索书号的分类号字母与数字，以及三个书架区间的范围',
          hints: {
            1: '先看索书号里字母后面的第一个数字。',
            2: '把这个数字与各书架的起止编号比较，边界也算在内。'
          },
          wrongFeedback: '再比较一下数字区间：先看分类号里的数字，再对照每个书架区间的起止编号，边界也算在内。',
          explanation:
            'S3 落在 S1–S3 区间，所以应去「农学与农业基础」书架。先看字母大类，再比较数字区间，就能快速定位。',
          sources: []
        }
      ]
    },
    {
      id: 'building',
      order: 3,
      markerId: 'marker-004',
      landmarkName: '东区综合楼',
      title: '找教室',
      eyebrow: 'STATION 03',
      stamp: { key: 'building', glyph: '知', label: '知行印' },
      taskSummary: '根据示例楼层索引，判断指定教室所在楼层',
      tip: '先在入口看楼层索引，再按教室号第一位数字上楼。',
      intro:
        '综合楼里既有教室，也有办事窗口。第一次来，先在入口的楼层索引前停一分钟，会比逐层找更快。',
      content: {
        type: 'floorIndex',
        badge: '示例楼层索引 · 教学示例',
        title: '东区综合楼楼层索引（示例）',
        note: '本索引为教学演示用示例数据，不代表综合楼真实楼层安排。',
        rows: [
          { floor: '1F', range: '101–108', label: '学生事务大厅' },
          { floor: '2F', range: '201–216', label: '公共教室' },
          { floor: '3F', range: '301–312', label: '语言实验室' },
          { floor: '4F', range: '401–408', label: '计算机房' },
          { floor: '5F', range: '501', label: '报告厅' }
        ]
      },
      steps: [
        {
          id: 'floor',
          title: '判断楼层',
          prompt: '根据上面的示例楼层索引，要去 305 教室，应前往几楼？',
          options: [
            { value: '2F', label: '2 楼' },
            { value: '3F', label: '3 楼' },
            { value: '4F', label: '4 楼' },
            { value: '5F', label: '5 楼' }
          ],
          answer: '3F',
          hint: '先看教室号的第一位数字，再对照索引里的房间区间。',
          guideFocus: '教室号 305 的第一位数字与楼层索引的房间区间',
          hints: {
            1: '先看教室号 305 的第一位数字。',
            2: '教室号的第一位数字通常对应楼层，把它与索引里每行的房间区间对照。'
          },
          wrongFeedback: '先看 305 的第一位数字，再在索引里找到以同样数字开头的房间区间。',
          explanation:
            '305 的第一位数字是 3，对应索引中的 3F（301–312）。先读教室号，再对照楼层区间，就能直接找到楼层。',
          sources: []
        }
      ]
    }
  ]
};

module.exports = { JOURNEY, SOURCES };
