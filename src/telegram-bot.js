'use strict';
/* ── بوت تليجرام «Bac Zone 2027» ──────────────────────────────────────
   بيقرا نفس قاعدة بيانات المنصة (المواد ← الترم ← الوحدة ← الدرس ← الملفات)
   وبيبعت ملفات الـPDF للطالب كـdocument من نفس السيرفر.

   مفيش أي dependency: https المدمج في Node بس.
   البوت بيشتغل بالـlong polling جوه نفس عملية الموقع، فمش محتاج دومين ولا webhook.
   لو التوكن مش موجود أو حصل خطأ، بيتقفل بهدوء والموقع بيفضل شغال عادي. */

const fs = require('fs');
const path = require('path');
const https = require('https');
const { db } = require('./db');
const { config } = require('./config');

const TOKEN = String(process.env.TELEGRAM_BOT_TOKEN || '').trim();
const API = 'https://api.telegram.org/bot';
const MAX_UPLOAD = 49 * 1024 * 1024; /* تليجرام بيقبل 50 ميجا من البوت */
const SITE = (process.env.PUBLIC_URL || 'https://my-baccalaureate-production.up.railway.app').replace(/\/$/, '');
const TAGLINE = 'اتعلم • راجع • حقق هدفك';

/* ── نصوص ─────────────────────────────────────────────────────────── */
const KIND_LABEL = {
  explanation: 'شرح', exercise: 'تدريبات', review: 'مراجعة', final_review: 'مراجعة نهائية',
  exam: 'امتحان', model_exam: 'نموذج استرشادي', summary: 'ملخص', laws: 'قوانين',
  note: 'مذكرة', booklet: 'ملزمة', other: 'ملف',
};
const kindLabel = (k) => KIND_LABEL[k] || 'ملف';

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function fmtSize(bytes) {
  const b = Number(bytes) || 0;
  if (b >= 1048576) return (b / 1048576).toFixed(1) + ' ميجا';
  if (b >= 1024) return Math.round(b / 1024) + ' كيلو';
  return b + ' بايت';
}

/* ── الملفات: نفس منطق السيرفر (الفوليوم الأول وبعده نسخة الريبو) ───── */
const BOOKLET_REPO_FILES = (() => {
  const map = {};
  try {
    require('./booklets-seed').BOOKLETS.forEach((b) => { map['booklet-' + b.youtube_id + '.pdf'] = b.file; });
  } catch (e) {}
  return map;
})();

function repoCopyFor(name) {
  const root = config.root || path.join(__dirname, '..');
  const cands = [];
  if (BOOKLET_REPO_FILES[name]) cands.push(path.join(root, 'src', 'booklets', BOOKLET_REPO_FILES[name]));
  cands.push(path.join(root, 'src', 'files', name));
  cands.push(path.join(root, 'src', 'booklets', name));
  for (const p of cands) {
    try { if (fs.existsSync(p)) return p; } catch (e) {}
  }
  return null;
}

function filePathFor(file) {
  const onVolume = path.join(config.dataDir, String(file.stored_path || ''));
  try { if (fs.existsSync(onVolume)) return onVolume; } catch (e) {}
  if (/^uploads[\\/]files[\\/]/.test(String(file.stored_path || ''))) {
    const repo = repoCopyFor(path.basename(String(file.stored_path)));
    if (repo) return repo;
  }
  return onVolume;
}

/* ── الاستعلامات ──────────────────────────────────────────────────── */
const PDF_ONLY = "f.published = 1 AND f.mime LIKE 'application/pdf%'";

const subjectsWithFiles = () => db.prepare(`
  SELECT s.id, s.name_ar, s.slug, s.sort,
         COUNT(f.id) AS files
  FROM subjects s JOIN files f ON f.subject_id = s.id
  WHERE ${PDF_ONLY}
  GROUP BY s.id ORDER BY s.sort, s.id`).all();

const termsOf = (subjectId) => db.prepare(`
  SELECT t.id, t.name_ar, t.sort,
         (SELECT COUNT(*) FROM units u JOIN lessons l ON l.unit_id = u.id
            JOIN files f ON f.lesson_id = l.id
          WHERE u.term_id = t.id AND ${PDF_ONLY}) +
         (SELECT COUNT(*) FROM files f WHERE f.subject_id = t.subject_id AND f.lesson_id IS NULL AND ${PDF_ONLY}) AS files
  FROM terms t WHERE t.subject_id = ? ORDER BY t.sort, t.id`).all(subjectId);

