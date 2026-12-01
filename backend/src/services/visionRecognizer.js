// 服务端地标识别：与 Web 端共用同一套 MobileNet 特征 + 余弦检索。
// 小程序主包放不下前端模型，改为小程序取帧上传、服务端出结果；
// 参考图向量按 URL 缓存在进程内，避免每次请求重复推理。
const fs = require('fs');
const path = require('path');
const tf = require('@tensorflow/tfjs');
const sharp = require('sharp');

const INPUT_SIZE = 224;
const DEFAULT_THRESHOLD = 0.72;
// 与 @tensorflow-models/mobilenet 的 embedding 输出节点保持一致
const EMBEDDING_NODE = 'module_apply_default/MobilenetV2/Logits/AvgPool';
const MODEL_VERSION = 'mobilenet-v2-1.0';

const FRONTEND_ROOT = path.resolve(__dirname, '../../../frontend');
const MODEL_DIR =
  process.env.VISION_MODEL_DIR || path.join(FRONTEND_ROOT, 'public/models', MODEL_VERSION);
// 参考图相对路径（如 /landmarks/jx/xxx.jpg）在这些目录下查找
const REFERENCE_ROOTS = [
  process.env.VISION_REFERENCE_ROOT,
  path.join(FRONTEND_ROOT, 'dist'),
  path.join(FRONTEND_ROOT, 'public')
].filter(Boolean);

const vectorCache = new Map();
let modelPromise = null;
let readyPromise = null;

// 模型权重分片默认带 .bin 后缀，model.json 中可能省略
function weightPath(dir, rel) {
  const direct = path.join(dir, rel);
  if (fs.existsSync(direct)) return direct;
  return `${direct}.bin`;
}

// tfjs 在无浏览器的 Node 环境下没有文件 IO handler，这里自己拼一份
function createFileHandler(dir) {
  return {
    load: async () => {
      const modelJson = JSON.parse(fs.readFileSync(path.join(dir, 'model.json'), 'utf8'));
      const weightSpecs = [];
      const chunks = [];
      for (const group of modelJson.weightsManifest || []) {
        for (const rel of group.paths || []) {
          chunks.push(fs.readFileSync(weightPath(dir, rel)));
        }
        weightSpecs.push(...(group.weights || []));
      }
      const merged = Buffer.concat(chunks);
      const weightData = merged.buffer.slice(
        merged.byteOffset,
        merged.byteOffset + merged.byteLength
      );
      return {
        modelTopology: modelJson.modelTopology,
        weightSpecs,
        weightData
      };
    }
  };
}

async function loadModel() {
  if (!modelPromise) {
    modelPromise = (async () => {
      await tf.setBackend('cpu');
      await tf.ready();
      return tf.loadGraphModel(createFileHandler(MODEL_DIR));
    })().catch((err) => {
      modelPromise = null;
      throw err;
    });
  }
  return modelPromise;
}

async function readImageBuffer(input) {
  if (Buffer.isBuffer(input)) return input;
  const str = String(input || '').trim();
  if (!str) throw new Error('图片为空');

  const dataUrl = str.match(/^data:image\/[a-zA-Z0-9.+-]+;base64,([\s\S]+)$/);
  if (dataUrl) return Buffer.from(dataUrl[1], 'base64');

  if (/^https?:\/\//i.test(str)) {
    const response = await fetch(str);
    if (!response.ok) throw new Error(`参考图下载失败：${response.status}`);
    return Buffer.from(await response.arrayBuffer());
  }

  for (const root of REFERENCE_ROOTS) {
    const file = path.join(root, str.replace(/^\/+/, ''));
    if (fs.existsSync(file)) return fs.readFileSync(file);
  }
  throw new Error(`参考图不存在：${str}`);
}

