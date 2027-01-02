'use strict';
/* ضغط فيديوهات المحاضرات على الفوليوم: H.264 / 720p / crf 24 / الصوت زي ما هو.
   واحد ورا التاني في الخلفية، والتقدّم بيتحفظ في الإعدادات فلو السيرفر قام تاني
   بيكمّل من حيث وقف.

   لكل فيديو: ترميز في /tmp → التأكد إن المدة وعدد الفريمات زي الأصل والملف بيتفك
   بالكامل → الأصل بيتنقل مؤقتًا لـ/tmp والجديد بياخد مكانه → الأصل المؤقت بيتمسح.
   لو أي خطوة فشلت، الأصل بيرجع مكانه زي ما كان والفيديو بيتسجل كفشل. */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');

const CRF = '24';
const SCALE = 'scale=-2:720';
const MIN_BYTES = 2 * 1024 * 1024;

function run(cmd, args, timeoutMs) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: timeoutMs || 1800000, maxBuffer: 8 * 1024 * 1024 }, (err, stdout, stderr) => {
      resolve({ err, out: String(stdout || ''), errText: String(stderr || '') });
    });
  });
}

function probe(text) {
  const dur = /Duration:\s+(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(text || '');
  const seconds = dur ? Number(dur[1]) * 3600 + Number(dur[2]) * 60 + Number(dur[3]) : null;
  const frames = /frame=\s*(\d+)/g;
  let m = null, last = null;
  while ((m = frames.exec(text || ''))) last = Number(m[1]);
  return { seconds, frames: last };
}

async function frameCount(file) {
  /* ffprobe لو موجود، وإلا ffmpeg -i مع فك كامل */
  const p = await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-count_frames',
    '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', file], 600000);
  if (!p.err) {
    const n = Number(String(p.out).trim().split('\n')[0]);
    if (Number.isFinite(n) && n > 0) return n;
  }
  const d = await run('ffmpeg', ['-v', 'error', '-i', file, '-f', 'null', '-'], 1800000);
  const q = probe(d.errText + d.out);
  return q.frames;
}

async function durationOf(file) {
  const r = await run('ffmpeg', ['-i', file], 60000);
  return probe(r.errText).seconds;
}

