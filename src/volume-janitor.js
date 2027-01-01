'use strict';
/* عامل النظافة بتاع الفوليوم (٥٠٠ ميجا بس).
   شغال في الخلفية بعد التشغيل وكل ١٠ دقايق، وبيرتّب أولوياته كده:
   ١) يمسح ملفات النسخ الاحتياطي القديمة اللي سابت على الفوليوم (backup-*.db).
   ٢) يضغط ملفات الـPDF الكبيرة اللي على الفوليوم بـghostscript، الأكبر الأول،
      واحدة واحدة عشان السيرفر ما يتقلش.
   كل خطوة idempotent: الملفات اللي اتضغطت بتتسجل في الإعدادات، ولو النشر
   اتقطع بيرجع يكمّل من غير ما يعيد اللي خلص. مفيش حذف لأي ملف محتوى. */
const fs = require('fs');
const path = require('path');
const { config } = require('./config');
const { db, now, getSetting, setSetting } = require('./db');
const { compressInPlace, MIN_BYTES } = require('./pdf-compress');

const BACKUP_MAX_AGE_MS = 10 * 60 * 1000;
const PER_TICK = 4;
const FIRST_TICK = 8;
const TICK_MS = 3 * 60 * 1000;

function removeStaleBackups() {
  let removed = 0;
  let bytes = 0;
  try {
    for (const name of fs.readdirSync(config.dataDir)) {
      if (!/^backup-.*\.db$/.test(name)) continue;
      const full = path.join(config.dataDir, name);
      try {
        const st = fs.statSync(full);
        if (Date.now() - st.mtimeMs < BACKUP_MAX_AGE_MS) continue;
        bytes += st.size;
        fs.unlinkSync(full);
        removed += 1;
      } catch (e) { /* skip */ }
    }
  } catch (e) { /* data dir unreadable */ }
  if (removed) console.log(`[space] removed ${removed} stale backup file(s), ${Math.round(bytes / 1048576)} MB`);
  return { removed, bytes };
}

function compressedIds() {
  const raw = String(getSetting('compressed_pdf_ids') || '');
  return new Set(raw.split(',').map((x) => x.trim()).filter(Boolean));
}
function rememberCompressed(id) {
  const set = compressedIds();
  set.add(String(id));
  setSetting('compressed_pdf_ids', Array.from(set).join(','));
}

/* بيدوّر على ملفات PDF على الفوليوم (مش ملفات الريبو) لسه ما اتضغطتش */
function candidates(limit) {
  const done = compressedIds();
  let rows = [];
  try {
    rows = db.prepare("SELECT id, stored_path, size FROM files WHERE mime LIKE 'application/pdf%' ORDER BY size DESC").all();
  } catch (e) { return []; }
  const out = [];
  for (const row of rows) {
    if (done.has(String(row.id))) continue;
    const rel = String(row.stored_path || '');
    if (!rel) continue;
    const full = path.join(config.dataDir, rel);
    let st = null;
    try { st = fs.statSync(full); } catch (e) { continue; } /* على الريبو مش الفوليوم */
    if (!st.isFile() || st.size < MIN_BYTES) { rememberCompressed(row.id); continue; }
    out.push({ id: row.id, full, size: st.size });
    if (out.length >= limit) break;
  }
  return out;
}

let busy = false;
async function tick(limit) {
  if (busy) return;
  busy = true;
  try {
    removeStaleBackups();
    const list = candidates(limit || PER_TICK);
    let saved = 0;
    for (const item of list) {
      const r = await compressInPlace(item.full);
      if (r.changed) {
        saved += r.before - r.after;
        try { db.prepare('UPDATE files SET size = ? WHERE id = ?').run(r.after, item.id); } catch (e) { /* row gone */ }
        console.log(`[space] compressed file ${item.id}: ${Math.round(r.before / 1048576 * 10) / 10} MB → ${Math.round(r.after / 1048576 * 10) / 10} MB`);
      } else {
        console.log(`[space] file ${item.id} kept as is (${r.reason})`);
      }
      rememberCompressed(item.id);
    }
    if (saved) console.log(`[space] freed ${Math.round(saved / 1048576)} MB this pass`);
  } catch (e) {
    console.error('[space] janitor', e && e.message);
  } finally {
    busy = false;
  }
}

/* لوج بسيط بكل اللي اتضغط لحد دلوقتي (الاسم والحجم) عشان نقدر نتابع من غير
   ما ندخل على الداتابيز. مش بيعمل أي حاجة غير القراءة. */
function logCompressedSummary() {
  try {
    const ids = Array.from(compressedIds());
    if (!ids.length) return;
    const rows = db.prepare(`SELECT id, title_ar, original_name, size FROM files WHERE id IN (${ids.map(() => '?').join(',')}) ORDER BY id`).all(...ids.map(Number));
    const list = rows.map((r) => `${r.id}:${String(r.title_ar || r.original_name || '').slice(0, 40)}(${Math.round(Number(r.size || 0) / 1048576 * 10) / 10}MB)`).join(' | ');
    console.log(`[space] compressed ${rows.length} file(s): ${list}`.slice(0, 1800));
  } catch (e) { /* logging only */ }
}

function start() {
  setTimeout(logCompressedSummary, 12 * 1000);
  setTimeout(() => { tick(FIRST_TICK); }, 20 * 1000);
  const timer = setInterval(tick, TICK_MS);
  if (timer.unref) timer.unref();
}

module.exports = { start, tick, removeStaleBackups, compressedIds };
