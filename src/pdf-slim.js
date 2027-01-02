'use strict';
/* مهمة صيانة مرة واحدة: تضغط أكبر ملفات الـPDF اللي على الفوليوم في مكانها
   بجودة q75 و١٥٠ dpi (الصور تفضل مقروءة)، وتطبع التوفير في اللوج.
   مفيش أي حذف: الضغط بيتعمل على نسخة مؤقتة، ولو الناتج مش أصغر أو عدد
   الصفحات اتغير، الأصل بيفضل زي ما هو. بتشتغل مرة واحدة بفلاج في الإعدادات. */
const fs = require('fs');
const path = require('path');
const { compressInPlace } = require('./pdf-compress');

const MIN_BYTES = 2 * 1024 * 1024;
const MAX_FILES = 40;
const JPEG_Q = 75;
const DPI = 150;

function walkPdfs(dir, out, depth) {
  if ((depth || 0) > 6) return out;
  let ents = [];
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return out; }
  ents.forEach((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) { walkPdfs(full, out, (depth || 0) + 1); return; }
    if (!/\.pdf$/i.test(e.name)) return;
    try {
      const st = fs.statSync(full);
      if (st.isFile() && st.size >= MIN_BYTES) out.push({ full, size: st.size });
    } catch (err) { /* skip */ }
  });
  return out;
}

async function slimPdfs({ dataDir, getSetting, setSetting, log }) {
  if (getSetting('pdf_slim_v1') === '1') return { skipped: true };
  const say = log || ((m) => console.log(m));
  const files = walkPdfs(dataDir, []).sort((a, b) => b.size - a.size).slice(0, MAX_FILES);
  if (!files.length) {
    setSetting('pdf_slim_v1', '1');
    say('[pdf-slim] no PDF >= 2MB on the volume');
    return { files: 0, saved: 0 };
  }
  let saved = 0, changed = 0, skipped = 0, failed = 0;
  const beforeAll = files.reduce((a, f) => a + f.size, 0);
  for (const f of files) {
    let r;
    try {
      r = await compressInPlace(f.full, { minBytes: MIN_BYTES, jpegQuality: JPEG_Q, resolution: DPI, keepRatio: 0.98, timeoutMs: 240000 });
    } catch (e) {
      failed += 1;
      say('[pdf-slim] fail ' + path.basename(f.full) + ' ' + String((e && e.message) || e).slice(0, 80));
      continue;
    }
    if (r && r.changed) {
      changed += 1;
      saved += Math.max(0, r.before - r.after);
      say('[pdf-slim] ' + path.basename(f.full) + ' ' + (r.before / 1048576).toFixed(1) + 'MB -> ' + (r.after / 1048576).toFixed(1) + 'MB');
    } else {
      skipped += 1;
    }
  }
  setSetting('pdf_slim_v1', '1');
  say('[pdf-slim] done: ' + changed + ' compressed, ' + skipped + ' kept as-is, ' + failed + ' failed, saved '
    + (saved / 1048576).toFixed(1) + ' MB (before ' + (beforeAll / 1048576).toFixed(1) + ' MB)');
  return { files: files.length, changed, skipped, failed, saved, beforeAll };
}

module.exports = { slimPdfs, walkPdfs, MIN_BYTES, MAX_FILES, JPEG_Q, DPI };
