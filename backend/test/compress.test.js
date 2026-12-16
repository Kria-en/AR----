const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const zlib = require('zlib');
const express = require('express');
const { compression, pickEncoding } = require('../src/utils/compress');

// 起一个最小的 Express 服务，用真实 HTTP 请求验证压缩行为
async function withServer(build, run) {
  const app = express();
  app.use(compression());
  build(app);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    await run(port);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

// 手动发请求并解压，避免 fetch 自动解压后看不到原始响应头
function get(port, path, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port, path, headers }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        let body = Buffer.concat(chunks);
        if (res.headers['content-encoding'] === 'gzip') body = zlib.gunzipSync(body);
        if (res.headers['content-encoding'] === 'br') body = zlib.brotliDecompressSync(body);
        resolve({ headers: res.headers, body: body.toString('utf8'), status: res.statusCode });
      });
    });
    req.on('error', reject);
  });
}

test('编码协商：优先 br，其次 gzip，都不支持时不压缩', () => {
  assert.equal(pickEncoding('gzip, deflate, br'), 'br');
  assert.equal(pickEncoding('gzip, deflate'), 'gzip');
  assert.equal(pickEncoding(''), '');
  assert.equal(pickEncoding(undefined), '');
});

test('较大的 JSON 响应被 gzip 压缩，内容保持一致', async () => {
  const payload = { list: Array.from({ length: 300 }, (_, i) => `地标-${i}`) };
  await withServer(
    (app) => app.get('/json', (req, res) => res.json(payload)),
    async (port) => {
      const res = await get(port, '/json', { 'accept-encoding': 'gzip' });
      assert.equal(res.status, 200);
      assert.equal(res.headers['content-encoding'], 'gzip');
      assert.match(String(res.headers.vary || ''), /Accept-Encoding/i);
      assert.deepEqual(JSON.parse(res.body), payload);
      // Content-Length 记录的是压缩后的体积，应明显小于原文
      assert.ok(Number(res.headers['content-length']) < Buffer.byteLength(res.body));
    }
  );
});

test('浏览器同时支持 br 时用 brotli 压缩', async () => {
  const payload = { list: Array.from({ length: 300 }, (_, i) => `宝藏-${i}`) };
  await withServer(
    (app) => app.get('/json', (req, res) => res.json(payload)),
    async (port) => {
      const res = await get(port, '/json', { 'accept-encoding': 'br, gzip' });
      assert.equal(res.headers['content-encoding'], 'br');
      assert.deepEqual(JSON.parse(res.body), payload);
    }
  );
});

test('小响应与不支持压缩的请求保持原样', async () => {
  await withServer(
    (app) => app.get('/small', (req, res) => res.json({ ok: true })),
    async (port) => {
      const gzip = await get(port, '/small', { 'accept-encoding': 'gzip' });
      assert.equal(gzip.headers['content-encoding'], undefined);
      assert.deepEqual(JSON.parse(gzip.body), { ok: true });

      const plain = await get(port, '/small');
      assert.equal(plain.headers['content-encoding'], undefined);
    }
  );
});

test('SSE 流式响应不被缓冲压缩', async () => {
  await withServer(
    (app) =>
      app.get('/stream', (req, res) => {
        res.setHeader('Content-Type', 'text/event-stream');
        res.write(`data: ${'x'.repeat(2000)}\n\n`);
        res.end('data: [done]\n\n');
      }),
    async (port) => {
      const res = await get(port, '/stream', { 'accept-encoding': 'gzip, br' });
      assert.equal(res.headers['content-encoding'], undefined);
      assert.match(res.body, /^data: x+/);
      assert.ok(res.body.trimEnd().endsWith('data: [done]'));
    }
  );
});
