'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const { config } = require('../config');
const { gsCompress, pdfPages, MIN_BYTES: PDF_MIN_BYTES, KEEP_RATIO: PDF_KEEP_RATIO } = require('../pdf-compress');
const { db, now, getSetting, setSetting } = require('../db');
const A = require('../auth');
const { safeFileName } = require('../http');

const FILE_MIME_OK = [
  'application/pdf',
  'image/png', 'image/jpeg', 'image/webp', 'image/gif',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/zip', 'text/plain',
];
const VIDEO_MIME_OK = ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-matroska'];

/* جدولة النشر: الفورم بيبعت وقت القاهرة (UTC+2)، والتخزين UTC ISO. */
function scheduleIso(value) {
  const raw = String(value || '').trim();
  if (!raw) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw)) return null;
  const d = new Date(raw + ':00+02:00');
  return isFinite(d.getTime()) ? d.toISOString() : null;
}
function publishedFlag(body, at) {
  if (at && Date.parse(at) > Date.now()) return 0; // لسه مجدول — هينشر لوحده
  return body && body.published ? 1 : 0;
}

function fail(ctx, ar, en) {
  const err = new Error(ar);
  err.userMessage = ctx.lang === 'en' ? en : ar;
  throw err;
}

/* المساحة الفاضية على الفوليوم. الفوليوم ٥٠٠ ميجا بس، فبنرفض الرفع قبل ما
   نكتب بدل ما الفورم يرجع فاضي من غير أي رسالة. */
/* احتياطي أمان صغير: ١.٥ ميجا كفاية لملفات النظام المؤقتة ومش بيمنع رفع عادي. */
const SPACE_RESERVE = Math.max(0, Number(process.env.SPACE_RESERVE_MB || 1.5)) * 1024 * 1024;
/* سعة الفوليوم الحقيقية. الفوليوم ٥٠٠ ميجا، وstatfs جوه الحاوية بيقيس ديسك
   الحاوية مش الفوليوم، فبنحسب المتاح من سعة الفوليوم ناقص اللي محجوز فعلاً. */
const VOLUME_CAPACITY = Math.max(1, Number(process.env.VOLUME_CAPACITY_MB || 500)) * 1024 * 1024;

function dirBytes(dir) {
  let total = 0;
  const walk = (d) => {
    let ents = [];
    try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return; }
    ents.forEach((e) => {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else { try { total += fs.statSync(full).size; } catch (err) {} }
    });
  };
  walk(dir);
  return total;
}

/* المتاح = الأصغر بين (سعة الفوليوم − المستخدم) و(اللي statfs شايفه لو كان
   على نفس السعة). كده مبنرفضش رفع لملف بيدخل فعلاً، وبنحسب الاحتياطي في الرسالة. */
/* سعة الفوليوم الحقيقية: statfs على مجلد البيانات هو اللي بيقول السعة الفعلية
   (الفوليوم بيطلع ٤٣٣ ميجا مش ٥٠٠). لو فشل، بنرجع للسعة المعروفة. */
function volumeCapacity(dir) {
  try {
    const st = fs.statfsSync(dir || config.dataDir);
    const total = Number(st.blocks) * Number(st.bsize);
    if (total > 0) return total;
  } catch (e) { /* fall through */ }
  return VOLUME_CAPACITY;
}

function freeBytes(dir) {
  let stFree = null;
  try {
    const st = fs.statfsSync(dir);
    stFree = Number(st.bavail) * Number(st.bsize);
  } catch (e) { stFree = null; }
  let capFree = null;
  try { capFree = volumeCapacity(dir) - dirBytes(config.dataDir); } catch (e) { capFree = null; }
  if (capFree === null) return stFree;
  if (stFree === null) return capFree;
  return Math.min(capFree, stFree);
}

function spaceMessage(ctx, needBytes, free) {
  const mb = (b) => Math.round(Number(b) / 1048576 * 10) / 10;
  const need = mb(needBytes);
  const left = Math.max(0, mb(free));
  const reserve = mb(SPACE_RESERVE);
  const cap = mb(volumeCapacity());
  return {
    ar: `المساحة على السيرفر مش كفاية: الملف محتاج ${need} ميجا + ${reserve} ميجا احتياطي أمان، والفاضي ${left} ميجا من ${cap} ميجا. امسح كام ملف قديم من صفحة الملفات وحاول تاني.`,
    en: `Not enough server space: this file needs ${need} MB plus ${reserve} MB safety reserve, and ${left} MB of ${cap} MB is free. Delete some old files from the files page and try again.`,
  };
}

/* ضغط الـPDF قبل ما يتكتب على الفوليوم: الملف بيتكتب مؤقتًا على ديسك
   الحاوية (مش الفوليوم)، ghostscript بيضغطه، وبعدين بس بنكتب الناتج على
   الفوليوم. ولو الضغط فشل أو مش بيوفّر، بنكتب الأصل زي ما هو. */
