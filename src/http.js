'use strict';
const fs = require('fs');
const path = require('path');
const { config } = require('./config');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.pdf': 'application/pdf',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
};

function send(res, status, body, headers = {}) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body));
  res.writeHead(status, { 'Content-Length': buf.length, 'X-Content-Type-Options': 'nosniff', ...headers });
  res.end(buf);
}
function html(res, status, body, headers = {}) {
  send(res, status, body, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
}
function json(res, status, obj, headers = {}) {
  send(res, status, JSON.stringify(obj), { 'Content-Type': 'application/json; charset=utf-8', ...headers });
}
function redirect(res, location, headers = {}) {
  res.writeHead(302, { Location: location, ...headers });
  res.end();
}

function readBody(req, limit = config.maxUploadBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(Object.assign(new Error('too large'), { code: 'TOO_LARGE' }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function parseMultipart(body, boundary) {
  const parts = [];
  const delim = Buffer.from(`--${boundary}`);
  let idx = body.indexOf(delim);
  while (idx !== -1) {
    const start = idx + delim.length;
    if (body.slice(start, start + 2).toString() === '--') break;
    const next = body.indexOf(delim, start);
    if (next === -1) break;
    const chunk = body.slice(start + 2, Math.max(start + 2, next - 2));
    const sep = chunk.indexOf('\r\n\r\n');
    if (sep !== -1) {
      const headers = chunk.slice(0, sep).toString('utf8');
      const data = chunk.slice(sep + 4);
      const nameM = /name="([^"]*)"/i.exec(headers);
      const fileM = /filename="([^"]*)"/i.exec(headers);
      const ctM = /content-type:\s*([^\r\n]+)/i.exec(headers);
      parts.push({
        name: nameM ? nameM[1] : '',
        filename: fileM ? fileM[1] : null,
        mime: ctM ? ctM[1].trim() : 'application/octet-stream',
        data,
      });
    }
    idx = next;
  }
  return parts;
}

/** Returns { fields, files } where files are {field, filename, mime, data}. */
async function parseBody(req) {
  const type = String(req.headers['content-type'] || '');
  if (type.startsWith('application/json')) {
    const raw = await readBody(req, 2 * 1024 * 1024);
    let obj = {};
    try { obj = JSON.parse(raw.toString('utf8') || '{}'); } catch { obj = {}; }
    return { fields: obj, files: [], json: true };
  }
  if (type.startsWith('multipart/form-data')) {
    const m = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(type);
    const boundary = m ? (m[1] || m[2]).trim() : null;
    if (!boundary) return { fields: {}, files: [] };
    const body = await readBody(req);
    const parts = parseMultipart(body, boundary);
    const fields = {};
    const files = [];
    for (const p of parts) {
      if (p.filename) {
        files.push({ field: p.name, filename: p.filename, mime: p.mime, data: p.data });
      } else if (p.name) {
        fields[p.name] = p.data.toString('utf8');
      }
    }
    return { fields, files };
  }
  const body = await readBody(req, 2 * 1024 * 1024);
  const fields = {};
  for (const [k, v] of new URLSearchParams(body.toString('utf8'))) fields[k] = v;
  return { fields, files: [] };
}

function serveStatic(req, res, urlPath) {
  const rel = decodeURIComponent(urlPath.replace(/^\/static\/?/, ''));
  const full = path.join(config.publicDir, rel);
  if (!full.startsWith(config.publicDir)) return send(res, 403, 'forbidden');
  fs.stat(full, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, 'not found');
    const ext = path.extname(full).toLowerCase();
    const etag = `"${st.size}-${Math.round(st.mtimeMs)}"`;
    if (req.headers['if-none-match'] === etag) { res.writeHead(304); return res.end(); }
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': st.size,
      'Cache-Control': ext === '.css' || ext === '.js' ? 'public, max-age=300' : 'public, max-age=86400',
      ETag: etag,
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(full).pipe(res);
  });
}

/** Streams a file with Range support (video seeking) and optional download disposition. */
function serveFile(req, res, filePath, opts = {}) {
  fs.stat(filePath, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, 'not found');
    const mime = opts.mime || MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
    const headers = {
      'Content-Type': mime,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, max-age=60',
      // PDFs are shown with the browser's own viewer inside an iframe; a `default-src 'none'`
      // CSP blocks that viewer, so PDF responses get a CSP that still keeps them same-origin.
      'Content-Security-Policy': /^application\/pdf\b/.test(mime)
        ? "default-src 'self'; frame-ancestors 'self'"
        : "default-src 'none'; frame-ancestors 'self'",
    };
    if (opts.download || opts.inlineName) {
      const safe = String(opts.name || path.basename(filePath)).replace(/["\\\r\n]/g, '_');
      const ascii = safe.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_') || 'file';
      const kind = opts.download ? 'attachment' : 'inline';
      headers['Content-Disposition'] = `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(safe)}`;
    }
    const range = req.headers.range;
    if (range && /^bytes=/.test(range)) {
      const [s, e] = range.replace(/bytes=/, '').split('-');
      const start = Number(s) || 0;
      const end = e ? Math.min(Number(e), st.size - 1) : st.size - 1;
      if (start >= st.size || end < start) {
        res.writeHead(416, { 'Content-Range': `bytes */${st.size}` });
        return res.end();
      }
      res.writeHead(206, {
        ...headers,
        'Content-Range': `bytes ${start}-${end}/${st.size}`,
        'Content-Length': end - start + 1,
      });
      return fs.createReadStream(filePath, { start, end }).pipe(res);
    }
    res.writeHead(200, { ...headers, 'Content-Length': st.size });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(filePath).pipe(res);
  });
}

function safeFileName(name) {
  const base = String(name || 'file').replace(/[\\/:*?"<>|\r\n]/g, '_').trim();
  return base.slice(-120) || 'file';
}

module.exports = { send, html, json, redirect, readBody, parseBody, parseMultipart, serveStatic, serveFile, safeFileName, MIME };