const unitsOf = (termId) => db.prepare(`
  SELECT u.id, u.name_ar, u.sort,
         (SELECT COUNT(*) FROM lessons l JOIN files f ON f.lesson_id = l.id
          WHERE l.unit_id = u.id AND ${PDF_ONLY}) AS files
  FROM units u WHERE u.term_id = ? ORDER BY u.sort, u.id`).all(termId);

const lessonsOf = (unitId) => db.prepare(`
  SELECT l.id, l.name_ar, l.sort,
         (SELECT COUNT(*) FROM files f WHERE f.lesson_id = l.id AND ${PDF_ONLY}) AS files
  FROM lessons l WHERE l.unit_id = ? ORDER BY l.sort, l.id`).all(unitId);

const filesOfLesson = (lessonId) => db.prepare(`
  SELECT f.id, f.title_ar, f.kind, f.size, f.stored_path, f.original_name
  FROM files f WHERE f.lesson_id = ? AND ${PDF_ONLY} ORDER BY f.kind, f.created_at`).all(lessonId);

const filesOfSubjectLoose = (subjectId) => db.prepare(`
  SELECT f.id, f.title_ar, f.kind, f.size, f.stored_path, f.original_name
  FROM files f WHERE f.subject_id = ? AND f.lesson_id IS NULL AND ${PDF_ONLY} ORDER BY f.created_at`).all(subjectId);

const fileById = (id) => db.prepare(`
  SELECT f.*, s.name_ar AS subject_ar, u.name_ar AS unit_ar, l.name_ar AS lesson_ar
  FROM files f
  LEFT JOIN subjects s ON s.id = f.subject_id
  LEFT JOIN lessons l ON l.id = f.lesson_id
  LEFT JOIN units u ON u.id = l.unit_id
  WHERE f.id = ? AND ${PDF_ONLY}`).get(id);

/* ── HTTP ─────────────────────────────────────────────────────────── */
function apiCall(method, payload, timeoutMs) {
  return new Promise((resolve, reject) => {
    const body = Buffer.from(JSON.stringify(payload || {}));
    const req = https.request({
      hostname: 'api.telegram.org',
      path: `/bot${TOKEN}/${method}`,
      method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': body.length },
      timeout: timeoutMs || 20000,
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        let data = {};
        try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { return reject(new Error('bad json from telegram')); }
        if (!data.ok) {
          const err = new Error((data.description || 'telegram error') + ' (' + method + ')');
          err.code = data.error_code;
          err.parameters = data.parameters;
          return reject(err);
        }
        resolve(data.result);
      });
    });
    req.on('timeout', () => req.destroy(new Error('telegram timeout')));
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

/* رفع ملف كـdocument (multipart/form-data مكتوب بالإيد، مفيش fetch/FormData) */
function sendDocument(chatId, filePath, caption, replyMarkup) {
  return new Promise((resolve, reject) => {
    let stat;
    try { stat = fs.statSync(filePath); } catch (e) { return reject(new Error('file missing on disk')); }
    if (!stat.isFile() || stat.size === 0) return reject(new Error('file empty'));
    if (stat.size > MAX_UPLOAD) { const e = new Error('too big'); e.code = 'TOO_BIG'; e.size = stat.size; return reject(e); }

    const boundary = '----BacZone' + Math.random().toString(36).slice(2) + Date.now().toString(36);
    const field = (name, value) => Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`, 'utf8');
    const head = Buffer.concat([
      field('chat_id', String(chatId)),
      field('caption', caption || ''),
      field('parse_mode', 'HTML'),
      replyMarkup ? field('reply_markup', JSON.stringify(replyMarkup)) : Buffer.alloc(0),
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="document"; filename="${path.basename(filePath).replace(/"/g, '')}"\r\nContent-Type: application/pdf\r\n\r\n`, 'utf8'),
    ]);
    const tail = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
    const total = head.length + stat.size + tail.length;

    const req = https.request({
      hostname: 'api.telegram.org',
      path: `/bot${TOKEN}/sendDocument`,
      method: 'POST',
      headers: { 'content-type': `multipart/form-data; boundary=${boundary}`, 'content-length': total },
      timeout: 180000,
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        let data = {};
        try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { return reject(new Error('bad json on upload')); }
        if (!data.ok) {
          const err = new Error((data.description || 'upload failed'));
          err.code = data.error_code;
          return reject(err);
        }
        resolve(data.result);
      });
    });
    req.on('timeout', () => req.destroy(new Error('upload timeout')));
    req.on('error', reject);
    req.write(head);
    const stream = fs.createReadStream(filePath);
    stream.on('error', (e) => { try { req.destroy(e); } catch (err) {} reject(e); });
    stream.pipe(req, { end: false });
    stream.on('end', () => { req.write(tail); req.end(); });
  });
}

