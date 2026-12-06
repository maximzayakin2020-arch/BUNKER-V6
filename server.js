
'use strict';
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const { createRoomStore, RoomError } = require('./rooms');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8'
};

const publicFiles = new Set([
  'index.html', 'style.css', 'app.js', 'sw.js'
]);

const routes = new Set([
  'create', 'join', 'state', 'start', 'move', 'leave'
]);

function error(status, message) {
  return new RoomError(status, message);
}

function json(res, status, value) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(value));
}

async function readBody(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || ''))
    throw error(415, 'Требуется JSON');

  const chunks = [];
  let size = 0;

  for await (const chunk of req.iterator({destroyOnReturn:false})) {
    size += chunk.length;
    if (size > 16384) {
      req.resume();
      throw error(413, 'Запрос слишком большой');
    }
    chunks.push(chunk);
  }

  let input;
  try {
    input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw error(400, 'Некорректный JSON');
  }

  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw error(400, 'Требуется объект JSON');

  return input;
}

function createServer({
  engine,
  publicDir = __dirname,
  origin = process.env.BUNKER_PUBLIC_ORIGIN || process.env.RENDER_EXTERNAL_URL || '',
  trustProxy = process.env.BUNKER_TRUST_PROXY === '1',
  rateLimit = 600,
  windowMs = 60000
} = {}) {
  if (!engine) throw new Error('Не передан игровой движок');

  const store = createRoomStore(engine);
  const buckets = new Map();
  const root = path.resolve(publicDir);
  const allowedOrigin = origin ? new URL(origin).origin : '';

  function limit(req) {
    const ip = (
      trustProxy
        ? String(req.headers['x-forwarded-for'] || '').split(',').pop().trim()
        : ''
    ) || req.socket.remoteAddress || 'unknown';

    const now = Date.now();
    let b = buckets.get(ip);

    if (!b || b.until <= now) {
      if (!b && buckets.size >= 10000) return false;
      b = {count:0, until:now + windowMs};
      buckets.set(ip, b);
    }

    return ++b.count <= rateLimit;
  }

  const server = http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
    );

    try {
      const raw = (req.url || '/').split('?')[0];
      let url;

      try {
        url = decodeURIComponent(raw);
      } catch {
        throw error(400, 'Некорректный адрес');
      }

      if (
        !url.startsWith('/') ||
        url.includes('\\') ||
        url.includes('\0') ||
        url.split('/').some(s => s === '..' || s.startsWith('.'))
      ) {
        throw error(403, 'Доступ запрещён');
      }

      if (url === '/api/ping' && req.method === 'GET') {
        return json(res, 200, {online:true, version:6});
      }

      if (url.startsWith('/api/')) {
        const route = url.slice(5);

        if (!routes.has(route))
          throw error(404, 'Маршрут не найден');

        if (req.method !== 'POST') {
          res.setHeader('Allow', 'POST');
          throw error(405, 'Требуется POST');
        }

        const expected = allowedOrigin ||
          `${req.socket.encrypted ? 'https' : 'http'}://${req.headers.host}`;

        if (req.headers.origin && req.headers.origin !== expected)
          throw error(403, 'Недопустимый источник');

        if (req.headers['sec-fetch-site'] === 'cross-site')
          throw error(403, 'Недопустимый источник');

        if (!limit(req)) {
          res.setHeader('Retry-After', String(Math.ceil(windowMs / 1000)));
          throw error(429, 'Слишком много запросов');
        }

        const input = await readBody(req);

        if (route === 'create' || route === 'join') {
          if (
            typeof input.name !== 'string' ||
            !input.name.trim() ||
            input.name.length > 64 ||
            /[<>\u0000-\u001f]/.test(input.name)
          ) {
            throw error(400, 'Некорректное имя');
          }
        }

        if (
          route !== 'create' &&
          (
            typeof input.code !== 'string' ||
            !/^[a-f0-9]{8}$/i.test(input.code.trim())
          )
        ) {
          throw error(400, 'Некорректный код комнаты');
        }

        return json(
          res,
          route === 'create' ? 201 : 200,
          store[route](input)
        );
      }

      if (!['GET', 'HEAD'].includes(req.method)) {
        res.setHeader('Allow', 'GET, HEAD');
        throw error(405, 'Метод не поддерживается');
      }

      const relative = url === '/' ? 'index.html' : url.slice(1);

      if (!publicFiles.has(relative))
        throw error(404, 'Файл не найден');

      const mime = MIME[path.extname(relative).toLowerCase()];

      if (!mime)
        throw error(404, 'Файл не найден');

      const file = path.resolve(root, relative);

      if (!file.startsWith(root + path.sep))
        throw error(403, 'Доступ запрещён');

      let real, realRoot, stat;

      try {
        realRoot = await fs.realpath(root);
        real = await fs.realpath(file);
        stat = await fs.stat(real);
      } catch {
        throw error(404, 'Файл не найден');
      }

      if (real !== path.join(realRoot, relative) || !stat.isFile())
        throw error(403, 'Доступ запрещён');

      if (stat.size > 20 * 1024 * 1024)
        throw error(413, 'Файл слишком большой');

      const data = await fs.readFile(real);

      res.writeHead(200, {
        'Content-Type': mime,
        'Content-Length': data.length,
        'Cache-Control': 'no-cache'
      });

      res.end(req.method === 'HEAD' ? undefined : data);

    } catch (e) {
      if (res.destroyed || res.writableEnded) return;
      if (res.headersSent) return res.destroy();

      const status = e instanceof RoomError ? e.status : 500;

      if (status === 500)
        console.error('Internal server error:', e.name);

      json(
        res,
        status,
        status === 500
          ? {error:'Внутренняя ошибка сервера'}
          : {error:e.message}
      );
    }
  });

  server.requestTimeout = 15000;
  server.headersTimeout = 10000;
  server.maxHeadersCount = 64;

  const timer = setInterval(() => {
    store.cleanup();
    for (const [ip, b] of buckets) {
      if (b.until <= Date.now()) buckets.delete(ip);
    }
  }, 30000);

  timer.unref();
  server.on('close', () => clearInterval(timer));

  return server;
}

if (require.main === module) {
  const engine = require('./engine');
  const port = Number(
    process.env.PORT || process.env.BUNKER_PORT || 8080
  );

  createServer({engine}).listen(
    port,
    '0.0.0.0',
    () => console.log(`BUNKER V6: ${port}`)
  );
}

module.exports = { createServer };
