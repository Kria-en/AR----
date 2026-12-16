// 试玩路线：江农第一站沿用官方内容，其他校区按本校宝藏点动态生成三站
import {
  ROUTE_STATIONS,
  TRY_CAMPUS_TIPS,
  TRY_STORAGE_KEY,
  samplesForStation,
  stationLandmark
} from './journeyTrial.js'

export const SCHOOL_TRIAL_STORAGE_PREFIX = 'trial_route_v1_'
export const REQUIRED_STATIONS = 3

const ACCENTS = ['#a33a2c', '#2f6b4f', '#3a5d8f']
const SCHOOL_TIPS = [
  '先看建筑外形与名称牌，再和照片对一遍，识别会更稳。',
  '校园里常有外形相近的楼，注意门牌、楼层和周边环境。',
  '记住地标在校园里的方位，下次到校就能直接走过去。'
]
const DISTRACTOR_SAMPLE = {
  id: 'distractor',
  label: '非地标画面',
  image: '/try-samples/distractor.jpg',
  kind: 'distractor',
  note: '不含校园地标的画面'
}

const OFFICIAL_CARD_META = {
  kicker: 'JIANGXI AGRICULTURAL UNIVERSITY · EAST CAMPUS',
  footerText: '江农第一站 · 校园探索手册',
  sealTop: '江农',
  sealBottom: '第一站',
  filePrefix: '江农第一站纪念卡'
}

// 江农第一站是官方示例内容，仍使用写死的三站与校史题
export function isJxauSchool(school) {
  const name = String((school && school.name) || '')
  return name.includes('江西农业大学') || name.includes('江农')
}

export function schoolLabelOf(school) {
  return String((school && school.name) || '')
    .replace(/[（(][^）)]*[）)]/g, '')
    .trim()
}

export function officialTrialRoute() {
  return {
    kind: 'official',
    schoolId: '',
    schoolLabel: '江西农业大学',
    routeName: '江农第一站',
    schoolName: '江西农业大学 · 东区',
    storageKey: TRY_STORAGE_KEY,
    stations: ROUTE_STATIONS,
    tips: TRY_CAMPUS_TIPS,
    cardMeta: OFFICIAL_CARD_META,
    samplesFor: (stationId) => samplesForStation(stationId)
  }
}

function hashString(str) {
  let h = 5381
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0
  return h >>> 0
}

// 选项顺序按站点 id 做确定性打乱：每次打开一致，但正确答案不固定在第一项
function seededShuffle(list, seed) {
  const arr = list.slice()
  let state = hashString(String(seed)) || 1
  for (let i = arr.length - 1; i > 0; i--) {
    state = (state * 1103515245 + 12345) & 0x7fffffff
    const j = state % (i + 1)
    const tmp = arr[i]
    arr[i] = arr[j]
    arr[j] = tmp
  }
  return arr
}

function clampName(name) {
  const text = String(name || '').trim() || '校园地标'
  return text.length > 6 ? `${text.slice(0, 6)}…` : text
}

function firstSentence(text) {
  const value = String(text || '').trim()
  if (!value) return ''
  const match = value.split(/[。！？!?\n]/).find((item) => item.trim())
  return match ? `${match.trim()}。` : value
}

function referenceImagesOf(landmark) {
  const list = Array.isArray(landmark.landmarkImages)
    ? landmark.landmarkImages.filter(Boolean)
    : []
  if (list.length > 0) return list.slice(0, 3)
  if (landmark.landmarkImage) return [landmark.landmarkImage]
  return landmark.image ? [landmark.image] : []
}

