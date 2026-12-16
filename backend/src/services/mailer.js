// 邮件发送：支持单个 MAIL_CONFIG JSON 变量，或独立的 SMTP_* 变量。
// 未配置时统一抛出 MAIL_NOT_CONFIGURED，由路由转为明确的错误提示。
const nodemailer = require('nodemailer');

const DEFAULT_PORT = 465;
const DEFAULT_SUBJECT = '校园AR寻宝 找回密码验证码';

function pickString(source, key) {
  return String((source && source[key]) || '').trim();
}

function parsePort(value) {
  const num = Number(value);
  return Number.isInteger(num) && num > 0 && num <= 65535 ? num : null;
}

function buildConfig(host, port, secure, user, pass, from) {
  if (!host || !user || !pass) return null;
  const resolvedPort = parsePort(port) || DEFAULT_PORT;
  return {
    host,
    port: resolvedPort,
    // 465 为隐式 TLS；587 等端口使用 STARTTLS
    secure: secure === undefined || secure === null ? resolvedPort === 465 : Boolean(secure),
    user,
    pass,
    from: from || user
  };
}

/**
 * 纯函数：从 env 解析邮件配置，未配置或不完整时返回 null。
 * MAIL_CONFIG 优先（部署平台限制变量数量时只配一个 JSON）。
 */
function readMailConfig(env = process.env) {
  const raw = pickString(env, 'MAIL_CONFIG');
  if (raw) {
    let parsed = null;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      return null;
    }
    if (!parsed || typeof parsed !== 'object') return null;
    return buildConfig(
      pickString(parsed, 'host'),
      parsed.port,
      parsed.secure,
      pickString(parsed, 'user'),
      pickString(parsed, 'pass'),
      pickString(parsed, 'from')
    );
  }
  return buildConfig(
    pickString(env, 'SMTP_HOST'),
    pickString(env, 'SMTP_PORT'),
    env.SMTP_SECURE === undefined ? undefined : ['1', 'true', 'yes', 'on'].includes(String(env.SMTP_SECURE).toLowerCase()),
    pickString(env, 'SMTP_USER'),
    pickString(env, 'SMTP_PASS'),
    pickString(env, 'SMTP_FROM')
  );
}

function isMailConfigured(env = process.env) {
  return readMailConfig(env) !== null;
}

let transport = null;
let transportKey = '';

function getTransport(config) {
  const key = `${config.host}:${config.port}:${config.secure}:${config.user}:${config.pass}`;
  if (transport && transportKey === key) return transport;
  transport = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: { user: config.user, pass: config.pass }
  });
  transportKey = key;
  return transport;
}

// 测试用：替换底层发送实现，避免真的发信
let sendImpl = null;

function setSendImpl(impl) {
  sendImpl = typeof impl === 'function' ? impl : null;
}

async function sendMail({ to, subject = DEFAULT_SUBJECT, text = '', html = '' } = {}) {
  const config = readMailConfig();
  if (!config) {
    const error = new Error('邮件服务未配置，暂不能发送验证码');
    error.code = 'MAIL_NOT_CONFIGURED';
    throw error;
  }
  const payload = { from: config.from, to, subject, text, html };
  if (sendImpl) return sendImpl(payload, config);
  return getTransport(config).sendMail(payload);
}

module.exports = {
  readMailConfig,
  isMailConfigured,
  sendMail,
  setSendImpl,
  DEFAULT_SUBJECT
};
