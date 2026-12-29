'use strict';
/* Image generation that costs nothing: Pollinations by default, Cloudflare Workers AI when configured. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { config } = require('./config');

const PROVIDER = (process.env.IMAGE_PROVIDER || 'pollinations').trim().toLowerCase();

function dir() {
  const d = path.join(config.uploadsDir, 'images');
  fs.mkdirSync(d, { recursive: true });
  return d;
}

function relFor(prompt) {
  const hash = crypto.createHash('sha1').update(PROVIDER + '|' + prompt.trim().toLowerCase()).digest('hex').slice(0, 20);
  return { rel: path.join('uploads', 'images', `ai-${hash}.jpg`), abs: path.join(dir(), `ai-${hash}.jpg`) };
}

function fail(message, status) {
  return Object.assign(new Error(message), { status: status || 502, userMessage: message });
}

async function pollinations(prompt) {
  const seed = Math.floor(Math.random() * 1e6);
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=768&height=768&seed=${seed}&nologo=false&model=flux&safe=true`;
  const res = await fetch(url, { signal: AbortSignal.timeout(60000) });
  if (res.status === 402 || res.status === 429) throw fail('busy', 429);
  if (res.status === 503) throw fail('busy', 503);
  if (!res.ok) throw fail(`HTTP ${res.status}`, res.status);
  const type = res.headers.get('content-type') || '';
  if (!/image\//.test(type)) throw fail('not an image', 502);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 1024) throw fail('empty image', 502);
  return buf;
}

async function cloudflare(prompt) {
  const account = (process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
  const token = (process.env.CLOUDFLARE_API_TOKEN || '').trim();
  if (!account || !token) throw fail('cloudflare not configured', 501);
  const model = (process.env.CLOUDFLARE_IMAGE_MODEL || '@cf/black-forest-labs/flux-1-schnell').trim();
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${model}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ prompt, steps: 4 }),
    signal: AbortSignal.timeout(60000),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || data.success === false) {
    const msg = (data && data.errors && data.errors[0] && data.errors[0].message) || `HTTP ${res.status}`;
    throw fail(msg, res.status === 429 ? 429 : 502);
  }
  const b64 = data.result && (data.result.image || data.result);
  if (typeof b64 !== 'string') throw fail('no image returned', 502);
  return Buffer.from(b64, 'base64');
}

/** Returns { url, rel, cached } for a prompt. Same prompt → the same stored file, no second request. */
async function generate(prompt) {
  const text = String(prompt || '').trim().slice(0, 600);
  if (!text) throw fail('empty prompt', 400);
  const { rel, abs } = relFor(text);
  if (fs.existsSync(abs)) {
    const st = fs.statSync(abs);
    if (st.size > 1024) return { url: '/' + rel.split(path.sep).join('/'), rel, cached: true };
  }
  const buf = PROVIDER === 'cloudflare' ? await cloudflare(text) : await pollinations(text);
  fs.writeFileSync(abs, buf);
  return { url: '/' + rel.split(path.sep).join('/'), rel, cached: false, bytes: buf.length };
}

module.exports = { generate, provider: PROVIDER };
