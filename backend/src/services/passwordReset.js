// 邮箱验证码：找回密码 / 绑定邮箱共用一套生成、校验与限次逻辑。
const crypto = require('crypto');
const PasswordResetCode = require('../models/PasswordResetCode');

const CODE_LENGTH = 6;
const CODE_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const RESEND_COOLDOWN_MS = 60 * 1000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function mailSecret() {
  return String(process.env.JWT_SECRET || 'campus-ar-treasure-mail-code');
}

// 邮箱统一小写去空格；不合法返回空串
function normalizeEmail(value) {
  const email = String(value || '').trim().toLowerCase();
  if (!email || email.length > 128 || !EMAIL_PATTERN.test(email)) return '';
  return email;
}

// 生成固定长度数字验证码；randomInt 可注入便于测试
function generateCode(randomInt = crypto.randomInt) {
  return String(randomInt(0, 10 ** CODE_LENGTH)).padStart(CODE_LENGTH, '0');
}

function hashCode(code, secret = mailSecret()) {
  return crypto.createHash('sha256').update(`${secret}:${String(code || '').trim()}`).digest('hex');
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a || ''));
  const right = Buffer.from(String(b || ''));
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

/**
 * 纯函数：判断验证码记录是否可用。
 * 返回 { ok, reason }，reason 用于路由给出具体提示。
 */
function evaluateCode({ record, code, secret = mailSecret(), now = Date.now() } = {}) {
  if (!record || record.consumedAt) return { ok: false, reason: 'NO_CODE' };
  const expiresAt = record.expiresAt instanceof Date ? record.expiresAt.getTime() : Number(record.expiresAt);
  if (!Number.isFinite(expiresAt) || expiresAt <= now) return { ok: false, reason: 'EXPIRED' };
  if (Number(record.attempts || 0) >= MAX_ATTEMPTS) return { ok: false, reason: 'TOO_MANY_ATTEMPTS' };
  if (!safeEqual(hashCode(code, secret), record.codeHash)) return { ok: false, reason: 'INVALID_CODE' };
  return { ok: true };
}

function isCodeFormatValid(code) {
  return new RegExp(`^\\d{${CODE_LENGTH}}$`).test(String(code || '').trim());
}

// 最近一次验证码仍在冷却时间内则不再重复发送，避免被刷短信/邮件
async function findRecentCode(userId, purpose, now = Date.now()) {
  const record = await PasswordResetCode.findOne({ userId, purpose }).sort({ createdAt: -1 });
  if (!record) return null;
  const createdAt = new Date(record.createdAt).getTime();
  if (!Number.isFinite(createdAt) || now - createdAt > RESEND_COOLDOWN_MS) return null;
  return record;
}

// 作废旧验证码并生成新验证码，返回明文验证码用于发信
async function issueCode({ userId, email, purpose, now = Date.now() }) {
  await PasswordResetCode.updateMany(
    { userId, purpose, consumedAt: null },
    { $set: { consumedAt: new Date(now) } }
  );
  const code = generateCode();
  await PasswordResetCode.create({
    userId,
    email,
    purpose,
    codeHash: hashCode(code),
    attempts: 0,
    createdAt: new Date(now),
    expiresAt: new Date(now + CODE_TTL_MS)
  });
  return code;
}

/**
 * 校验并消费验证码：错误一次计一次尝试，命中后立即标记已用（幂等，不能重复使用）。
 */
async function verifyAndConsume({ userId, email, purpose, code, now = Date.now() }) {
  if (!isCodeFormatValid(code)) return { ok: false, reason: 'INVALID_CODE' };
  const record = await PasswordResetCode.findOne({ userId, purpose, email }).sort({ createdAt: -1 });
  const result = evaluateCode({ record, code, now });
  if (!result.ok) {
    if (result.reason === 'INVALID_CODE') {
      await PasswordResetCode.updateOne({ _id: record._id }, { $inc: { attempts: 1 } });
    }
    return result;
  }
  // 条件更新保证并发下同一验证码只生效一次
  const consumed = await PasswordResetCode.findOneAndUpdate(
    { _id: record._id, consumedAt: null },
    { $set: { consumedAt: new Date(now) } },
    { new: true }
  );
  if (!consumed) return { ok: false, reason: 'NO_CODE' };
  return { ok: true };
}

function buildResetMail({ code, account, minutes = CODE_TTL_MS / 60000 }) {
  const subject = '校园AR寻宝 找回密码验证码';
  const text = [
    `你正在为账号「${account}」重置密码，本次验证码：${code}`,
    `验证码 ${minutes} 分钟内有效。如果不是你本人操作，请忽略本邮件，密码不会被修改。`
  ].join('\n');
  const html = `
    <div style="font-family:-apple-system,'PingFang SC',sans-serif;line-height:1.7;color:#1f2937">
      <p>你正在为账号 <strong>${account}</strong> 重置密码，本次验证码：</p>
      <p style="font-size:26px;font-weight:700;letter-spacing:6px;color:#0f766e">${code}</p>
      <p>验证码 ${minutes} 分钟内有效。如果不是你本人操作，请忽略本邮件，密码不会被修改。</p>
    </div>`;
  return { subject, text, html };
}

function buildBindMail({ code, email, minutes = CODE_TTL_MS / 60000 }) {
  const subject = '校园AR寻宝 邮箱绑定验证码';
  const text = [
    `你正在把这个邮箱（${email}）绑定到校园AR寻宝账号，本次验证码：${code}`,
    `验证码 ${minutes} 分钟内有效。如果不是你本人操作，请忽略本邮件。`
  ].join('\n');
  const html = `
    <div style="font-family:-apple-system,'PingFang SC',sans-serif;line-height:1.7;color:#1f2937">
      <p>你正在把这个邮箱（<strong>${email}</strong>）绑定到校园AR寻宝账号，本次验证码：</p>
      <p style="font-size:26px;font-weight:700;letter-spacing:6px;color:#0f766e">${code}</p>
      <p>验证码 ${minutes} 分钟内有效。如果不是你本人操作，请忽略本邮件。</p>
    </div>`;
  return { subject, text, html };
}

module.exports = {
  CODE_LENGTH,
  CODE_TTL_MS,
  MAX_ATTEMPTS,
  RESEND_COOLDOWN_MS,
  normalizeEmail,
  generateCode,
  hashCode,
  evaluateCode,
  isCodeFormatValid,
  findRecentCode,
  issueCode,
  verifyAndConsume,
  buildResetMail,
  buildBindMail
};
