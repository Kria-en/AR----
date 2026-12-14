// 学校批量导入的行校验与账号生成（纯函数，便于单测）
const crypto = require('crypto');

const CODE_RE = /^[a-z0-9_-]{2,32}$/;
const USERNAME_RE = /^[a-zA-Z0-9_-]{3,32}$/;
const PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

function text(value, max) {
  return String(value === undefined || value === null ? '' : value)
    .trim()
    .slice(0, max);
}

function numberOrNull(value) {
  if (value === undefined || value === null || String(value).trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : NaN;
}

function normalizeRow(row = {}, index = 0) {
  const line = Number(row.line) > 0 ? Number(row.line) : index + 2;
  const name = text(row.name, 40);
  const code = text(row.code, 32).toLowerCase();
  const address = text(row.address, 120);
  // 可选列：省级行政区，超长直接截断，旧 CSV 无此列时为空
  const province = text(row.province, 20);
  const lat = numberOrNull(row.lat);
  const lng = numberOrNull(row.lng);
  const zoomRaw = numberOrNull(row.zoom);
  const adminUsername = text(row.adminUsername, 32);
  const adminNickname = text(row.adminNickname, 32);
  const adminPassword = String(row.adminPassword || '');
  // 可选：从模板校区克隆内容（模板校区的 code）
  const templateCode = text(row.templateCode, 32).toLowerCase();

  if (!name) return { ok: false, line, name, code, error: '缺少学校名称' };
  if (!CODE_RE.test(code)) {
    return { ok: false, line, name, code, error: '学校编码需为 2-32 位小写字母/数字/下划线/短横线' };
  }
  if (Number.isNaN(lat) || Number.isNaN(lng)) {
    return { ok: false, line, name, code, error: '经纬度必须是数字' };
  }
  if ((lat === null) !== (lng === null)) {
    return { ok: false, line, name, code, error: '经纬度需要同时填写' };
  }
  if (lat !== null && (lat < -90 || lat > 90 || lng < -180 || lng > 180)) {
    return { ok: false, line, name, code, error: '经纬度超出合法范围' };
  }
  if (lat === null && !address) {
    return { ok: false, line, name, code, error: '请填写学校地址或经纬度' };
  }

  let zoom = zoomRaw === null ? 16 : zoomRaw;
  if (Number.isNaN(zoom) || zoom < 10 || zoom > 19) {
    return { ok: false, line, name, code, error: '缩放级别需在 10-19 之间' };
  }
  zoom = Math.round(zoom);

  if (adminUsername && !USERNAME_RE.test(adminUsername)) {
    return {
      ok: false,
      line,
      name,
      code,
      error: '管理员用户名需为 3-32 位字母/数字/下划线/短横线'
    };
  }
  if (adminNickname.length > 32) {
    return { ok: false, line, name, code, error: '管理员昵称最多 32 字' };
  }
  if (adminPassword && adminPassword.length < 6) {
    return { ok: false, line, name, code, error: '管理员密码至少 6 位' };
  }

  return {
    ok: true,
    value: {
      line,
      name,
      code,
      address,
      province,
      lat,
      lng,
      zoom,
      adminUsername,
      adminNickname,
      adminPassword,
      templateCode
    }
  };
}

function generatePassword(length = 10) {
  let result = '';
  for (let i = 0; i < length; i += 1) {
    result += PASSWORD_ALPHABET[crypto.randomInt(PASSWORD_ALPHABET.length)];
  }
  return result;
}

function buildAdminUsername(code) {
  const base = `admin_${String(code || 'school').replace(/[^a-z0-9_-]/gi, '')}`.slice(0, 28);
  return base.length >= 3 ? base : 'admin_school';
}

module.exports = {
  normalizeRow,
  generatePassword,
  buildAdminUsername,
  CODE_RE,
  USERNAME_RE
};
