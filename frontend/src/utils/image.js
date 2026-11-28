// 图片处理工具：上传前统一压缩，降低接口体积（后台参考图、识别测试共用）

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