/* ── الشاشات ──────────────────────────────────────────────────────── */
function kb(rows) { return { inline_keyboard: rows }; }
const backBtn = (data, label) => ({ text: label || '⬅️ رجوع', callback_data: data });

function welcomeScreen() {
  const subjects = subjectsWithFiles();
  const rows = [];
  for (let i = 0; i < subjects.length; i += 2) {
    rows.push(subjects.slice(i, i + 2).map((s) => ({ text: `${s.name_ar} · ${s.files}`, callback_data: 's:' + s.id })));
  }
  rows.push([{ text: '🌐 موقع المنصة', url: SITE }]);
  const text = `<b>Bac Zone 2027</b>\n${TAGLINE}\n\n`
    + `أهلًا بيك 👋\nاختار المادة وهتلاقي مذكراتها وملفاتها مرتبة: مادة ← ترم ← وحدة ← درس ← ملفات.\n\n`
    + `<i>كل الملفات PDF وبتنزل على جهازك مباشرة.</i>`;
  return { text, markup: kb(rows) };
}

function subjectScreen(subjectId) {
  const subject = db.prepare('SELECT id, name_ar FROM subjects WHERE id = ?').get(subjectId);
  if (!subject) return null;
  const terms = termsOf(subjectId);
  const rows = terms.map((t) => [{ text: `${t.name_ar}${t.files ? ' · ' + t.files + ' ملف' : ''}`, callback_data: 't:' + t.id }]);
  const loose = filesOfSubjectLoose(subjectId);
  if (loose.length) rows.push([{ text: `📄 ملفات المادة (${loose.length})`, callback_data: 'sf:' + subjectId }]);
  rows.push([backBtn('home', '⬅️ المواد')]);
  return { text: `<b>${esc(subject.name_ar)}</b>\nاختار الترم:`, markup: kb(rows) };
}

function termScreen(termId) {
  const term = db.prepare('SELECT t.id, t.name_ar, t.subject_id, s.name_ar AS subject_ar FROM terms t JOIN subjects s ON s.id = t.subject_id WHERE t.id = ?').get(termId);
  if (!term) return null;
  const units = unitsOf(termId);
  const rows = units.map((u) => [{ text: `${u.name_ar}${u.files ? ' · ' + u.files + ' ملف' : ''}`, callback_data: 'u:' + u.id }]);
  rows.push([backBtn('s:' + term.subject_id, '⬅️ ' + term.subject_ar)]);
  const text = `<b>${esc(term.subject_ar)}</b> · ${esc(term.name_ar)}\n`
    + (units.length ? 'اختار الوحدة:' : 'مفيش ملفات منشورة في الترم ده لسه.');
  return { text, markup: kb(rows) };
}

function unitScreen(unitId) {
  const unit = db.prepare('SELECT u.id, u.name_ar, u.term_id, t.subject_id, t.name_ar AS term_ar, s.name_ar AS subject_ar FROM units u JOIN terms t ON t.id = u.term_id JOIN subjects s ON s.id = t.subject_id WHERE u.id = ?').get(unitId);
  if (!unit) return null;
  const lessons = lessonsOf(unitId);
  const rows = lessons.map((l) => [{ text: `${l.name_ar}${l.files ? ' · ' + l.files + ' ملف' : ''}`, callback_data: 'l:' + l.id }]);
  rows.push([backBtn('t:' + unit.term_id, '⬅️ ' + unit.term_ar)]);
  const text = `<b>${esc(unit.subject_ar)}</b> · ${esc(unit.term_ar)}\n<b>${esc(unit.name_ar)}</b>\n`
    + (lessons.length ? 'اختار الدرس:' : 'مفيش دروس منشورة في الوحدة دي لسه.');
  return { text, markup: kb(rows) };
}

