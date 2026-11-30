// 江农第一站 · 前端共享数据
// 站点与任务内容对齐 backend/src/data/journeyJxauFirstStop.js；
// 远程试玩只使用本文件与本机 localStorage，不调用正式进度接口。
export const TRY_STORAGE_KEY = 'jn_first_stop_try_v1'
export const TRY_CAMPUS_TIPS = [
  '先看楼层索引再上楼：教室号第一位数字，通常就是楼层。',
  '在图书馆找书，先查索书号，再按分类号去对应书架区间。',
  '樱花季文明赏花：不折枝、不摇树，把盛放留给下一位路过的人。'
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
    steps: [
      {
        id: 'quiz',
        title: '校史选择题',
        question: '根据校史线索卡，江西农业大学的办学源头是 1905 年创办的哪所学堂？',
        options: ['江西实业学堂', '江西高等农业学堂', '江西农学院', '江西共产主义劳动大学'],
        answer: 0,
        hint: '线索卡第一条写的就是办学源头。',
        hints: {
          1: '线索卡第一条写的就是办学源头，先看年份。',
          2: '1905 年创办的那所学堂，名字里有“实业”。'
        },
        hints: {
          1: '先看校史线索卡第一条，注意 1905 年后面跟着的学堂名称。',
          2: '1905 年创办的是江西实业学堂；1908 年更名的是另一所，别选混了。'
        },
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
    steps: [
      {
        id: 'callno',
        title: '找出索书号',
        question: '从模拟馆藏卡中，找出《赣鄱农书选读》的索书号。',
        options: ['S3-62/17', 'I247.5/88', 'TP311.5/204'],
        answer: 0,
        hint: '索书号通常标在馆藏卡中部，由分类号、著者号等组成。',
        hints: {
          1: '索书号通常由分类号和著者号组成，看看馆藏卡中部。',
          2: '以 S 开头、斜杠前是 S3-62 的那一串就是索书号。'
        },
        hints: {
          1: '把目光放在模拟馆藏卡中部，找由字母、数字和斜杠组成的编号。',
          2: '索书号以 S 开头，形如 S3-62/17；另外两个是文学与计算机类编号。'
        },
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
          1: '先看分类号的首字母和第一位数字。',
          2: 'S3 介于 S1 与 S3 之间，属于农学与农业基础区。'
        },
        hints: {
          1: '先读索书号最前面的分类号，再对照三个书架区间的字母和数字。',
          2: '分类号是 S3；3 落在以 S1 开头、以 S3 结束的区间里。'
        },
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
    steps: [
      {
        id: 'floor',
        title: '判断楼层',
        question: '根据示例楼层索引，要去 305 教室，应前往几楼？',
        options: ['2 楼', '3 楼', '4 楼', '5 楼'],
        answer: 1,
        hint: '先看教室号的第一位数字，再对照索引里的房间区间。',
        hints: {
          1: '教室号的第一位数字通常代表楼层。',
          2: '305 的第一位是 3，对照索引里的 301–312。'
        },
        hints: {
          1: '先看教室号 305 的第一位数字，再去索引里找对应的房间区间。',
          2: '第一位是 3；索引里 301–312 那一行，对应的就是目标楼层。'
        },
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

// 远程试玩样张：每站两张正例 + 一张错误站点 + 一张干扰图
export const TRY_SAMPLES = [
  {
    id: 'statue-walk',
    stationId: 'statue',
    label: '先贤雕像 · 侧前方',
    image: '/try-samples/statue-walk.jpg',
    kind: 'positive',
    pendingRealShot: true,
    note: '参考图裁切模拟，实拍待补'
  },
  {
    id: 'statue-ref',
    stationId: 'statue',
    label: '先贤雕像 · 参考视角',
    image: '/landmarks/statue_1.jpg',
    kind: 'reference',
    note: '与识别参考图一致，用于基线验证'
  },
  {
    id: 'library-walk',
    stationId: 'library',
    label: '图书馆 · 侧前方',
    image: '/try-samples/library-walk.jpg',
    kind: 'positive',
    pendingRealShot: true,
    note: '参考图裁切模拟，实拍待补'
  },
  {
    id: 'library-ref',
    stationId: 'library',
    label: '图书馆 · 参考视角',
    image: '/landmarks/library_1.jpg',
    kind: 'reference',
    note: '与识别参考图一致，用于基线验证'
  },
  {
    id: 'building-walk',
    stationId: 'building',
    label: '综合楼 · 侧前方',
    image: '/try-samples/building-walk.jpg',
    kind: 'positive',
    pendingRealShot: true,
    note: '参考图裁切模拟，实拍待补'
  },
  {
    id: 'building-ref',
    stationId: 'building',
    label: '综合楼 · 参考视角',
    image: '/landmarks/admin_1.jpg',
    kind: 'reference',
    note: '与识别参考图一致，用于基线验证'
  },
  {
    id: 'wrong-cherry',
    stationId: null,
    label: '错误站点 · 樱花大道',
    image: '/landmarks/cherry_1.jpg',
    kind: 'wrong',
    note: '真实地标照片，但不属于本次三站'
  },
  {
    id: 'distractor',
    stationId: null,
    label: '干扰图 · 非地标',
    image: '/try-samples/distractor.jpg',
    kind: 'distractor',
    note: '非校园地标画面，用于验证反例'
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
  try {
    localStorage.setItem(TRY_STORAGE_KEY, JSON.stringify(next))
  } catch (err) {
    // 隐私模式或配额不足时静默失败
  }
  return next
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
