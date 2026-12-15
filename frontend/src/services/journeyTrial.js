// 江农第一站 · 前端共享数据
// 站点与任务内容对齐 backend/src/data/journeyJxauFirstStop.js；
// 远程试玩只使用本文件与本机 localStorage，不调用正式进度接口。
export const TRY_STORAGE_KEY = 'jn_first_stop_try_v1'
export const TRY_CAMPUS_TIPS = [
  '读懂校史先看年份：分清「创办」和「更名」，题目问的是创办时的名字。',
  '在图书馆找书，先查索书号，再按分类号去对应书架区间。',
  '先看楼层索引再上楼：教室号第一位数字，通常就是楼层。'
]

export const ROUTE_STATIONS = [
  {
    id: 'statue',
    order: 1,
    markerId: 'marker-001',
    name: '农大先贤雕像',
    shortName: '先贤雕像',
    badge: '第一站',
    title: '校史广场',
    stamp: { glyph: '史', label: '校史印' },
    accent: '#a33a2c',
    image: '/landmarks/statue_1.jpg',
    referenceImages: ['/landmarks/statue_1.jpg'],
    threshold: 0.68,
    recognitionRadius: 180,
    radius: 80,
    location: { lat: 28.75218, lng: 115.85208 },
    intro:
      '校史广场中央，青铜雕像手执书卷。它守着的不是一个人的名字，而是一所学校从 1905 年走来的路。',
    story:
      '1905 年，江西实业学堂在赣鄱大地开学；1908 年更名为江西高等农业学堂；1958 年创办江西共产主义劳动大学总校；1980 年定名江西农业大学。雕像手中的书卷，是这段来路的起点。',
    content: {
      type: 'clue',
      badge: '正式校史 · 附出处',
      title: '校史线索卡',
      note: '校史事实来自江西农业大学官方公开信息。',
      facts: [
        { text: '学校办学溯源于 1905 年创立的江西实业学堂。', source: '江西农业大学官网《学校简介》' },
        { text: '1908 年，学堂更名为江西高等农业学堂。', source: '江西农业大学信息公开网' },
        { text: '1958 年，学校创办江西共产主义劳动大学总校。', source: '江西农业大学官网《学校简介》' },
        { text: '1980 年，学校更名为江西农业大学。', source: '江西农业大学官网《学校简介》' }
      ]
    },
    tip: '读懂校史先看年份：分清「创办」和「更名」。',
    steps: [
      {
        id: 'quiz',
        title: '校史选择题',
        question: '根据校史线索卡，江西农业大学的办学源头是 1905 年创办的哪所学堂？',
        options: ['江西高等农业学堂', '江西实业学堂', '江西农学院', '江西共产主义劳动大学'],
        answer: 1,
        hint: '线索卡第一条写的就是办学源头，先看年份。',
        hints: {
          1: '先看校史线索卡上最早的年份，读那一行写的是什么。',
          2: '分清「创办」和「更名」：题目问的是最早创办时的校名，不是后来更名后的名字。'
        },
        wrongFeedback: '还不正确。回到线索卡第一条，先找出最早的年份，再看那一行写的是创办还是更名。',
        explanation:
          '1905 年创办的江西实业学堂，是学校办学的源头；1908 年才更名为江西高等农业学堂。'
      }
    ]
  },
  {
    id: 'library',
    order: 2,
    markerId: 'marker-002',
    name: '东区图书馆',
    shortName: '图书馆',
    badge: '第二站',
    title: '借阅第一课',
    stamp: { glyph: '书', label: '书海印' },
    accent: '#6f8a5f',
    image: '/landmarks/library_1.jpg',
    referenceImages: ['/landmarks/library_1.jpg'],
    threshold: 0.7,
    recognitionRadius: 250,
    radius: 80,
    location: { lat: 28.75322, lng: 115.85318 },
    intro:
      '图书馆里，每本书都有自己的坐标。先读懂索书号，再去对应的书架区间，就能少走很多弯路。',
    story:
      '模拟馆藏卡上写着《赣鄱农书选读》，索书号 S3-62/17，馆藏地在东区图书馆 3F 农业科学区。找到索书号，再比较分类号所在的区间，就能定位书架。',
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
        { range: 'S1–S3', name: '农学与农业基础', note: '作物栽培、农学总论等' },
        { range: 'S4–S6', name: '植物保护与园艺', note: '病虫害防治、果树蔬菜等' },
        { range: 'S7–S9', name: '畜牧与水产', note: '家畜、家禽、水产养殖等' }
      ]
    },
    tip: '找书先查索书号，再按分类号去对应书架区间。',
    steps: [
      {
        id: 'callno',
        title: '找出索书号',
        question: '从模拟馆藏卡中，找出《赣鄱农书选读》的索书号。',
        options: ['I247.5/88', 'S3-62/17', 'TP311.5/204'],
        answer: 1,
        hint: '索书号通常标在馆藏卡中部，由分类号、著者号等组成。',
        hints: {
          1: '把目光放在模拟馆藏卡中部，找由字母、数字和斜杠组成的编号。',
          2: '依次看馆藏卡每一行的字段名，找到字段名是「索书号」的那一行，读它右边的编号。'
        },
        wrongFeedback: '再回到馆藏卡上看一眼：索书号通常由字母、数字和分隔符组合而成。',
        explanation:
          '卡片上标注的索书号是 S3-62/17。找到它，才能继续判断这本书应该放在哪个书架区间。'
      },
      {
        id: 'shelf',
        title: '选择书架区间',
        question: '索书号 S3-62/17 的分类号是 S3，应去哪个书架区间找？',
        options: ['S1–S3（农学与农业基础）', 'S4–S6（植物保护与园艺）', 'S7–S9（畜牧与水产）'],
        answer: 0,
        hint: '先看字母后第一位数字：S3 落在 S1–S3 之间。',
        hints: {
          1: '先看索书号里字母后面的第一个数字。',
          2: '把这个数字与各书架的起止编号比较，边界也算在内。'
        },
        wrongFeedback: '再比较一下数字区间：先看分类号里的数字，再对照每个书架区间的起止编号，边界也算在内。',
        explanation:
          'S3 落在 S1–S3 区间，所以应去「农学与农业基础」书架。先看字母大类，再比较数字区间，就能快速定位。'
      }
    ]
  },
  {
    id: 'building',
    order: 3,
    markerId: 'marker-004',
    name: '东区综合楼',
    shortName: '综合楼',
    badge: '第三站',
    title: '找教室',
    stamp: { glyph: '知', label: '知行印' },
    accent: '#8a6a3d',
    image: '/landmarks/admin_1.jpg',
    referenceImages: ['/landmarks/admin_1.jpg'],
    threshold: 0.7,
    recognitionRadius: 220,
    radius: 80,
    location: { lat: 28.75275, lng: 115.85415 },
    intro:
      '综合楼里既有教室，也有办事窗口。第一次来，先在入口的楼层索引前停一分钟，会比逐层找更快。',
    story:
      '示例楼层索引里，301–312 在 3F 语言实验室。教室号的第一位数字，通常就是楼层。先读教室号，再对照索引，就能直接找到。',
    content: {
      type: 'floorIndex',
      badge: '示例楼层索引 · 教学示例',
      title: '东区综合楼楼层索引（示例）',
      note: '本索引为教学演示用示例数据，不代表综合楼真实楼层安排，也不是所有学校的通用编号规则。',
      rows: [
        { floor: '1F', range: '101–108', label: '学生事务大厅' },
        { floor: '2F', range: '201–216', label: '公共教室' },
        { floor: '3F', range: '301–312', label: '语言实验室' },
        { floor: '4F', range: '401–408', label: '计算机房' },
        { floor: '5F', range: '501', label: '报告厅' }
      ]
    },
    tip: '先在入口看楼层索引，再按教室号第一位数字上楼。',
    steps: [
      {
        id: 'floor',
        title: '判断楼层',
        question: '根据示例楼层索引，要去 305 教室，应前往几楼？',
        options: ['2 楼', '3 楼', '4 楼', '5 楼'],
        answer: 1,
        hint: '先看教室号的第一位数字，再对照索引里的房间区间。',
        hints: {
          1: '先看教室号 305 的第一位数字。',
          2: '教室号的第一位数字通常对应楼层，把它与索引里每行的房间区间对照。'
        },
        wrongFeedback: '先看 305 的第一位数字，再在索引里找到以同样数字开头的房间区间。',
        explanation:
          '305 的第一位数字是 3，对应索引中的 3F（301–312）。先读教室号，再对照楼层区间，就能直接找到楼层。'
      }
    ]
  }
]

