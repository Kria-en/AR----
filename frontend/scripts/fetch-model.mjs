// 将 MobileNet V2 (alpha=1.0, 224) 的权重本地化到 public/models/，
// 避免运行时依赖外网存储，实现离线可用。
import { mkdir, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import https from 'node:https'
import { execFile } from 'node:child_process'

const __dirname = dirname(fileURLToPath(import.meta.url))
const OUT_DIR = join(__dirname, '..', 'public', 'models', 'mobilenet-v2-1.0')
const REMOTE_BASE = 'https://storage.googleapis.com/tfjs-models/savedmodel/mobilenet_v2_1.0_224'

// 优先使用 IPv4，避免部分环境 IPv6 解析导致连接超时
function downloadIPv4(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { family: 4, timeout: 60000 }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume()
        downloadIPv4(res.headers.location).then(resolve, reject)
        return
      }
      if (res.statusCode !== 200) {
        res.resume()
        reject(new Error(`HTTP ${res.statusCode} for ${url}`))
        return
      }
      const chunks = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => resolve(Buffer.concat(chunks)))
      res.on('error', reject)
    })
    req.on('timeout', () => req.destroy(new Error('timeout')))
    req.on('error', reject)
  })
}

// 部分网络环境下 Node 直连会被重置，退回系统 curl（优先 IPv4）
function downloadWithCurl(url) {
  return new Promise((resolve, reject) => {
    execFile(
      'curl',
      ['-4', '-sSL', '--max-time', '300', url],
      { encoding: 'buffer', maxBuffer: 128 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) {
          reject(new Error(`curl failed: ${stderr ? stderr.toString() : err.message}`))
          return
        }
        resolve(stdout)
      }
    )
  })
}

async function download(url) {
  try {
    return await downloadIPv4(url)
  } catch (err) {
    try {
      const res = await fetch(url)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return Buffer.from(await res.arrayBuffer())
    } catch (err2) {
      return await downloadWithCurl(url)
    }
  }
}

async function main() {
  if (existsSync(join(OUT_DIR, 'model.json'))) {
    console.log('模型已存在，跳过下载:', OUT_DIR)
    return
  }
  await mkdir(OUT_DIR, { recursive: true })
  console.log('下载 model.json ...')
  const modelBuf = await download(`${REMOTE_BASE}/model.json`)
  const model = JSON.parse(modelBuf.toString('utf-8'))
  await writeFile(join(OUT_DIR, 'model.json'), modelBuf)

  const paths = new Set()
  for (const group of model.weightsManifest || []) {
    for (const p of group.paths || []) paths.add(p)
  }
  if (paths.size === 0) throw new Error('model.json 中未找到权重分片')

  for (const p of paths) {
    console.log('下载分片:', p)
    const buf = await download(`${REMOTE_BASE}/${p}`)
    await writeFile(join(OUT_DIR, p), buf)
  }
  console.log(`完成，共 ${paths.size} 个分片，输出目录: ${OUT_DIR}`)
}

main().catch((err) => {
  console.error('模型下载失败:', err.message)
  console.error('运行时将自动回退到 CDN 加载。')
  process.exitCode = 0
})
