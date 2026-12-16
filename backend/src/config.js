// 环境变量集中校验：启动阶段尽早暴露配置问题，避免运行期才崩溃。
const DEFAULT_JWT_SECRET = 'replace-with-a-long-random-string';
const DEFAULT_DEV_CORS = 'http://localhost:5174,http://localhost:4173';
const LOG_LEVELS = ['error', 'warn', 'info'];

function parsePort(value) {
  const num = Number(value);
  return Number.isInteger(num) && num > 0 && num <= 65535 ? num : null;
}

function parseOrigins(value, fallback) {
  const raw = String(value || fallback || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  return raw.length > 0 ? raw : [];
}

function parseBoolean(value) {
  return ['1', 'true', 'yes', 'on'].includes(String(value || '').toLowerCase());
}

/**
 * 纯函数：根据 env 生成配置与错误列表，便于单元测试。
 * 不读取 process.env，不退出进程。
 */
function validateConfig(env = {}) {
  const errors = [];
  const warnings = [];
  const nodeEnv = env.NODE_ENV || 'development';
  const isProduction = nodeEnv === 'production';

  const port = parsePort(env.PORT || 3000);
  if (port === null) errors.push('PORT 必须是 1-65535 之间的整数');

  const mongoUri = String(env.MONGODB_URI || '').trim();
  if (!mongoUri) errors.push('MONGODB_URI 未配置，无法连接数据库');

  // AUTH_SIGNING_KEY 为部署平台可用别名：部分平台会拒绝名为 JWT_SECRET 的环境变量
  const jwtSecret = String(env.JWT_SECRET || env.AUTH_SIGNING_KEY || '').trim();
  if (!jwtSecret) {
    if (isProduction) errors.push('JWT_SECRET 未配置，生产环境禁止启动');
    else warnings.push('JWT_SECRET 未配置，登录相关接口将不可用');
  } else if (isProduction && (jwtSecret.length < 16 || jwtSecret === DEFAULT_JWT_SECRET)) {
    errors.push('JWT_SECRET 强度不足：生产环境需使用至少 16 位且非默认值的随机字符串');
  }

  const corsOrigin = parseOrigins(env.CORS_ORIGIN, isProduction ? '' : DEFAULT_DEV_CORS);
  if (corsOrigin.length === 0) {
    errors.push('CORS_ORIGIN 未配置，生产环境必须显式指定允许的前端域名');
  }

  // 对象存储为可选项；支持独立 S3_* 变量或单个 ASSET_STORAGE JSON 变量
  const assetStorageRaw = String(env.ASSET_STORAGE || '').trim();
  if (assetStorageRaw) {
    let parsed = null;
    try {
      parsed = JSON.parse(assetStorageRaw);
    } catch (err) {
      parsed = null;
    }
    if (!parsed || typeof parsed !== 'object') {
      errors.push('ASSET_STORAGE 必须是合法的 JSON 对象');
    } else {
      const required = ['endpoint', 'bucket', 'accessKeyId', 'secretAccessKey', 'publicBaseUrl'];
      const missing = required.filter((key) => !String(parsed[key] || '').trim());
      if (missing.length > 0) {
        errors.push(`ASSET_STORAGE 缺少字段：${missing.join('、')}`);
      }
    }
  } else {
    const s3Keys = ['S3_BUCKET', 'S3_ENDPOINT', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY', 'S3_PUBLIC_BASE_URL'];
    const s3Provided = s3Keys.filter((key) => String(env[key] || '').trim());
    if (s3Provided.length > 0 && s3Provided.length < s3Keys.length) {
      const missing = s3Keys.filter((key) => !String(env[key] || '').trim());
      errors.push(`对象存储配置不完整，缺少：${missing.join('、')}`);
    }
  }

  // 邮件服务为可选项（用于找回密码验证码）；配置了就必须完整，避免发送时才报错
  const mailRaw = String(env.MAIL_CONFIG || '').trim();
  if (mailRaw) {
    let parsed = null;
    try {
      parsed = JSON.parse(mailRaw);
    } catch (err) {
      parsed = null;
    }
    if (!parsed || typeof parsed !== 'object') {
      errors.push('MAIL_CONFIG 必须是合法的 JSON 对象');
    } else {
      const missing = ['host', 'user', 'pass'].filter((key) => !String(parsed[key] || '').trim());
      if (missing.length > 0) {
        errors.push(`MAIL_CONFIG 缺少字段：${missing.join('、')}`);
      }
    }
  } else {
    const smtpKeys = ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'];
    const smtpProvided = smtpKeys.filter((key) => String(env[key] || '').trim());
    if (smtpProvided.length > 0 && smtpProvided.length < smtpKeys.length) {
      const missing = smtpKeys.filter((key) => !String(env[key] || '').trim());
      errors.push(`邮件服务配置不完整，缺少：${missing.join('、')}`);
    }
  }

  const logLevel = LOG_LEVELS.includes(env.LOG_LEVEL) ? env.LOG_LEVEL : 'info';

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    config: {
      nodeEnv,
      isProduction,
      port: port || 3000,
      mongoUri,
      jwtSecret,
      corsOrigin,
      jsonBodyLimit: String(env.JSON_BODY_LIMIT || '10mb'),
      logLevel,
      trustProxy: parseBoolean(env.TRUST_PROXY)
    }
  };
}

/**
 * 启动时调用：打印警告，配置非法时退出进程，返回可用的配置对象。
 */
function assertConfig(env = process.env) {
  const result = validateConfig(env);
  result.warnings.forEach((message) => console.warn(`[config] ${message}`));
  if (!result.ok) {
    result.errors.forEach((message) => console.error(`[config] ${message}`));
    process.exit(1);
  }
  // 使用别名时回填到 JWT_SECRET，其余模块统一从 process.env.JWT_SECRET 读取
  if (!env.JWT_SECRET && env.AUTH_SIGNING_KEY) {
    env.JWT_SECRET = result.config.jwtSecret;
  }
  return result.config;
}

module.exports = { validateConfig, assertConfig, DEFAULT_JWT_SECRET, LOG_LEVELS };