export function stationById(id) {
  return ROUTE_STATIONS.find((station) => station.id === id) || null
}

// 供地标识别器使用的 landmark 结构
export function stationLandmark(station) {
  if (!station) return null
  return {
    _id: station.id,
    markerId: station.markerId,
    name: station.name,
    landmarkImage: station.referenceImages[0],
    landmarkImages: station.referenceImages,
    recognitionThreshold: station.threshold,
    recognitionRadius: station.recognitionRadius,
    location: station.location,
    radius: station.radius,
    requireLocation: true,
    image: station.image
  }
}

// 远程试玩样张：每站两张正例 + 一张其他地标 + 一张非地标图
// kind 只用于测试断言，界面不据此标注对错，避免提前泄露结果
export const TRY_SAMPLES = [
  {
    id: 'statue-walk',
    stationId: 'statue',
    label: '先贤雕像 · 视角一',
    image: '/try-samples/statue-walk.jpg',
    kind: 'positive',
    source: '参考图裁切',
    note: '由本站参考图裁切得到'
  },
  {
    id: 'statue-ref',
    stationId: 'statue',
    label: '先贤雕像 · 参考图',
    image: '/landmarks/statue_1.jpg',
    kind: 'reference',
    source: '站内参考图',
    note: '与站内识别参考图为同一张'
  },
  {
    id: 'library-walk',
    stationId: 'library',
    label: '图书馆 · 视角一',
    image: '/try-samples/library-walk.jpg',
    kind: 'positive',
    source: '参考图裁切',
    note: '由本站参考图裁切得到'
  },
  {
    id: 'library-ref',
    stationId: 'library',
    label: '图书馆 · 参考图',
    image: '/landmarks/library_1.jpg',
    kind: 'reference',
    source: '站内参考图',
    note: '与站内识别参考图为同一张'
  },
  {
    id: 'building-walk',
    stationId: 'building',
    label: '综合楼 · 视角一',
    image: '/try-samples/building-walk.jpg',
    kind: 'positive',
    source: '参考图裁切',
    note: '由本站参考图裁切得到'
  },
  {
    id: 'building-ref',
    stationId: 'building',
    label: '综合楼 · 参考图',
    image: '/landmarks/admin_1.jpg',
    kind: 'reference',
    source: '站内参考图',
    note: '与站内识别参考图为同一张'
  },
  {
    id: 'wrong-cherry',
    stationId: null,
    label: '樱花大道 · 校园照片',
    image: '/landmarks/cherry_1.jpg',
    kind: 'wrong',
    source: '校园地标照片',
    note: '校园里的另一处地标'
  },
  {
    id: 'distractor',
    stationId: null,
    label: '非地标画面',
    image: '/try-samples/distractor.jpg',
    kind: 'distractor',
    source: '非地标照片',
    note: '不含校园地标的画面'
  }
]