function fileButtons(files, backData, backLabel) {
  const rows = files.map((f) => [{
    text: `📄 ${f.title_ar.length > 48 ? f.title_ar.slice(0, 47) + '…' : f.title_ar}`,
    callback_data: 'f:' + f.id,
  }]);
  rows.push([backBtn(backData, backLabel)]);
  return kb(rows);
}

function lessonScreen(lessonId) {
  const lesson = db.prepare('SELECT l.id, l.name_ar, l.unit_id, u.name_ar AS unit_ar, s.name_ar AS subject_ar FROM lessons l JOIN units u ON u.id = l.unit_id JOIN terms t ON t.id = u.term_id JOIN subjects s ON s.id = t.subject_id WHERE l.id = ?').get(lessonId);
  if (!lesson) return null;
  const files = filesOfLesson(lessonId);
  const text = `<b>${esc(lesson.subject_ar)}</b> · ${esc(lesson.unit_ar)}\n<b>${esc(lesson.name_ar)}</b>\n`
    + (files.length ? `اختار الملف (${files.length}):` : 'مفيش ملفات منشورة للدرس ده لسه.');
  return { text, markup: fileButtons(files, 'u:' + lesson.unit_id, '⬅️ ' + lesson.unit_ar) };
}

function subjectFilesScreen(subjectId) {
  const subject = db.prepare('SELECT id, name_ar FROM subjects WHERE id = ?').get(subjectId);
  if (!subject) return null;
  const files = filesOfSubjectLoose(subjectId);
  return {
    text: `<b>${esc(subject.name_ar)}</b> · ملفات المادة\nاختار الملف (${files.length}):`,
    markup: fileButtons(files, 's:' + subjectId, '⬅️ ' + subject.name_ar),
  };
}

/* ── الإرسال ──────────────────────────────────────────────────────── */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function deliverFile(chatId, fileId) {
  const file = fileById(fileId);
  if (!file) { await apiCall('sendMessage', { chat_id: chatId, text: 'الملف مش موجود خلاص.' }); return; }
  const where = [file.subject_ar, file.unit_ar, file.lesson_ar].filter(Boolean).join(' · ');
  const caption = `<b>${esc(file.title_ar)}</b>\n${esc(kindLabel(file.kind))} · ${fmtSize(file.size)}`
    + (where ? `\n${esc(where)}` : '');
  const full = filePathFor(file);
  try {
    await sendDocument(chatId, full, caption);
  } catch (e) {
    if (e && e.code === 'TOO_BIG') {
      await apiCall('sendMessage', {
        chat_id: chatId,
        text: `الملف ده حجمه ${fmtSize(e.size)} وتليجرام بيقبل لحد 50 ميجا من البوت.\nتقدر تفتحه من المكتبة على الموقع: ${SITE}`,
      });
      return;
    }
    if (e && (e.code === 400 || e.code === 404)) {
      await apiCall('sendMessage', { chat_id: chatId, text: 'مش قادر أبعت الملف ده دلوقتي، جرّب تاني بعد شوية.' });
      return;
    }
    throw e;
  }
}

async function show(chatId, messageId, screen, forceNew) {
  if (!screen) return;
  if (!forceNew && messageId) {
    try {
      await apiCall('editMessageText', {
        chat_id: chatId, message_id: messageId, text: screen.text,
        parse_mode: 'HTML', reply_markup: screen.markup,
      });
      return;
    } catch (e) { /* الرسالة قديمة أو مش قابلة للتعديل → نبعت واحدة جديدة */ }
  }
  await apiCall('sendMessage', { chat_id: chatId, text: screen.text, parse_mode: 'HTML', reply_markup: screen.markup });
}

