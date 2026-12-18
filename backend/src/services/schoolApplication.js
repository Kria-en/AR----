// 学校入驻申请的字段校验与清洗（纯函数，便于单测）
const { CODE_RE } = require('./schoolImport');

const PHONE_RE = /^[0-9+\-\s]{6,20}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function text(value, max) {
  return String(value === undefined || value === null ? '' : value)
    .trim()
    .slice(0, max);
}

function normalizeApplication(body = {}) {
  const name = text(body.name, 40);
  const code = text(body.code, 32).toLowerCase();
  const address = text(body.address, 120);
  const contactName = text(body.contactName, 20);
  const contactPhone = text(body.contactPhone, 20);
  const contactEmail = text(body.contactEmail, 60);
  const expectedRaw = Number(body.expectedUsers);

  if (!name) return { ok: false, code: 'INVALID_NAME', message: '请填写学校名称' };
  if (!CODE_RE.test(code)) {
    return {
      ok: false,
      code: 'INVALID_CODE',
      message: '学校编码需为 2-32 位小写字母、数字、下划线或连字符'
    };
  }
  if (!address) return { ok: false, code: 'INVALID_ADDRESS', message: '请填写学校地址' };
  if (!contactName) return { ok: false, code: 'INVALID_CONTACT', message: '请填写联系人' };
  if (!PHONE_RE.test(contactPhone)) {
    return { ok: false, code: 'INVALID_PHONE', message: '请填写有效的联系电话' };
  }
  if (!contactEmail) return { ok: false, code: 'INVALID_EMAIL', message: '请填写联系邮箱' };
  if (!EMAIL_RE.test(contactEmail)) {
    return { ok: false, code: 'INVALID_EMAIL', message: '邮箱格式不正确' };
  }
  if (Number.isFinite(expectedRaw) && (expectedRaw < 0 || expectedRaw > 100000)) {
    return { ok: false, code: 'INVALID_EXPECTED', message: '预计人数需在 0-100000 之间' };
  }

  return {
    ok: true,
    value: {
      name,
      code,
      address,
      contactName,
      contactPhone,
      contactEmail,
      expectedUsers: Number.isFinite(expectedRaw) ? Math.round(expectedRaw) : 0
    }
  };
}

module.exports = { normalizeApplication, PHONE_RE, EMAIL_RE };