async function shrinkPdf(data, ext) {
  if (ext !== '.pdf' || data.length < PDF_MIN_BYTES) return data;
  const base = path.join(os.tmpdir(), 'up-' + Date.now().toString(36) + '-' + crypto.randomBytes(4).toString('hex'));
  const src = base + '.pdf';
  const out = base + '-out.pdf';
  try {
    fs.writeFileSync(src, data);
    const pagesBefore = await pdfPages(src);
    const r = await gsCompress(src, out);
    if (r.err) return data;
    let size = 0;
    try { size = fs.statSync(out).size; } catch (e) { return data; }
    if (!size || size > data.length * PDF_KEEP_RATIO) return data;
    const pagesAfter = await pdfPages(out);
    if (pagesBefore !== null && pagesAfter !== null && pagesBefore !== pagesAfter) return data;
    return fs.readFileSync(out);
  } catch (e) {
    return data;
  } finally {
    try { fs.unlinkSync(src); } catch (e) { /* already gone */ }
    try { fs.unlinkSync(out); } catch (e) { /* already gone */ }
  }
}

async function storeUpload(file, subdir, ext, ctx) {
  const dir = path.join(config.uploadsDir, subdir);
  fs.mkdirSync(dir, { recursive: true });
  const payload = await shrinkPdf(file.data, ext);
  const free = freeBytes(dir);
  if (free !== null && free - payload.length < SPACE_RESERVE) {
    const msg = spaceMessage(ctx, payload.length, free);
    if (ctx) fail(ctx, msg.ar, msg.en);
    const err = new Error(msg.ar);
    err.userMessage = msg.ar;
    throw err;
  }
  const name = `${Date.now().toString(36)}-${crypto.randomBytes(6).toString('hex')}${ext}`;
  try {
    fs.writeFileSync(path.join(dir, name), payload);
  } catch (e) {
    if (e && e.code === 'ENOSPC') {
      const msg = spaceMessage(ctx, payload.length, free === null ? 0 : free);
      if (ctx) fail(ctx, msg.ar, msg.en);
      const err = new Error(msg.ar);
      err.userMessage = msg.ar;
      throw err;
    }
    throw e;
  }
  return { rel: path.join('uploads', subdir, name), size: payload.length };
}

function extFor(file) {
  const fromName = path.extname(file.filename || '').toLowerCase();
  if (fromName && fromName.length <= 6) return fromName;
  const map = { 'application/pdf': '.pdf', 'image/png': '.png', 'image/jpeg': '.jpg', 'video/mp4': '.mp4', 'video/webm': '.webm' };
  return map[file.mime] || '.bin';
}

function parseYouTubeId(input) {
  const s = String(input || '').trim();
  if (!s) return null;
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  const patterns = [
    /(?:youtube\.com\/watch\?(?:.*&)?v=)([A-Za-z0-9_-]{11})/,
    /(?:youtu\.be\/)([A-Za-z0-9_-]{11})/,
    /(?:youtube\.com\/embed\/)([A-Za-z0-9_-]{11})/,
    /(?:youtube\.com\/shorts\/)([A-Za-z0-9_-]{11})/,
    /(?:youtube\.com\/live\/)([A-Za-z0-9_-]{11})/,
  ];
  for (const re of patterns) {
    const m = s.match(re);
    if (m) return m[1];
  }
  return null;
}

/* ── reads for the admin pages ────────────────────────────────────── */
function libraryTree() {
  const subjects = db.prepare('SELECT * FROM subjects ORDER BY sort, id').all();
  const terms = db.prepare('SELECT * FROM terms ORDER BY sort, id').all();
  const units = db.prepare('SELECT * FROM units ORDER BY sort, id').all();
  const lessons = db.prepare(`
    SELECT l.*,
      (SELECT COUNT(*) FROM files f WHERE f.lesson_id = l.id) AS files,
      (SELECT COUNT(*) FROM lectures le WHERE le.lesson_id = l.id) AS lectures
    FROM lessons l ORDER BY l.sort, l.id`).all();
  return subjects.map((s) => ({
    ...s,
    terms: terms.filter((t) => t.subject_id === s.id).map((t) => ({
      ...t,
      units: units.filter((u) => u.term_id === t.id).map((u) => ({
        ...u,
        lessons: lessons.filter((l) => l.unit_id === u.id),
      })),
    })),
  }));
}

function lessonOptions() {
  return db.prepare(`
    SELECT l.id, l.name_ar, u.name_ar AS unit_ar, t.name_ar AS term_ar, s.name_ar AS subject_ar
    FROM lessons l
    JOIN units u ON l.unit_id = u.id
    JOIN terms t ON u.term_id = t.id
    JOIN subjects s ON s.id = t.subject_id
    ORDER BY s.sort, t.sort, u.sort, l.sort`).all();
}

function chapterOptions() {
  return db.prepare(`
    SELECT u.id, u.name_ar, u.name_en, u.sort, u.term_id, tm.name_ar AS term_ar, tm.sort AS term_sort,
           s.id AS subject_id, s.name_ar AS subject_ar, s.sort AS subject_sort,
           (SELECT COUNT(*) FROM lectures le WHERE le.chapter_id = u.id) AS lecture_count
    FROM units u
    JOIN terms tm ON tm.id = u.term_id
    JOIN subjects s ON s.id = tm.subject_id
    ORDER BY s.sort, tm.sort, u.sort, u.id`).all();
}

