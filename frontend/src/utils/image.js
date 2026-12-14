// 图片处理工具：上传前统一压缩，降低接口体积（后台参考图、识别测试共用）

function escapeXml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;'
      case '<':
        return '&lt;'
      case '>':
        return '&gt;'
      case '"':
        return '&quot;'
      default:
        return '&apos;'
    }
  })
}

// 本地生成的封面兜底图：不依赖任何外部图床，外部图片失效时仍能正常展示
export function landmarkFallback(name = '') {
  const initial = escapeXml(String(name).trim().slice(0, 1) || '宝')
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360">' +
    '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0" stop-color="#243a2f"/><stop offset="1" stop-color="#101a14"/>' +
    '</linearGradient></defs>' +
    '<rect width="480" height="360" fill="url(#g)"/>' +
    '<circle cx="240" cy="164" r="82" fill="none" stroke="#c9a86a" stroke-opacity="0.35" stroke-width="2"/>' +
    `<text x="240" y="164" text-anchor="middle" dominant-baseline="central" font-family="Georgia,serif" font-size="88" fill="#d9bf85">${initial}</text>` +
    '<text x="240" y="292" text-anchor="middle" font-family="Georgia,serif" font-size="18" fill="#9fae9c" letter-spacing="6">校园地标</text>' +
    '</svg>'
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

// 图片加载失败时替换为本地兜底图，避免出现空白/黑块
export function applyImageFallback(event, name, fallback = landmarkFallback) {
  const img = event.currentTarget
  if (img.dataset.fallbackApplied) return
  img.dataset.fallbackApplied = '1'
  img.src = fallback(name)
}

export function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

export function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = src
  })
}

// 等比缩放到最长边不超过 max，返回目标宽高
export function calcTargetSize(width, height, max = 640) {
  const w = Number(width) || 0
  const h = Number(height) || 0
  if (w <= 0 || h <= 0) return { width: 1, height: 1 }
  const scale = Math.min(1, Number(max) / Math.max(w, h))
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale))
  }
}

// 读取文件、等比压缩并导出 JPEG dataURL
export async function compressImage(file, max = 640, quality = 0.82) {
  const dataUrl = await fileToDataUrl(file)
  const img = await loadImageElement(dataUrl)
  const size = calcTargetSize(img.width, img.height, max)
  const canvas = document.createElement('canvas')
  canvas.width = size.width
  canvas.height = size.height
  const ctx = canvas.getContext('2d')
  ctx.drawImage(img, 0, 0, size.width, size.height)
  return canvas.toDataURL('image/jpeg', quality)
}