// 前端为居中裁剪成正方形再缩放，sharp 的 cover 行为与此一致
async function imageToTensor(input) {
  const buffer = await readImageBuffer(input);
  const { data, info } = await sharp(buffer)
    .resize(INPUT_SIZE, INPUT_SIZE, { fit: 'cover' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  return tf.tensor3d(new Uint8Array(data), [info.height, info.width, 3]);
}

function normalizeVector(values) {
  let sum = 0;
  for (let i = 0; i < values.length; i++) sum += values[i] * values[i];
  const norm = Math.sqrt(sum) || 1;
  const out = new Float32Array(values.length);
  for (let i = 0; i < values.length; i++) out[i] = values[i] / norm;
  return out;
}

function cosine(a, b) {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

async function embed(input) {
  const model = await loadModel();
  const tensor = await imageToTensor(input);
  try {
    // MobileNet v2 的 inputRange 为 [0, 1]，像素按 /255 归一化
    const batched = tensor.toFloat().div(tf.scalar(255)).expandDims(0);
    const output = model.execute(batched, EMBEDDING_NODE);
    try {
      const data = await output.data();
      return normalizeVector(data);
    } finally {
      output.dispose();
      batched.dispose();
    }
  } finally {
    tensor.dispose();
  }
}

function referenceImages(treasure) {
  const list = Array.isArray(treasure.landmarkImages)
    ? treasure.landmarkImages.filter(Boolean)
    : [];
  if (list.length > 0) return list.slice(0, 3);
  return treasure.landmarkImage ? [treasure.landmarkImage] : [];
}

// 逐张补齐参考图向量；单张失败只记录告警，不影响其他地标
async function ensureVectors(treasures, onWarn) {
  const failed = [];
  for (const treasure of treasures) {
    for (const src of referenceImages(treasure)) {
      const key = `${MODEL_VERSION}:${src.length}:${src}`;
      if (vectorCache.has(key)) continue;
      try {
        const vector = await embed(src);
        vectorCache.set(key, vector);
      } catch (err) {
        failed.push({ id: String(treasure._id), name: treasure.name, reason: err.message });
        if (onWarn) onWarn(err, treasure);
      }
    }
  }
  return failed;
}

/**
 * 识别一帧画面。
 * @param {object} options
 * @param {string|Buffer} options.image 摄像头帧（dataURL / http 地址 / Buffer）
 * @param {Array} options.treasures 参与识别的地标（已按校区与围栏过滤）
 * @param {Array<string>|Set<string>|null} options.candidateIds 指定候选，空表示不限制
 */
async function recognize({ image, treasures = [], candidateIds = null }) {
  const startedAt = Date.now();
  const candidates = (treasures || []).filter((item) => referenceImages(item).length > 0);
  if (candidates.length === 0) {
    return { best: null, top3: [], costMs: Date.now() - startedAt, vectors: 0 };
  }

  const failed = await ensureVectors(candidates);
  const allowed = candidateIds ? new Set(Array.from(candidateIds).map(String)) : null;

  const frameVector = await embed(image);

  // 一个地标多张参考图时取最高分代表该地标
  const bestByTreasure = new Map();
  for (const treasure of candidates) {
    const id = String(treasure._id);
    if (allowed && !allowed.has(id)) continue;
    let best = -1;
    for (const src of referenceImages(treasure)) {
      const vector = vectorCache.get(`${MODEL_VERSION}:${src.length}:${src}`);
      if (!vector) continue;
      const score = cosine(frameVector, vector);
      if (score > best) best = score;
    }
    if (best < 0) continue;
    bestByTreasure.set(id, { treasure, score: best });
  }

  const ranked = Array.from(bestByTreasure.values()).sort((a, b) => b.score - a.score);
  const toPayload = (item) => ({
    treasureId: String(item.treasure._id),
    name: item.treasure.name,
    score: Number(item.score.toFixed(4)),
    threshold:
      typeof item.treasure.recognitionThreshold === 'number'
        ? item.treasure.recognitionThreshold
        : DEFAULT_THRESHOLD
  });

  const top3 = ranked.slice(0, 3).map(toPayload);
  const best = top3[0] || null;
  return {
    best: best && best.score >= best.threshold ? best : null,
    top3,
    costMs: Date.now() - startedAt,
    vectors: vectorCache.size,
    failed
  };
}

// 启动后预热模型与参考图向量，避免首个用户等太久
function warmup(treasures = []) {
  if (!readyPromise) {
    readyPromise = (async () => {
      await loadModel();
      const startedAt = Date.now();
      const failed = await ensureVectors(treasures.filter((t) => referenceImages(t).length > 0));
      return { costMs: Date.now() - startedAt, failed, vectors: vectorCache.size };
    })().catch((err) => {
      readyPromise = null;
      throw err;
    });
  }
  return readyPromise;
}

function status() {
  return {
    model: MODEL_VERSION,
    backend: tf.getBackend(),
    vectors: vectorCache.size,
    modelDir: MODEL_DIR
  };
}

module.exports = {
  DEFAULT_THRESHOLD,
  recognize,
  warmup,
  status,
  referenceImages
};