function filesList() {
  return db.prepare(`
    SELECT f.*, l.name_ar AS lesson_ar, s.name_ar AS subject_ar
    FROM files f
    LEFT JOIN lessons l ON l.id = f.lesson_id
    LEFT JOIN subjects s ON s.id = f.subject_id
    ORDER BY f.created_at DESC`).all();
}

function lecturesList() {
  return db.prepare(`
    SELECT le.*, s.name_ar AS subject_ar, t.name AS teacher_name, u.name_ar AS chapter_ar
    FROM lectures le
    LEFT JOIN subjects s ON s.id = le.subject_id
    LEFT JOIN teachers t ON t.id = le.teacher_id
    LEFT JOIN units u ON u.id = le.chapter_id
    ORDER BY s.sort, u.sort, le.sort, le.created_at DESC`).all();
}

/* ── actions ──────────────────────────────────────────────────────── */
async function handle(ctx, area, body, files) {
  const action = String(body.action || '');
  const actor = ctx.user;

  if (area === 'library') {
    const sid = Number(body.id);
    switch (action) {
      case 'subject.create': {
        const nameAr = String(body.name_ar || '').trim();
        if (!nameAr) fail(ctx, 'اسم المادة مطلوب', 'Subject name is required');
        let slug = String(body.slug || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-');
        if (!slug) slug = `subject-${Date.now().toString(36)}`;
        if (db.prepare('SELECT 1 FROM subjects WHERE slug = ?').get(slug)) slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
        const color = /^#[0-9a-fA-F]{6}$/.test(body.color || '') ? body.color : '#2f6bff';
        const icon = String(body.icon || 'book').replace(/[^a-z]/g, '');
        const res = db.prepare('INSERT INTO subjects(slug, name_ar, name_en, color, icon, sort) VALUES(?,?,?,?,?,?)')
          .run(slug, nameAr, String(body.name_en || '').trim() || nameAr, color, icon, db.prepare('SELECT COUNT(*) AS c FROM subjects').get().c);
        const subjectId = Number(res.lastInsertRowid);
        db.prepare('INSERT INTO terms(subject_id, name_ar, name_en, sort) VALUES(?,?,?,0)').run(subjectId, 'الترم الأول', 'Term 1');
        db.prepare('INSERT INTO terms(subject_id, name_ar, name_en, sort) VALUES(?,?,?,1)').run(subjectId, 'الترم الثاني', 'Term 2');
        A.audit(actor, 'subject.create', nameAr);
        return { redirect: '/admin/library' };
      }
      case 'subject.rename': {
        const color = /^#[0-9a-fA-F]{6}$/.test(body.color || '') ? body.color : null;
        if (color) {
          db.prepare('UPDATE subjects SET name_ar = ?, name_en = ?, color = ? WHERE id = ?')
            .run(String(body.name_ar || '').trim(), String(body.name_en || '').trim(), color, sid);
        } else {
          db.prepare('UPDATE subjects SET name_ar = ?, name_en = ? WHERE id = ?')
            .run(String(body.name_ar || '').trim(), String(body.name_en || '').trim(), sid);
        }
        A.audit(actor, 'subject.rename', `#${sid}`);
        return { redirect: '/admin/library' };
      }
      case 'subject.delete': {
        db.prepare('DELETE FROM subjects WHERE id = ?').run(sid);
        A.audit(actor, 'subject.delete', `#${sid}`);
        return { redirect: '/admin/library' };
      }
      case 'term.create': {
        db.prepare('INSERT INTO terms(subject_id, name_ar, name_en, sort) VALUES(?,?,?,?)')
          .run(Number(body.subject_id), String(body.name_ar || '').trim(), String(body.name_en || '').trim(), 99);
        A.audit(actor, 'term.create', body.name_ar || '');
        return { redirect: '/admin/library' };
      }
      case 'term.delete': {
        db.prepare('DELETE FROM terms WHERE id = ?').run(sid);
        A.audit(actor, 'term.delete', `#${sid}`);
        return { redirect: '/admin/library' };
      }
      case 'unit.create': {
        const nameAr = String(body.name_ar || '').trim();
        if (!nameAr) fail(ctx, 'اسم الوحدة مطلوب', 'Unit name is required');
        db.prepare('INSERT INTO units(term_id, name_ar, name_en, sort) VALUES(?,?,?,?)')
          .run(Number(body.term_id), nameAr, String(body.name_en || '').trim() || nameAr, db.prepare('SELECT COUNT(*) AS c FROM units WHERE term_id = ?').get(Number(body.term_id)).c);
        A.audit(actor, 'unit.create', nameAr);
        return { redirect: '/admin/library' };
      }
      case 'unit.delete': {
        db.prepare('DELETE FROM units WHERE id = ?').run(sid);
        A.audit(actor, 'unit.delete', `#${sid}`);
        return { redirect: '/admin/library' };
      }
      case 'lesson.create': {
        const nameAr = String(body.name_ar || '').trim();
        if (!nameAr) fail(ctx, 'اسم الدرس مطلوب', 'Lesson name is required');
        const unitId = Number(body.unit_id);
        db.prepare('INSERT INTO lessons(unit_id, name_ar, name_en, sort) VALUES(?,?,?,?)')
          .run(unitId, nameAr, String(body.name_en || '').trim() || nameAr, db.prepare('SELECT COUNT(*) AS c FROM lessons WHERE unit_id = ?').get(unitId).c);
        A.audit(actor, 'lesson.create', nameAr);
        return { redirect: '/admin/library' };
      }
      case 'lesson.rename': {
        db.prepare('UPDATE lessons SET name_ar = ?, name_en = ? WHERE id = ?')
          .run(String(body.name_ar || '').trim(), String(body.name_en || '').trim(), sid);
        A.audit(actor, 'lesson.rename', `#${sid}`);
        return { redirect: '/admin/library' };
      }
      case 'lesson.delete': {
        db.prepare('DELETE FROM lessons WHERE id = ?').run(sid);
        A.audit(actor, 'lesson.delete', `#${sid}`);
        return { redirect: '/admin/library' };
      }
      default:
        fail(ctx, 'عملية غير معروفة', 'Unknown action');
    }
  }

  if (area === 'files') {
    const id = Number(body.id);
    switch (action) {
      case 'file.upload': {
        const uploads = (files || []).filter((f) => (f.field === 'file' || f.field === 'files') && f.data && f.data.length);
        if (!uploads.length) fail(ctx, 'اختار ملف', 'Choose a file');
        const lessonId = Number(body.lesson_id);
        const lesson = db.prepare('SELECT l.*, u.term_id FROM lessons l JOIN units u ON l.unit_id = u.id WHERE l.id = ?').get(lessonId);
        if (!lesson) fail(ctx, 'اختار درس صحيح', 'Choose a valid lesson');
        const term = db.prepare('SELECT * FROM terms WHERE id = ?').get(lesson.term_id);
        const fileTerm = (term && Number(term.sort) === 1) ? 'term2' : 'term1';
        const pubAt = scheduleIso(body.publish_at);
        const insert = db.prepare(`INSERT INTO files(lesson_id, subject_id, title_ar, title_en, kind, stored_path, original_name, mime, size, published, allow_download, term, uploaded_by, created_at, publish_at)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
        const inserted = [];
        const skipped = [];
        for (const upload of uploads) {
          if (!FILE_MIME_OK.includes(upload.mime) && !upload.mime.startsWith('image/')) { skipped.push(upload.filename); continue; }
          const stored = await storeUpload(upload, 'files', extFor(upload), ctx);
          const baseName = String(upload.filename || '').replace(/\.[^.]+$/, '').trim();
          const title = (inserted.length === 0 && String(body.title_ar || '').trim()) || baseName || upload.filename;
          const res = insert.run(
            lessonId, term.subject_id,
            title,
            String(body.title_en || '').trim(),
            String(body.kind || 'explanation'),
            stored.rel, safeFileName(upload.filename), upload.mime, stored.size,
            publishedFlag(body, pubAt), body.allow_download ? 1 : 0, fileTerm, actor.id, now(), pubAt);
          inserted.push(Number(res.lastInsertRowid));
          A.audit(actor, 'file.upload', `${title} (${(stored.size / 1048576).toFixed(1)} MB)`);
        }
        if (!inserted.length) fail(ctx, 'نوع الملف مش مسموح. ارفع PDF أو صورة أو مستند.', 'That file type is not allowed. Upload a PDF, image or document.');
        const q = `uploaded=${inserted[0]}&count=${inserted.length}` + (skipped.length ? `&skipped=${skipped.length}` : '');
        return { redirect: `/admin/files?${q}` };
      }
      case 'file.update': {
        const row = db.prepare('SELECT * FROM files WHERE id = ?').get(id);
        if (!row) fail(ctx, 'الملف مش موجود', 'File not found');
        const hasSchedule = Object.prototype.hasOwnProperty.call(body, 'publish_at');
        const pubAt = hasSchedule ? scheduleIso(body.publish_at) : null;
        const nextPublished = hasSchedule ? publishedFlag(body, pubAt) : (body.published ? 1 : 0);
        const nextDownload = Object.prototype.hasOwnProperty.call(body, 'allow_download')
          ? (body.allow_download ? 1 : 0)
          : (row.allow_download ? 1 : 0);
        if (hasSchedule) {
          db.prepare('UPDATE files SET published = ?, allow_download = ?, publish_at = ? WHERE id = ?')
            .run(nextPublished, nextDownload, pubAt, id);
        } else {
          db.prepare('UPDATE files SET published = ?, allow_download = ? WHERE id = ?')
            .run(nextPublished, nextDownload, id);
        }
        A.audit(actor, 'file.update', `#${id} published=${nextPublished}${pubAt ? ' scheduled=' + pubAt : ''}`);
        return { redirect: '/admin/files' };
      }
      case 'file.rename': {
        db.prepare('UPDATE files SET title_ar = ? WHERE id = ?').run(String(body.title_ar || '').trim(), id);
        A.audit(actor, 'file.rename', `#${id}`);
        return { redirect: '/admin/files' };
      }
      case 'file.delete': {
        const row = db.prepare('SELECT * FROM files WHERE id = ?').get(id);
        if (row) {
          try { fs.unlinkSync(path.join(config.dataDir, row.stored_path)); } catch { /* file already gone */ }
          db.prepare('DELETE FROM files WHERE id = ?').run(id);
          A.audit(actor, 'file.delete', row.title_ar);
        }
        return { redirect: '/admin/files' };
      }
      default:
        fail(ctx, 'عملية غير معروفة', 'Unknown action');
    }
  }

  if (area === 'lectures') {
    const id = Number(body.id);
    switch (action) {
      case 'lecture.create': {
        const title = String(body.title || '').trim();
        if (!title) fail(ctx, 'عنوان المحاضرة مطلوب', 'Lecture title is required');
        const yt = parseYouTubeId(body.youtube);
        if (!yt) fail(ctx, 'حط رابط يوتيوب صحيح — المحاضرات بتتشغّل بـ embed ومفيش رفع فيديو', 'Add a valid YouTube link — lectures play as an embed, there is no video upload');
        const lectureTerm = body.term === 'term2' ? 'term2' : 'term1';
        let subjectId = body.subject_id ? Number(body.subject_id) : null;
        let chapterId = body.chapter_id ? Number(body.chapter_id) : null;
        const newChapter = String(body.new_chapter || '').trim().slice(0, 120);
        if (newChapter) {
          if (!subjectId) fail(ctx, 'اختار المادة الأول عشان نضيف الفصل تحتها', 'Pick the subject first so the chapter can be created under it');
          const termRow = db.prepare('SELECT id FROM terms WHERE subject_id = ? ORDER BY sort, id LIMIT 1 OFFSET ?')
            .get(subjectId, lectureTerm === 'term2' ? 1 : 0);
          if (!termRow) fail(ctx, 'المادة دي مفيهاش ترمات', 'This subject has no terms');
          const existing = db.prepare('SELECT id FROM units WHERE term_id = ? AND TRIM(name_ar) = ? LIMIT 1').get(termRow.id, newChapter);
          if (existing) {
            chapterId = Number(existing.id);
          } else {
            const sortRow = db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM units WHERE term_id = ?').get(termRow.id);
            const ins = db.prepare('INSERT INTO units(term_id, name_ar, name_en, sort) VALUES(?,?,?,?)')
              .run(termRow.id, newChapter, newChapter, sortRow.n);
            chapterId = Number(ins.lastInsertRowid);
            A.audit(actor, 'chapter.create', newChapter);
          }
        }
        let chapterTerm = null;
        if (chapterId) {
          const ch = db.prepare(`SELECT s.id AS subject_id, u.name_ar FROM units u JOIN terms tm ON tm.id = u.term_id JOIN subjects s ON s.id = tm.subject_id WHERE u.id = ?`).get(chapterId);
          if (ch && ch.subject_id) subjectId = ch.subject_id;
          /* the term follows the chapter: chapter 1 and 2 are term 1, later chapters are term 2 */
          if (ch && ch.name_ar) {
            if (/الأول|الاول|الثاني|التاني/.test(ch.name_ar)) chapterTerm = 'term1';
            else if (/الثالث|الرابع|الخامس|السادس/.test(ch.name_ar)) chapterTerm = 'term2';
          }
        }
        const durRaw = String(body.duration || '').trim();
        let duration = 0;
        if (durRaw) {
          if (durRaw.indexOf(':') !== -1) {
            duration = durRaw.split(':').map((n) => Number(n) || 0).reduce((a, n) => a * 60 + n, 0);
          } else {
            duration = Math.round((Number(durRaw) || 0) * 60);
          }
        }
        const sort = Math.max(0, Number(body.sort) || 0);
        const finalTerm = chapterTerm || lectureTerm;
        const lecPubAt = scheduleIso(body.publish_at);
        const res = db.prepare(`INSERT INTO lectures(teacher_id, subject_id, chapter_id, lesson_id, title, description, youtube_id, video_path, duration_sec, sort, published, term, created_by, created_at, publish_at)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
          body.teacher_id ? Number(body.teacher_id) : null,
          subjectId,
          chapterId,
          body.lesson_id ? Number(body.lesson_id) : null,
          title, String(body.description || '').trim(),
          yt, null, duration, sort, publishedFlag(body, lecPubAt), finalTerm, actor.id, now(), lecPubAt);
        A.audit(actor, 'lecture.create', title);
        return { redirect: `/admin/lectures?created=${Number(res.lastInsertRowid)}` };
      }
      case 'lecture.publish': {
        if (Object.prototype.hasOwnProperty.call(body, 'publish_at')) {
          const pubAt = scheduleIso(body.publish_at);
          db.prepare('UPDATE lectures SET published = ?, publish_at = ? WHERE id = ?')
            .run(publishedFlag(body, pubAt), pubAt, id);
          A.audit(actor, 'lecture.publish', `#${id} scheduled=${pubAt || 'none'}`);
        } else {
          db.prepare('UPDATE lectures SET published = ? WHERE id = ?').run(body.published ? 1 : 0, id);
          A.audit(actor, 'lecture.publish', `#${id}`);
        }
        return { redirect: '/admin/lectures' };
      }
      case 'lecture.attach': {
        const fileId = Number(body.file_id);
        if (fileId) {
          db.prepare('INSERT OR IGNORE INTO lecture_files(lecture_id, file_id) VALUES(?,?)').run(id, fileId);
          A.audit(actor, 'lecture.attach', `lecture #${id} file #${fileId}`);
        }
        return { redirect: '/admin/lectures' };
      }
      case 'lecture.delete': {
        const row = db.prepare('SELECT * FROM lectures WHERE id = ?').get(id);
        if (row) {
          if (row.video_path) { try { fs.unlinkSync(path.join(config.dataDir, row.video_path)); } catch { /* gone */ } }
          db.prepare('DELETE FROM lectures WHERE id = ?').run(id);
          if (row.youtube_id) {
            const gone = String(getSetting('deleted_lecture_ids') || '').split(',').map((x) => x.trim()).filter(Boolean);
            if (!gone.includes(row.youtube_id)) { gone.push(row.youtube_id); setSetting('deleted_lecture_ids', gone.join(',')); }
          }
          A.audit(actor, 'lecture.delete', row.title);
        }
        return { redirect: '/admin/lectures' };
      }
      default:
        fail(ctx, 'عملية غير معروفة', 'Unknown action');
    }
  }


  if (area === 'motivations') {
    const id = Number(body.id);
    switch (action) {
      case 'mot.create': {
        const file = (files || []).find((f) => f.field === 'file');
        if (!file || !file.data || !file.data.length) fail(ctx, 'ارفع صورة', 'Upload a picture');
        if (!String(file.mime || '').startsWith('image/')) fail(ctx, 'الملف لازم يكون صورة', 'The file must be an image');
        const stored = await storeUpload(file, 'motivations', extFor(file), ctx);
        const place = ['home', 'library', 'hall', 'schedule', 'cards', 'notebook'].includes(String(body.placement)) ? String(body.placement) : 'home';
        db.prepare('INSERT INTO motivations(image_path, caption_ar, caption_en, hidden, sort, placement, created_by, created_at) VALUES(?,?,?,0,?,?,?,?)')
          .run(stored.rel, String(body.caption_ar || '').trim().slice(0, 160), String(body.caption_en || '').trim().slice(0, 160),
            Number(body.sort) || 0, place, actor.id, now());
        A.audit(actor, 'motivation.create', String(body.caption_ar || '').slice(0, 60));
        return { redirect: '/admin/motivations' };
      }
      case 'mot.toggle': {
        const row = db.prepare('SELECT * FROM motivations WHERE id = ?').get(id);
        if (row) {
          db.prepare('UPDATE motivations SET hidden = ? WHERE id = ?').run(row.hidden ? 0 : 1, id);
          A.audit(actor, 'motivation.toggle', String(row.caption_ar || '').slice(0, 60));
        }
        return { redirect: '/admin/motivations' };
      }
      case 'mot.delete': {
        const row = db.prepare('SELECT * FROM motivations WHERE id = ?').get(id);
        if (row) {
          if (row.image_path && String(row.image_path).indexOf('uploads/') === 0) {
            try { fs.unlinkSync(path.join(config.dataDir, row.image_path)); } catch (e) { /* already gone */ }
          }
          db.prepare('DELETE FROM motivations WHERE id = ?').run(id);
          A.audit(actor, 'motivation.delete', String(row.caption_ar || '').slice(0, 60));
        }
        return { redirect: '/admin/motivations' };
      }
      default:
        fail(ctx, 'عملية غير معروفة', 'Unknown action');
    }
  }

  if (area === 'mindmaps') {
    const id = Number(body.id);
    switch (action) {
      case 'mm.create': {
        const title = String(body.title_ar || '').trim();
        if (!title) fail(ctx, 'عنوان الخريطة مطلوب', 'A title is required');
        const file = (files || []).find((f) => f.field === 'file');
        if (!file || !file.data || !file.data.length) fail(ctx, 'ارفع صورة أو PDF للخريطة', 'Upload an image or a PDF');
        const isPdf = file.mime === 'application/pdf' || /\.pdf$/i.test(file.filename || '');
        if (!isPdf && !String(file.mime || '').startsWith('image/')) fail(ctx, 'الملف لازم يكون صورة أو PDF', 'The file must be an image or a PDF');
        const stored = await storeUpload(file, 'mindmaps', extFor(file), ctx);
        db.prepare('INSERT INTO mindmaps(title_ar, title_en, subject_id, term, lesson, image_path, kind, sort, created_by, created_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
          .run(title, String(body.title_en || '').trim(), body.subject_id ? Number(body.subject_id) : null,
            body.term === 'term2' ? 'term2' : 'term1', String(body.lesson || '').trim(), stored.rel,
            isPdf ? 'pdf' : 'image', Number(body.sort) || 0, actor.id, now());
        A.audit(actor, 'mindmap.create', title);
        return { redirect: '/admin/mindmaps' };
      }
      case 'mm.toggle': {
        const row = db.prepare('SELECT * FROM mindmaps WHERE id = ?').get(id);
        if (row) {
          db.prepare('UPDATE mindmaps SET hidden = ? WHERE id = ?').run(row.hidden ? 0 : 1, id);
          A.audit(actor, 'mindmap.toggle', row.title_ar);
        }
        return { redirect: '/admin/mindmaps' };
      }
      case 'mm.delete': {
        const row = db.prepare('SELECT * FROM mindmaps WHERE id = ?').get(id);
        if (row) {
          if (row.image_path) { try { fs.unlinkSync(path.join(config.dataDir, row.image_path)); } catch { /* gone */ } }
          db.prepare('DELETE FROM mindmaps WHERE id = ?').run(id);
          A.audit(actor, 'mindmap.delete', row.title_ar);
        }
        return { redirect: '/admin/mindmaps' };
      }
      default:
        fail(ctx, 'عملية غير معروفة', 'Unknown action');
    }
  }

  if (area === 'teachers') {
    const id = Number(body.id);
    switch (action) {
      case 'teacher.create': {
        const name = String(body.name || '').trim();
        if (!name) fail(ctx, 'اسم المدرس مطلوب', 'Teacher name is required');
        const photo = (files || []).find((f) => f.field === 'photo');
        let photoPath = null;
        if (photo && photo.data && photo.data.length && photo.mime.startsWith('image/')) {
          photoPath = (await storeUpload(photo, 'images', extFor(photo), ctx)).rel;
        }
        db.prepare('INSERT INTO teachers(name, subject_id, channel_url, image_path, grade, term, created_at) VALUES(?,?,?,?,?,?,?)')
          .run(name, body.subject_id ? Number(body.subject_id) : null, String(body.channel_url || '').trim(), photoPath,
            String(body.grade || '2 Bac'), String(body.term || 'term1'), now());
        A.audit(actor, 'teacher.create', name);
        return { redirect: '/admin/teachers' };
      }
      case 'teacher.delete': {
        db.prepare('DELETE FROM teachers WHERE id = ?').run(id);
        A.audit(actor, 'teacher.delete', `#${id}`);
        return { redirect: '/admin/teachers' };
      }
      default:
        fail(ctx, 'عملية غير معروفة', 'Unknown action');
    }
  }


  if (area === 'audio') {
    const id = Number(body.id);
    const flag = body.hidden === '1' ? 1 : 0;
    switch (action) {
      case 'reciter.create': {
        const nameAr = String(body.name_ar || '').trim();
        if (!nameAr) fail(ctx, 'اسم القارئ مطلوب', 'Reciter name is required');
        let slug = String(body.slug || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-');
        if (!slug) slug = `reciter-${Date.now().toString(36)}`;
        if (db.prepare('SELECT 1 FROM reciters WHERE slug = ?').get(slug)) slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
        db.prepare('INSERT INTO reciters(slug, name_ar, name_en, style_ar, style_en, photo_url, base_url, missing, sort, created_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
          .run(slug, nameAr, String(body.name_en || '').trim(), String(body.style_ar || '').trim(), String(body.style_en || '').trim(),
            String(body.photo_url || '').trim() || null, String(body.base_url || '').trim(),
            String(body.missing || '').replace(/[^0-9,]/g, ''), db.prepare('SELECT COUNT(*) AS c FROM reciters').get().c, now());
        A.audit(actor, 'reciter.create', nameAr);
        return { redirect: '/admin/audio' };
      }
      case 'reciter.toggle': {
        db.prepare('UPDATE reciters SET hidden = ? WHERE id = ?').run(flag, id);
        A.audit(actor, 'reciter.toggle', `#${id} hidden=${flag}`);
        return { redirect: '/admin/audio' };
      }
      case 'reciter.delete': {
        db.prepare('DELETE FROM reciters WHERE id = ?').run(id);
        A.audit(actor, 'reciter.delete', `#${id}`);
        return { redirect: '/admin/audio' };
      }
      case 'track.create': {
        const reciterId = Number(body.reciter_id);
        const titleAr = String(body.title_ar || '').trim();
        const url = String(body.url || '').trim();
        if (!reciterId || !titleAr || !url) fail(ctx, 'اختار القارئ واكتب العنوان والرابط', 'Pick a reciter and give a title and a link');
        if (!/^https?:\/\//i.test(url)) fail(ctx, 'الرابط لازم يبدأ بـ http أو https', 'The link must start with http or https');
        db.prepare('INSERT INTO reciter_tracks(reciter_id, title_ar, title_en, url, sort, created_at) VALUES(?,?,?,?,?,?)')
          .run(reciterId, titleAr, String(body.title_en || '').trim(), url,
            db.prepare('SELECT COUNT(*) AS c FROM reciter_tracks WHERE reciter_id = ?').get(reciterId).c, now());
        A.audit(actor, 'track.create', titleAr);
        return { redirect: '/admin/audio' };
      }
      case 'track.toggle': {
        db.prepare('UPDATE reciter_tracks SET hidden = ? WHERE id = ?').run(flag, id);
        A.audit(actor, 'track.toggle', `#${id} hidden=${flag}`);
        return { redirect: '/admin/audio' };
      }
      case 'track.delete': {
        db.prepare('DELETE FROM reciter_tracks WHERE id = ?').run(id);
        A.audit(actor, 'track.delete', `#${id}`);
        return { redirect: '/admin/audio' };
      }
      case 'anthem.create': {
        const titleAr = String(body.title_ar || '').trim();
        if (!titleAr) fail(ctx, 'عنوان النشيد مطلوب', 'Anthem title is required');
        const raw = String(body.source || body.youtube_id || '').trim();
        const m = raw.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/);
        const ytId = m ? m[1] : (/^[\w-]{11}$/.test(raw) ? raw : '');
        const audioUrl = (!ytId && /^https?:\/\//i.test(raw)) ? raw : String(body.audio_url || '').trim();
        if (!ytId && !audioUrl) fail(ctx, 'حط لينك يوتيوب أو رابط ملف صوتي', 'Add a YouTube link or an audio file link');
        db.prepare('INSERT INTO anthems(title_ar, title_en, artist_ar, artist_en, youtube_id, audio_url, sort, created_at) VALUES(?,?,?,?,?,?,?,?)')
          .run(titleAr, String(body.title_en || '').trim(), String(body.artist_ar || '').trim(), String(body.artist_en || '').trim(),
            ytId, ytId ? '' : audioUrl, db.prepare('SELECT COUNT(*) AS c FROM anthems').get().c, now());
        A.audit(actor, 'anthem.create', titleAr);
        return { redirect: '/admin/audio' };
      }
      case 'anthem.toggle': {
        db.prepare('UPDATE anthems SET hidden = ? WHERE id = ?').run(flag, id);
        A.audit(actor, 'anthem.toggle', `#${id} hidden=${flag}`);
        return { redirect: '/admin/audio' };
      }
      case 'anthem.delete': {
        db.prepare('DELETE FROM anthems WHERE id = ?').run(id);
        A.audit(actor, 'anthem.delete', `#${id}`);
        return { redirect: '/admin/audio' };
      }
      default:
        fail(ctx, 'عملية غير معروفة', 'Unknown action');
    }
  }

  if (area === 'students') {
    const id = Number(body.id);
    const target = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!target) fail(ctx, 'الحساب مش موجود', 'Account not found');
    if (target.role === 'admin' || target.email.toLowerCase() === config.adminEmail.toLowerCase()) {
      fail(ctx, 'حساب المشرف محمي', 'The admin account is protected');
    }
    if (action === 'user.block') {
      db.prepare('UPDATE users SET blocked = 1 WHERE id = ?').run(id);
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
      A.audit(actor, 'user.block', target.email);
      return { redirect: '/admin/students' };
    }
    if (action === 'user.unblock') {
      db.prepare('UPDATE users SET blocked = 0 WHERE id = ?').run(id);
      A.audit(actor, 'user.unblock', target.email);
      return { redirect: '/admin/students' };
    }
    fail(ctx, 'عملية غير معروفة', 'Unknown action');
  }

  if (area === 'settings') {
    if (action !== 'settings.save') fail(ctx, 'عملية غير معروفة', 'Unknown action');
    const pairs = {
      site_name: String(body.site_name || 'Bac Zone 2027').trim().slice(0, 60),
      site_logo: String(body.site_logo || '').trim().slice(0, 300),
      site_tagline_ar: String(body.site_tagline_ar || '').trim().slice(0, 120),
      site_tagline_en: String(body.site_tagline_en || '').trim().slice(0, 120),
      accent: /^#[0-9a-fA-F]{6}$/.test(body.accent || '') ? body.accent : '#2f6bff',
      support_email: String(body.support_email || '').trim().slice(0, 120),
      allow_signups: body.allow_signups ? '1' : '0',
      exam_date: /^\d{4}-\d{2}-\d{2}$/.test(String(body.exam_date || '')) ? body.exam_date : '2027-05-01',
      exam_time: /^\d{2}:\d{2}$/.test(String(body.exam_time || '')) ? body.exam_time : '09:00',
    };
    for (const [k, v] of Object.entries(pairs)) {
      db.prepare('INSERT INTO settings(key, value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(k, v);
    }
    A.audit(actor, 'settings.save', JSON.stringify({ allow_signups: pairs.allow_signups, accent: pairs.accent }));
    return { redirect: '/admin/settings' };
  }

  fail(ctx, 'عملية غير معروفة', 'Unknown action');
}

module.exports = { handle, libraryTree, filesList, lecturesList, lessonOptions, chapterOptions, parseYouTubeId };
