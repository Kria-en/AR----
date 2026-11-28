// 地标图片资产化：把 base64 DataURL 落盘为可复用的静态 URL。
// 以内容哈希命名，天然去重；同一张图重复导入不会产生新文件。
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const UPLOAD_DIR = path.join(__dirname, '../../uploads/landmarks');
const URL_PREFIX = '/uploads/landmarks';
const DATA_URL_RE = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$/i;

function saveDataUrl(dataUrl) {
  const match = DATA_URL_RE.exec(String(dataUrl || '').trim());
  if (!match) return null;

  const rawExt = match[1].toLowerCase();
  const ext = rawExt === 'jpeg' ? 'jpg' : rawExt;
  const buffer = Buffer.from(match[2].replace(/\s/g, ''), 'base64');
  if (!buffer.length) return null;

  const hash = crypto.createHash('sha1').update(buffer).digest('hex');
  const filename = `${hash}.${ext}`;
  const target = path.join(UPLOAD_DIR, filename);

  if (!fs.existsSync(target)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    fs.writeFileSync(target, buffer);
  }
  return `${URL_PREFIX}/${filename}`;
}

// dataURL → 文件 URL；普通 URL 原样保留；无法解析的项丢弃
function materializeImages(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((item) => {
      const value = String(item || '').trim();
      if (!value) return '';
      if (value.startsWith('data:image/')) {
        try {
          return saveDataUrl(value) || '';
        } catch (err) {
          return '';
        }
      }
      return value;
    })
    .filter(Boolean);
}

module.exports = { saveDataUrl, materializeImages, UPLOAD_DIR };
