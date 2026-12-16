// 响应压缩：用 Node 内置 zlib 实现 br / gzip，不引入第三方依赖。
// 只压缩文本类响应；SSE（text/event-stream）与图片等二进制直接透传，避免流式接口被缓冲。
const zlib = require('zlib');

const DEFAULT_THRESHOLD = 1024;
const COMPRESSIBLE_TYPE =
  /^(?:text\/|application\/(?:json|javascript|ecmascript|xml|manifest\+json|x-www-form-urlencoded)|image\/svg\+xml)/i;
const SKIP_TYPE = /^(?:text\/event-stream|multipart\/)|^image\/(?!svg)/i;

// 优先 br，其次 gzip；都不支持时不压缩
function pickEncoding(acceptEncoding) {
  const value = String(acceptEncoding || '');
  if (/\bbr\b/i.test(value)) return 'br';
  if (/\bgzip\b/i.test(value)) return 'gzip';
  return '';
}

function toBuffer(chunk, encoding) {
  if (Buffer.isBuffer(chunk)) return chunk;
  if (typeof chunk === 'string') {
    return Buffer.from(chunk, typeof encoding === 'string' ? encoding : 'utf8');
  }
  return Buffer.from(chunk || '');
}

function compressBuffer(buffer, codec) {
  return new Promise((resolve, reject) => {
    const done = (err, out) => (err ? reject(err) : resolve(out));
    if (codec === 'br') {
      // 质量 4：压缩率与 CPU 的折中，避免拖慢单核部署
      zlib.brotliCompress(buffer, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } }, done);
      return;
    }
    zlib.gzip(buffer, { level: 6 }, done);
  });
}

function compression({ threshold = DEFAULT_THRESHOLD } = {}) {
  return function compressionMiddleware(req, res, next) {
    const codec = pickEncoding(req.headers['accept-encoding']);
    if (!codec || req.method === 'HEAD') return next();

    const originalWrite = res.write;
    const originalEnd = res.end;
    // '' 未决定；'buffer' 缓冲后压缩；'pass' 原样透传
    let mode = '';
    let chunks = [];

    const decide = (fallbackLength) => {
      if (mode) return mode;
      const type = String(res.getHeader('Content-Type') || '');
      const declared = Number(res.getHeader('Content-Length') || 0);
      const length = declared || fallbackLength || 0;
      const compressible =
        !res.headersSent &&
        !res.getHeader('Content-Encoding') &&
        COMPRESSIBLE_TYPE.test(type) &&
        !SKIP_TYPE.test(type);
      if (!compressible || length < threshold) {
        mode = 'pass';
        return mode;
      }
      mode = 'buffer';
      res.removeHeader('Content-Length');
      res.setHeader('Content-Encoding', codec);
      const vary = String(res.getHeader('Vary') || '');
      if (!vary) res.setHeader('Vary', 'Accept-Encoding');
      else if (!/accept-encoding/i.test(vary)) res.setHeader('Vary', `${vary}, Accept-Encoding`);
      return mode;
    };

    res.write = function write(chunk, encoding, callback) {
      if (decide() === 'pass') return originalWrite.call(this, chunk, encoding, callback);
      if (chunk) chunks.push(toBuffer(chunk, encoding));
      if (typeof callback === 'function') callback();
      return true;
    };

    res.end = function end(chunk, encoding, callback) {
      let payload = chunk;
      let payloadEncoding = encoding;
      let cb = callback;
      if (typeof payload === 'function') {
        cb = payload;
        payload = null;
        payloadEncoding = null;
      }
      if (typeof payloadEncoding === 'function') {
        cb = payloadEncoding;
        payloadEncoding = null;
      }
      const tail = payload ? toBuffer(payload, payloadEncoding) : null;
      if (decide(tail ? tail.length : undefined) === 'pass') {
        return originalEnd.call(this, payload, payloadEncoding, cb);
      }
      if (tail) chunks.push(tail);
      const body = Buffer.concat(chunks);
      chunks = [];
      compressBuffer(body, codec)
        .then((out) => {
          res.setHeader('Content-Length', String(out.length));
          originalEnd.call(res, out, null, cb);
        })
        .catch(() => {
          // 压缩失败退回原始内容，保证响应不丢
          res.removeHeader('Content-Encoding');
          res.setHeader('Content-Length', String(body.length));
          originalEnd.call(res, body, null, cb);
        });
      return res;
    };

    next();
    return undefined;
  };
}

module.exports = { compression, pickEncoding, COMPRESSIBLE_TYPE };