export function samplesForStation(stationId) {
  return TRY_SAMPLES.filter(
    (sample) => sample.stationId === stationId || sample.stationId === null
  )
}

export function emptyTrialProgress() {
  return { version: 1, stamps: {}, current: 0, completedAt: null, updatedAt: null }
}

export function normalizeTrialProgress(raw) {
  const base = emptyTrialProgress()
  if (!raw || typeof raw !== 'object') return base
  const stamps = {}
  for (const station of ROUTE_STATIONS) {
    const value = raw.stamps && raw.stamps[station.id]
    if (value && typeof value === 'object') {
      stamps[station.id] = {
        at: value.at || null,
        score: typeof value.score === 'number' ? value.score : null,
        simulated: Boolean(value.simulated)
      }
    }
  }
  const current = ROUTE_STATIONS.findIndex((station) => !stamps[station.id])
  const completed = current === -1
  return {
    version: 1,
    stamps,
    current: completed ? ROUTE_STATIONS.length : current,
    completedAt: completed ? raw.completedAt || new Date().toISOString() : null,
    updatedAt: raw.updatedAt || null
  }
}

export function readTrialProgress() {
  try {
    const raw = localStorage.getItem(TRY_STORAGE_KEY)
    if (!raw) return emptyTrialProgress()
    return normalizeTrialProgress(JSON.parse(raw))
  } catch (err) {
    return emptyTrialProgress()
  }
}

export function writeTrialProgress(progress) {
  const next = normalizeTrialProgress({
    ...progress,
    updatedAt: new Date().toISOString()
  })
  let persisted = true
  try {
    localStorage.setItem(TRY_STORAGE_KEY, JSON.stringify(next))
  } catch (err) {
    // 隐私模式或配额不足：当前页面继续可用，但不能声称已保存
    persisted = false
  }
  return { ...next, persisted }
}

export function stampTrialProgress(progress, stationId, detail = {}) {
  const next = {
    ...progress,
    stamps: {
      ...(progress.stamps || {}),
      [stationId]: {
        at: new Date().toISOString(),
        score: typeof detail.score === 'number' ? detail.score : null,
        simulated: Boolean(detail.simulated)
      }
    }
  }
  return writeTrialProgress(next)
}

export function clearTrialProgress() {
  try {
    localStorage.removeItem(TRY_STORAGE_KEY)
  } catch (err) {
    // 忽略存储失败
  }
  return emptyTrialProgress()
}

// 3D 宝箱在无 WebGL 环境下降级为明确标记的模拟开箱
export function canUseWebGL() {
  if (typeof document === 'undefined') return false
  try {
    const canvas = document.createElement('canvas')
    const gl =
      canvas.getContext('webgl') ||
      canvas.getContext('experimental-webgl') ||
      canvas.getContext('webgl2')
    return Boolean(gl)
  } catch (err) {
    return false
  }
}