/* ── معالجة التحديثات ─────────────────────────────────────────────── */
async function onMessage(msg) {
  const chatId = msg.chat && msg.chat.id;
  if (!chatId) return;
  const text = String(msg.text || '').trim();
  const name = (msg.from && (msg.from.first_name || msg.from.username)) || '';
  if (/^\/(start|help|subjects|library)(@\w+)?$/i.test(text) || text === 'المواد' || text === 'ابدأ') {
    const w = welcomeScreen();
    if (/^\/(start|help)(@\w+)?$/i.test(text) && name) {
      await apiCall('sendMessage', { chat_id: chatId, text: `أهلًا ${esc(name)} 👋`, parse_mode: 'HTML' });
    }
    return show(chatId, null, w, true);
  }
  if (/^\/site(@\w+)?$/i.test(text)) {
    return apiCall('sendMessage', { chat_id: chatId, text: `موقع المنصة:\n${SITE}` });
  }
  /* أي رسالة تانية → نرجّعه للقائمة */
  return show(chatId, null, welcomeScreen(), true);
}

async function onCallback(cq) {
  const chatId = cq.message && cq.message.chat && cq.message.chat.id;
  const messageId = cq.message && cq.message.message_id;
  const data = String(cq.data || '');
  const [kind, arg] = [data.slice(0, data.indexOf(':')), data.slice(data.indexOf(':') + 1)];
  try { await apiCall('answerCallbackQuery', { callback_query_id: cq.id }); } catch (e) {}

  if (kind === 'home') return show(chatId, messageId, welcomeScreen());
  if (kind === 's') return show(chatId, messageId, subjectScreen(Number(arg)));
  if (kind === 't') return show(chatId, messageId, termScreen(Number(arg)));
  if (kind === 'u') return show(chatId, messageId, unitScreen(Number(arg)));
  if (kind === 'l') return show(chatId, messageId, lessonScreen(Number(arg)));
  if (kind === 'sf') return show(chatId, messageId, subjectFilesScreen(Number(arg)));
  if (kind === 'f') return deliverFile(chatId, Number(arg));
}

async function handleUpdate(update) {
  if (update.message) return onMessage(update.message);
  if (update.callback_query) return onCallback(update.callback_query);
}

/* ── التشغيل ──────────────────────────────────────────────────────── */
let running = false;
let offset = 0;

async function loop() {
  running = true;
  /* لو فيه webhook متسجل من نسخة قديمة، نشيله عشان الـpolling يشتغل */
  try { await apiCall('deleteWebhook', { drop_pending_updates: false }); } catch (e) {}
  try {
    await apiCall('setMyCommands', {
      commands: [
        { command: 'start', description: 'المواد والملفات' },
        { command: 'site', description: 'موقع المنصة' },
        { command: 'help', description: 'مساعدة' },
      ],
    });
  } catch (e) {}
  console.log('[tg] bot polling started');
  let conflictLogged = false;
  while (running) {
    try {
      const updates = await apiCall('getUpdates', {
        offset, timeout: 25,
        allowed_updates: ['message', 'callback_query'],
      }, 40000);
      conflictLogged = false;
      for (const u of (updates || [])) {
        offset = u.update_id + 1;
        handleUpdate(u).catch((e) => console.error('[tg] update', e && e.message));
      }
    } catch (e) {
      if (e && e.code === 409) {
        if (!conflictLogged) { console.error('[tg] 409: نسخة تانية من البوت بتسحب التحديثات، هستنى'); conflictLogged = true; }
        await sleep(60000);
        continue;
      }
      if (e && e.code === 401) { console.error('[tg] التوكن غلط أو متلغي (401) — البوت وقف'); running = false; break; }
      console.error('[tg] poll', e && e.message);
      await sleep(5000);
    }
  }
}

function start() {
  if (!TOKEN) { console.log('[tg] TELEGRAM_BOT_TOKEN مش متظبط — البوت مش هيشتغل'); return null; }
  if (running) return null;
  setTimeout(() => { loop().catch((e) => console.error('[tg] fatal', e && e.message)); }, 3000);
  return { stop() { running = false; } };
}

module.exports = { start, welcomeScreen, subjectScreen, termScreen, unitScreen, lessonScreen, subjectFilesScreen, fileById, sendDocument, apiCall };