function buildStation({ landmark, index, names, siblings }) {
  const shortName = clampName(landmark.name)
  const refs = referenceImagesOf(landmark)
  const description = String(landmark.description || '').trim()
  const distractors = siblings
    .filter((item) => String(item.name) !== String(landmark.name))
    .slice(0, 3)
    .map((item) => String(item.name))
  const options = seededShuffle([String(landmark.name), ...distractors], landmark._id)
  const answer = options.indexOf(String(landmark.name))
  const intro = firstSentence(description) || `${landmark.name} 是本校区的一处校园地标。`
  const otherRefs = siblings.filter((item) => String(item._id) !== String(landmark._id))

  const samples = [
    {
      id: 'ref',
      label: '视角一 · 站内参考图',
      image: refs[0],
      kind: 'reference',
      note: '与站内识别参考图为同一张'
    },
    ...(refs[1]
      ? [
          {
            id: 'ref2',
            label: '视角二 · 站内参考图',
            image: refs[1],
            kind: 'positive',
            note: '同一地标的另一张参考图'
          }
        ]
      : []),
    ...(otherRefs[0]
      ? [
          {
            id: 'other',
            label: '另一处校园地标',
            image: referenceImagesOf(otherRefs[0])[0],
            kind: 'wrong',
            note: '校园里的另一处地标'
          }
        ]
      : []),
    DISTRACTOR_SAMPLE
  ].filter((sample) => Boolean(sample.image))

  return {
    id: `t-${landmark._id || landmark.markerId || index}`,
    order: index + 1,
    markerId: landmark.markerId,
    name: String(landmark.name || '校园地标'),
    shortName,
    badge: `第${index + 1}站`,
    title: '校园地标',
    stamp: { glyph: shortName.slice(0, 1), label: `${shortName}印` },
    accent: ACCENTS[index % ACCENTS.length],
    image: refs[0] || landmark.image || '',
    referenceImages: refs,
    threshold:
      typeof landmark.recognitionThreshold === 'number' && landmark.recognitionThreshold > 0
        ? landmark.recognitionThreshold
        : 0.7,
    recognitionRadius: landmark.recognitionRadius || 150,
    radius: landmark.radius || 60,
    location: landmark.location || null,
    requireLocation: false,
    intro,
    story:
      description ||
      `这是本校区记录的地标「${landmark.name}」。到校后走到它旁边，就能发起真实的 AR 识别。`,
    content: description
      ? {
          type: 'brief',
          badge: '地标资料',
          title: '地标资料卡',
          note: '内容来自本校区宝藏点资料',
          text: description
        }
      : null,
    tip: SCHOOL_TIPS[index % SCHOOL_TIPS.length],
    samples,
    steps: [
      {
        id: 'name',
        title: '地标名称题',
        question: '刚才那张照片拍的是哪一处地标？',
        options,
        answer,
        hints: {
          1: '回想照片里的建筑外形、颜色和名称牌。',
          2: '对照照片与选项，注意名字里字面的差异。'
        },
        wrongFeedback: '再对照一下照片和站点名称，然后重试。',
        explanation: `这一站是「${landmark.name}」。${firstSentence(description) || '到校后靠近它就能发起真实的 AR 识别。'}`
      }
    ]
  }
}

export function buildSchoolTrialRoute({ school, landmarks }) {
  const label = schoolLabelOf(school) || '本校区'
  const usable = (Array.isArray(landmarks) ? landmarks : []).filter(
    (landmark) => landmark && landmark.name && referenceImagesOf(landmark).length > 0
  )
  if (usable.length < REQUIRED_STATIONS) {
    return {
      kind: 'insufficient',
      schoolId: school ? String(school._id) : '',
      schoolLabel: label,
      count: usable.length,
      required: REQUIRED_STATIONS,
      stations: [],
      tips: [],
      storageKey: `${SCHOOL_TRIAL_STORAGE_PREFIX}${school ? school._id : 'unknown'}`,
      cardMeta: null,
      samplesFor: () => []
    }
  }

  const picked = usable.slice(0, REQUIRED_STATIONS)
  const names = usable.map((item) => String(item.name))
  const stations = picked.map((landmark, index) =>
    buildStation({ landmark, index, names, siblings: usable })
  )

  return {
    kind: 'school',
    schoolId: String(school._id),
    schoolLabel: label,
    routeName: `${label}三站试玩`,
    schoolName: label,
    storageKey: `${SCHOOL_TRIAL_STORAGE_PREFIX}${school._id}`,
    stations,
    tips: stations.map((station) => station.tip),
    cardMeta: {
      kicker: '',
      footerText: `${label} · 三站试玩手册`,
      sealTop: '校园',
      sealBottom: '试玩',
      filePrefix: `${label}三站试玩纪念卡`
    },
    samplesFor: (stationId) => {
      const station = stations.find((item) => String(item.id) === String(stationId))
      return station ? station.samples : []
    }
  }
}

export function buildTrialRoute({ school, landmarks }) {
  if (!school) return null
  if (isJxauSchool(school)) return officialTrialRoute()
  return buildSchoolTrialRoute({ school, landmarks })
}

export { stationLandmark }