async function processOne(file, dir, say) {
  const name = path.basename(file);
  const tmpOut = path.join(os.tmpdir(), 'h264-' + Date.now().toString(36) + '-' + name);
  const beforeBytes = fs.statSync(file).size;
  const beforeDur = await durationOf(file);
  const beforeFrames = await frameCount(file);

  const enc = await run('ffmpeg', ['-y', '-i', file, '-vf', SCALE, '-c:v', 'libx264', '-crf', CRF,
    '-preset', 'medium', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-c:a', 'copy', tmpOut], 3600000);
  if (enc.err) {
    try { fs.unlinkSync(tmpOut); } catch (e) {}
    return { ok: false, reason: 'encode-failed' };
  }

  let afterBytes = 0;
  try { afterBytes = fs.statSync(tmpOut).size; } catch (e) { afterBytes = 0; }
  if (!afterBytes) { try { fs.unlinkSync(tmpOut); } catch (e) {} return { ok: false, reason: 'empty-output' }; }

  const afterDur = await durationOf(tmpOut);
  const afterFrames = await frameCount(tmpOut);
  if (beforeDur !== null && afterDur !== null && Math.abs(beforeDur - afterDur) > 1) {
    try { fs.unlinkSync(tmpOut); } catch (e) {}
    return { ok: false, reason: 'duration-changed ' + beforeDur + '->' + afterDur };
  }
  if (beforeFrames && afterFrames && beforeFrames !== afterFrames) {
    try { fs.unlinkSync(tmpOut); } catch (e) {}
    return { ok: false, reason: 'frames-changed ' + beforeFrames + '->' + afterFrames };
  }
  /* فك كامل للملف الجديد: لو فيه أي خطأ في الترميز بيرجع فشل */
  const dec = await run('ffmpeg', ['-v', 'error', '-i', tmpOut, '-f', 'null', '-'], 3600000);
  if (dec.err || String(dec.errText || '').trim()) {
    try { fs.unlinkSync(tmpOut); } catch (e) {}
    return { ok: false, reason: 'decode-errors' };
  }
  if (afterBytes >= beforeBytes * 0.95) {
    try { fs.unlinkSync(tmpOut); } catch (e) {}
    return { ok: false, reason: 'no-gain' };
  }

  /* الاستبدال: الأصل بيتنقل لـ/tmp (برّه الفوليوم) والجديد بياخد مكانه */
  const backup = path.join(os.tmpdir(), 'orig-' + Date.now().toString(36) + '-' + name);
  try {
    fs.renameSync(file, backup);
  } catch (e) {
    try { fs.unlinkSync(tmpOut); } catch (e2) {}
    return { ok: false, reason: 'move-original-failed' };
  }
  try {
    fs.copyFileSync(tmpOut, file);
  } catch (e) {
    try { fs.renameSync(backup, file); } catch (e2) {}
    try { fs.unlinkSync(tmpOut); } catch (e2) {}
    return { ok: false, reason: 'write-new-failed' };
  }
  try { fs.unlinkSync(tmpOut); } catch (e) {}
  try { fs.unlinkSync(backup); } catch (e) {}
  say('[vslim] ' + name + ' ' + (beforeBytes / 1048576).toFixed(1) + 'MB -> ' + (afterBytes / 1048576).toFixed(1)
    + 'MB (' + Math.round((1 - afterBytes / beforeBytes) * 1000) / 10 + '%)');
  return { ok: true, before: beforeBytes, after: afterBytes };
}

async function runQueue({ dataDir, getSetting, setSetting, log }) {
  const say = log || ((m) => console.log(m));
  const state = (() => {
    try { return JSON.parse(getSetting('video_h264_state') || '{}'); } catch (e) { return {}; }
  })();
  state.done = Array.isArray(state.done) ? state.done : [];
  state.failed = Array.isArray(state.failed) ? state.failed : [];
  state.saved = Number(state.saved) || 0;
  /* الفلاج ده بيقفل الطابور لحد ما نحدد الإعدادات النهائية (crf/الدقة).
     video_h264_v1 = خلص كله، وvideo_h264_run = إذن التشغيل. */
  if (getSetting('video_h264_v1') === '1') return { skipped: true };
  if (getSetting('video_h264_run') !== '1') { say('[vslim] queue is gated off (waiting for crf decision)'); return { skipped: 'gated' }; }

  const dir = path.join(dataDir, 'videos');
  let names = [];
  try {
    names = fs.readdirSync(dir).filter((n) => /\.(mp4|webm|mov)$/i.test(n) && !/\.bak$/i.test(n)).sort();
  } catch (e) {
    say('[vslim] read videos: ' + String((e && e.message) || e).slice(0, 80));
    return { error: 'read' };
  }
  const todo = names.filter((n) => state.done.indexOf(n) === -1 && !state.failed.some((f) => f.name === n));
  say('[vslim] queue: ' + todo.length + ' of ' + names.length + ' file(s)');
  for (const n of todo) {
    const full = path.join(dir, n);
    let size = 0;
    try { size = fs.statSync(full).size; } catch (e) { continue; }
    if (size < MIN_BYTES) { state.done.push(n); continue; }
    let res;
    try {
      res = await processOne(full, dir, say);
    } catch (e) {
      res = { ok: false, reason: String((e && e.message) || e).slice(0, 60) };
    }
    if (res.ok) {
      state.done.push(n);
      state.saved += Math.max(0, res.before - res.after);
    } else {
      state.failed.push({ name: n, reason: res.reason });
      say('[vslim] failed ' + n + ': ' + res.reason + ' (kept original)');
    }
    setSetting('video_h264_state', JSON.stringify(state));
  }
  if (state.done.length + state.failed.length >= names.length) setSetting('video_h264_v1', '1');
  say('[vslim] summary: done=' + state.done.length + ' failed=' + state.failed.length
    + ' saved=' + (state.saved / 1048576).toFixed(1) + 'MB');
  return state;
}

module.exports = { runQueue, processOne, MIN_BYTES, CRF, SCALE };
