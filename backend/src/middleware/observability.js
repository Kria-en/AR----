// 轻量可观测与安全中间件：不引入 helmet/morgan，保持依赖极简。
const LEVELS = { error: 0, warn: 1, info: 2 };

function createRequestLogger({ logLevel = 'info' } = {}) {
  const threshold = LEVELS[logLevel] === undefined ? LEVELS.info : LEVELS[logLevel];

  return function requestLogger(req, res, next) {
    const start = process.hrtime.bigint();

    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
      const user = req.user ? ` user=${req.user._id}` : '';
      const line = `${req.method} ${req.originalUrl} ${res.statusCode} ${durationMs.toFixed(1)}ms${user}`;

      if (res.statusCode >= 500) {
        console.error(`[http] ${line}`);
      } else if (res.statusCode >= 400) {
        if (threshold >= LEVELS.warn) console.warn(`[http] ${line}`);
      } else if (req.path !== '/api/health' && req.path !== '/api/ready') {
        if (threshold >= LEVELS.info) console.log(`[http] ${line}`);
      }
    });

    next();
  };
}

// 基础安全响应头：防止 MIME 嗅探、点击劫持与 Referer 泄露
function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'geolocation=(self), camera=(self), microphone=()');
  next();
}

function notFoundHandler(req, res) {
  res.status(404).json({ error: '接口不存在', code: 'NOT_FOUND' });
}

// 统一错误出口：优先使用错误对象上的 status/code，未知错误不泄露堆栈
function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  const status = Number(err && err.status) || 500;
  const code = (err && err.code) || (status === 500 ? 'INTERNAL_ERROR' : 'REQUEST_FAILED');
  const message = status >= 500 ? '服务器内部错误' : err.message || '请求失败';

  if (status >= 500) {
    console.error('[error]', err && err.stack ? err.stack : err);
  }

  res.status(status).json({ error: message, code });
}

module.exports = {
  createRequestLogger,
  securityHeaders,
  notFoundHandler,
  errorHandler
};
