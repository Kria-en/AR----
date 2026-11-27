// 地标视觉识别：MobileNet 特征提取 + 余弦相似度检索
const MODEL_LOCAL_URL = '/models/mobilenet-v2-1.0/model.json'
const MODEL_VERSION = 2
const MODEL_ALPHA = 1.0
const CACHE_PREFIX = 'lm_emb_v1'

export const INPUT_SIZE = 224
export const DEFAULT_THRESHOLD = 0.72
export const MIN_VISIBLE_SCORE = 0.45

let modelPromise = null

async function getTf() {
  return import('@tensorflow/tfjs')
}

function normalize(vec) {
  let sum = 0
  for (let i = 0; i < vec.length; i++) sum += vec[i] * vec[i]
  const norm = Math.sqrt(sum) || 1
  const out = new Float32Array(vec.length)
  for (let i = 0; i < vec.length; i++) out[i] = vec[i] / norm
  return out
}

function cosine(a, b) {
  const len = Math.min(a.length, b.length)
  let dot = 0
  let na = 0
  let nb = 0
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i]
    na += a[i] * a[i]
    nb += b[i] * b[i]
  }
  if (na === 0 || nb === 0) return 0
  return dot / (Math.sqrt(na) * Math.sqrt(nb))
}

function hashString(str) {
  let h = 5381
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}

function cacheKey(landmark) {
  const src = landmark.landmarkImage || ''
  return `${CACHE_PREFIX}:${landmark.markerId || landmark._id}:${src.length}:${hashString(src)}`
}

function readCache(landmark) {
  try {
    const raw = localStorage.getItem(cacheKey(landmark))
    if (!raw) return null
    const arr = JSON.parse(raw)
    if (!Array.isArray(arr) || arr.length < 64) return null
    return Float32Array.from(arr)
  } catch (err) {
    return null
  }
}

function writeCache(landmark, vector) {
  try {
    localStorage.setItem(cacheKey(landmark), JSON.stringify(Array.from(vector)))
  } catch (err) {
    // 配额不足时忽略，退化为内存缓存
  }
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    if (!src.startsWith('data:')) img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('参考图加载失败'))
    img.src = src
  })
}

export async function loadRecognizer({ onProgress } = {}) {
  if (modelPromise) return modelPromise

  modelPromise = (async () => {
    const tf = await getTf()
    try {
      await tf.setBackend('webgl')
      await tf.ready()
    } catch (err) {
      await tf.setBackend('cpu')
      await tf.ready()
    }

    const mobilenet = await import('@tensorflow-models/mobilenet')
    let model

    try {
      onProgress?.({ phase: 'model', message: '加载本地识别模型…' })
      model = await mobilenet.load({
        version: MODEL_VERSION,
        alpha: MODEL_ALPHA,
        modelUrl: MODEL_LOCAL_URL
      })
    } catch (err) {
      onProgress?.({ phase: 'model', message: '加载云端识别模型…' })
      model = await mobilenet.load({ version: MODEL_VERSION, alpha: MODEL_ALPHA })
    }

    return { tf, model }
  })()

  try {
    return await modelPromise
  } catch (err) {
    modelPromise = null
    throw err
  }
}

async function embedWithModel(model, source) {
  const tensor = model.infer(source, true)
  const data = await tensor.data()
  tensor.dispose()
  return normalize(data)
}

export function centerCropToCanvas(video, canvas, size = INPUT_SIZE) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  canvas.width = size
  canvas.height = size

  const vw = video.videoWidth || 0
  const vh = video.videoHeight || 0
  if (!vw || !vh) return

  const side = Math.min(vw, vh)
  const sx = (vw - side) / 2
  const sy = (vh - side) / 2
  ctx.drawImage(video, sx, sy, side, side, 0, 0, size, size)
}

export class LandmarkMatcher {
  constructor(landmarks) {
    this.landmarks = (landmarks || []).filter((l) => l && l.landmarkImage)
    this.vectors = []
    this.failed = []
    this.model = null
  }

  async prepare(onProgress) {
    const { model } = await loadRecognizer({ onProgress })
    this.model = model
    const total = this.landmarks.length

    for (let i = 0; i < total; i++) {
      const lm = this.landmarks[i]
      try {
        let vector = readCache(lm)
        if (!vector) {
          const img = await loadImage(lm.landmarkImage)
          vector = await embedWithModel(this.model, img)
          writeCache(lm, vector)
        }
        this.vectors.push({
          _id: lm._id,
          markerId: lm.markerId,
          name: lm.name,
          description: lm.description,
          storyFragment: lm.storyFragment,
          image: lm.image,
          modelUrl: lm.modelUrl || '',
          aiPersona: lm.aiPersona || null,
          rewardPoints: lm.rewardPoints,
          difficulty: lm.difficulty,
          location: lm.location,
          radius: lm.radius,
          requireLocation: lm.requireLocation,
          threshold: typeof lm.recognitionThreshold === 'number' ? lm.recognitionThreshold : DEFAULT_THRESHOLD,
          vector
        })
      } catch (err) {
        this.failed.push(lm.name)
      }
      onProgress?.({ phase: 'references', done: i + 1, total, name: lm.name })
    }

    return { ready: this.vectors.length, failed: this.failed }
  }

  async matchCanvas(canvas) {
    if (!this.model || this.vectors.length === 0) return null
    const vec = await embedWithModel(this.model, canvas)
    const scores = this.vectors.map((item) => ({
      id: item._id,
      name: item.name,
      score: cosine(vec, item.vector),
      treasure: item
    }))
    scores.sort((a, b) => b.score - a.score)
    return { best: scores[0], top3: scores.slice(0, 3) }
  }

  dispose() {
    this.vectors = []
    this.model = null
  }
}

export { cosine }
