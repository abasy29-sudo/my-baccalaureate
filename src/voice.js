'use strict';
/* Voice relay: the browser never sees the key. Audio goes up to this server, which holds the
   Gemini Live socket with the real key and streams the spoken answer back down. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { config } = require('./config');

const MODEL = (process.env.LIVE_MODEL || 'gemini-live-1').trim();
const sessions = new Map();
const MAX_MS = 5 * 60 * 1000;

function wsUrl() {
  const base = String(config.aiBaseUrl || 'https://generativelanguage.googleapis.com/v1beta')
    .replace(/\/v1(beta|alpha)$/, '')
    .replace(/^https:/, 'wss:')
    .replace(/\/+$/, '');
  return `${base}/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(config.aiApiKey)}`;
}

function emit(session, payload) {
  const line = `data: ${JSON.stringify(payload)}\n\n`;
  for (const res of session.listeners) {
    try { res.write(line); if (res.flush) res.flush(); } catch (e) { session.listeners.delete(res); }
  }
}

function wavFromPcm(parts, rate = 24000) {
  const data = Buffer.concat(parts);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

async function start(userId, systemText) {
  if (!config.aiApiKey) throw Object.assign(new Error('no key'), { status: 501 });
  const id = crypto.randomBytes(9).toString('hex');
  const session = { id, userId, ready: false, closed: false, error: '', audio: [], listeners: new Set(), ws: null, startedAt: Date.now() };
  sessions.set(id, session);

  const ws = new WebSocket(wsUrl());
  session.ws = ws;

  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Object.assign(new Error('setup timeout'), { status: 504 })), 20000);
    session.resolveReady = () => { clearTimeout(timer); resolve(); };
    session.rejectReady = (err) => { clearTimeout(timer); reject(err); };
  });

  ws.onopen = () => {
    ws.send(JSON.stringify({
      setup: {
        model: `models/${MODEL}`,
        generationConfig: { responseModalities: ['AUDIO'] },
        systemInstruction: { parts: [{ text: systemText }] },
      },
    }));
  };
  ws.onmessage = async (ev) => {
    let txt = '';
    try {
      txt = typeof ev.data === 'string' ? ev.data : (ev.data && ev.data.text ? await ev.data.text() : '');
    } catch (e) { return; }
    let msg = null;
    try { msg = JSON.parse(txt); } catch (e) { return; }
    if (msg.setupComplete) { session.ready = true; if (session.resolveReady) session.resolveReady(); return; }
    if (msg.serverContent) {
      const sc = msg.serverContent;
      if (sc.interrupted) { session.audio.length = 0; emit(session, { type: 'interrupted' }); }
      const parts = (sc.modelTurn && sc.modelTurn.parts) || [];
      for (const p of parts) {
        const inline = p.inlineData || p.inline_data;
        if (inline && inline.data) {
          session.audio.push(Buffer.from(inline.data, 'base64'));
          emit(session, { type: 'audio', data: inline.data });
        }
        if (p.text) emit(session, { type: 'text', text: p.text });
      }
      if (sc.turnComplete) emit(session, { type: 'turnComplete' });
    }
    if (msg.error) {
      session.error = (msg.error && msg.error.message) || 'error';
      emit(session, { type: 'error', message: session.error });
    }
  };
  ws.onclose = (e) => {
    session.closed = true;
    if (session.rejectReady && !session.ready) session.rejectReady(Object.assign(new Error(`closed ${e.code} ${e.reason || ''}`.trim()), { status: 502 }));
    emit(session, { type: 'closed', code: e.code, reason: e.reason || '' });
  };
  ws.onerror = () => {
    session.error = 'socket error';
    if (session.rejectReady && !session.ready) session.rejectReady(Object.assign(new Error('socket error'), { status: 502 }));
  };

  await ready;
  const guard = setTimeout(() => stop(id).catch(() => {}), MAX_MS);
  guard.unref();
  return session;
}

function get(id, userId) {
  const s = sessions.get(String(id || ''));
  if (!s) return null;
  if (userId && s.userId !== userId) return null;
  return s;
}

function sendAudio(session, base64) {
  if (!session || !session.ws || session.ws.readyState !== 1) return false;
  session.ws.send(JSON.stringify({ realtimeInput: { mediaChunks: [{ mimeType: 'audio/pcm;rate=16000', data: base64 }] } }));
  return true;
}

function sendText(session, text) {
  if (!session || !session.ws || session.ws.readyState !== 1) return false;
  session.ws.send(JSON.stringify({ clientContent: { turns: [{ role: 'user', parts: [{ text: String(text) }] }], turnComplete: true } }));
  return true;
}

async function stop(id) {
  const session = sessions.get(String(id || ''));
  if (!session) return null;
  sessions.delete(session.id);
  try { if (session.ws && session.ws.readyState <= 1) session.ws.close(); } catch (e) {}
  for (const res of session.listeners) { try { res.end(); } catch (e) {} }
  session.listeners.clear();
  if (!session.audio.length) return { id: session.id, url: '', bytes: 0, seconds: 0 };
  const dir = path.join(config.uploadsDir, 'voice');
  fs.mkdirSync(dir, { recursive: true });
  const name = `live-${session.id}.wav`;
  const buf = wavFromPcm(session.audio);
  fs.writeFileSync(path.join(dir, name), buf);
  pruneVoice(dir);
  return { id: session.id, url: `/uploads/voice/${name}`, bytes: buf.length, seconds: Math.round((buf.length - 44) / 2 / 24000) };
}

/* The Railway volume is small, so keep only the newest voice recordings. */
const KEEP_VOICE_FILES = 20;
function pruneVoice(dir) {
  try {
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.wav'));
    if (files.length <= KEEP_VOICE_FILES) return 0;
    const ordered = files.map((f) => {
      let t = 0;
      try { t = fs.statSync(path.join(dir, f)).mtimeMs; } catch (e) {}
      return { f, t };
    }).sort((a, b) => b.t - a.t);
    let removed = 0;
    ordered.slice(KEEP_VOICE_FILES).forEach(({ f }) => {
      try { fs.unlinkSync(path.join(dir, f)); removed += 1; } catch (e) {}
    });
    return removed;
  } catch (e) { return 0; }
}

module.exports = { start, get, sendAudio, sendText, stop, emit, MODEL, wsUrl };
