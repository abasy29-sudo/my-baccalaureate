'use strict';
/* ── بوت تليجرام «Bac Zone 2027» ──────────────────────────────────────
   بيقرا نفس قاعدة بيانات المنصة ويبعت ملفات الـPDF للطالب كـdocument.
   الترتيب: ترم ← مادة ← وحدة ← ملفات (أو دروس الأول لو الوحدة فيها ملفات كتير).

   مفيش أي dependency: https المدمج في Node بس.
   البوت بيشتغل بالـlong polling جوه نفس عملية الموقع، فمش محتاج دومين ولا webhook.
   لو التوكن مش موجود أو حصل خطأ، بيتقفل بهدوء والموقع بيفضل شغال عادي. */

const fs = require('fs');
const path = require('path');
const https = require('https');
const { db } = require('../db');
const { config } = require('../config');

const TOKEN = String(process.env.TELEGRAM_BOT_TOKEN || '').trim();
const MAX_UPLOAD = 49 * 1024 * 1024; /* تليجرام بيقبل 50 ميجا من البوت */
const SITE = (process.env.PUBLIC_URL || 'https://my-baccalaureate-production.up.railway.app').replace(/\/$/, '');
const TAGLINE = 'اتعلم • راجع • حقق هدفك';
const LESSON_THRESHOLD = 15; /* وحدة فيها أكتر من كده: نعرض الدروس الأول */

const KIND_LABEL = {
  explanation: 'شرح', exercise: 'تدريبات', review: 'مراجعة', final_review: 'مراجعة نهائية',
  exam: 'امتحان', model_exam: 'نموذج استرشادي', summary: 'ملخص', laws: 'قوانين',
  note: 'مذكرة', booklet: 'ملزمة', other: 'ملف',
};
const kindLabel = (k) => KIND_LABEL[k] || 'ملف';
const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const trim = (s, n) => { const t = String(s || ''); return t.length > n ? t.slice(0, n - 1) + '…' : t; };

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
    require('../booklets-seed').BOOKLETS.forEach((b) => { map['booklet-' + b.youtube_id + '.pdf'] = b.file; });
  } catch (e) {}
  return map;
})();

function repoCopyFor(name) {
  const root = config.root || path.join(__dirname, '..', '..');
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
const PDF = "f.published = 1 AND f.mime LIKE 'application/pdf%'";

const termLabel = (sort) => (Number(sort) === 2 ? 'ترم ثاني' : 'ترم أول');
const termEmoji = (sort) => (Number(sort) === 2 ? '🔥' : '🔥');

/* الترمات بتتجمّع بالاسم (كل مادة عندها صف ترم لوحده، والترتيب ممكن يختلف) */
const listTerms = () => db.prepare(`
  SELECT t.name_ar AS name, MIN(t.sort) AS sort, COUNT(f.id) AS files
  FROM terms t
  JOIN units u ON u.term_id = t.id
  JOIN lessons l ON l.unit_id = u.id
  JOIN files f ON f.lesson_id = l.id
  WHERE ${PDF}
  GROUP BY t.name_ar ORDER BY sort, t.name_ar`).all();

const subjectsInTerm = (termName) => db.prepare(`
  SELECT s.id, s.name_ar, s.sort, COUNT(f.id) AS files
  FROM subjects s
  JOIN terms t ON t.subject_id = s.id
  JOIN units u ON u.term_id = t.id
  JOIN lessons l ON l.unit_id = u.id
  JOIN files f ON f.lesson_id = l.id
  WHERE t.name_ar = ? AND ${PDF}
  GROUP BY s.id ORDER BY s.sort, s.id`).all(String(termName));

const looseFiles = () => db.prepare(`
  SELECT f.id, f.title_ar, f.kind, f.size, f.stored_path, f.original_name
  FROM files f WHERE f.lesson_id IS NULL AND ${PDF} ORDER BY f.created_at`).all();

const unitsOfSubjectTerm = (subjectId, termName) => db.prepare(`
  SELECT u.id, u.name_ar, u.sort, COUNT(f.id) AS files
  FROM units u
  JOIN terms t ON t.id = u.term_id
  JOIN lessons l ON l.unit_id = u.id
  JOIN files f ON f.lesson_id = l.id
  WHERE t.subject_id = ? AND t.name_ar = ? AND ${PDF}
  GROUP BY u.id ORDER BY u.sort, u.id`).all(Number(subjectId), String(termName));

const unitInfo = (unitId) => db.prepare(`
  SELECT u.id, u.name_ar, t.id AS term_id, t.sort AS term_sort, t.name_ar AS term_ar,
         s.id AS subject_id, s.name_ar AS subject_ar
  FROM units u JOIN terms t ON t.id = u.term_id JOIN subjects s ON s.id = t.subject_id
  WHERE u.id = ?`).get(Number(unitId));

const filesOfUnit = (unitId) => db.prepare(`
  SELECT f.id, f.title_ar, f.kind, f.size, f.stored_path, l.name_ar AS lesson_ar
  FROM files f JOIN lessons l ON l.id = f.lesson_id
  WHERE l.unit_id = ? AND ${PDF} ORDER BY l.sort, f.created_at`).all(Number(unitId));

const lessonsOfUnit = (unitId) => db.prepare(`
  SELECT l.id, l.name_ar, l.sort, COUNT(f.id) AS files
  FROM lessons l JOIN files f ON f.lesson_id = l.id
  WHERE l.unit_id = ? AND ${PDF}
  GROUP BY l.id ORDER BY l.sort, l.id`).all(Number(unitId));

const filesOfLesson = (lessonId) => db.prepare(`
  SELECT f.id, f.title_ar, f.kind, f.size, f.stored_path, f.original_name
  FROM files f WHERE f.lesson_id = ? AND ${PDF} ORDER BY f.created_at`).all(Number(lessonId));

const lessonInfo = (lessonId) => db.prepare(`
  SELECT l.id, l.name_ar, u.id AS unit_id, u.name_ar AS unit_ar
  FROM lessons l JOIN units u ON u.id = l.unit_id WHERE l.id = ?`).get(Number(lessonId));

const fileById = (id) => db.prepare(`
  SELECT f.*, s.name_ar AS subject_ar, u.name_ar AS unit_ar, l.name_ar AS lesson_ar
  FROM files f
  LEFT JOIN subjects s ON s.id = f.subject_id
  LEFT JOIN lessons l ON l.id = f.lesson_id
  LEFT JOIN units u ON u.id = l.unit_id
  WHERE f.id = ? AND ${PDF}`).get(Number(id));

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

/* رفع ملف كـdocument (multipart/form-data مكتوب بالإيد) */
function sendDocument(chatId, filePath, caption) {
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
        if (!data.ok) { const err = new Error(data.description || 'upload failed'); err.code = data.error_code; return reject(err); }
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
const wide = (text, data) => [{ text, callback_data: data }];
const back = (data, label) => [{ text: label, callback_data: data }];
const kb = (rows) => ({ inline_keyboard: rows });

function welcomeScreen() {
  const rows = listTerms().map((t) => wide(`${t.name} 🔥`, `T:${t.name}`));
  const loose = looseFiles();
  if (loose.length) rows.push(wide(`📄 ملفات متنوعة (${loose.length})`, 'LF'));
  rows.push([{ text: '🌐 موقع المنصة', url: SITE }]);
  const text = '<b>مرحبًا بك في Bac Zone 2027 🎓</b>\n'
    + '<i>' + TAGLINE + '</i>\n\n'
    + '📚 <b>مكتبتك الشاملة:</b> مذكرات وملفات كل المواد، من أول درس لحد المراجعة النهائية.\n\n'
    + '❓ <b>بنك الأسئلة:</b> نماذج امتحانات ومراجعات لكل وحدة.\n\n'
    + '🔄 <b>تحديث يومي:</b> أي ملزمة جديدة تنزل على المنصة تبقى عندك هنا فور صدورها.\n\n'
    + '💡 <b>انطلاقتك تبدأ هنا:</b> اختار الترم من الأزرار اللي تحت وابدأ رحلة النجاح بسهولة.\n\n'
    + '🤍🔥 نتمنى لك التوفيق والسداد.';
  return { text, markup: kb(rows) };
}

function termScreen(termName) {
  const subs = subjectsInTerm(termName);
  const rows = subs.map((s) => wide(`${s.name_ar} · ${s.files} ملف`, `S:${termName}:${s.id}`));
  rows.push(back('home', '⬅️ رجوع للبداية'));
  const text = `<b>${esc(termName)} 🔥</b>\n\n📖 اختار المادة:`;
  return { text, markup: kb(rows) };
}

function subjectScreen(termName, subjectId) {
  const subject = db.prepare('SELECT id, name_ar FROM subjects WHERE id = ?').get(Number(subjectId));
  if (!subject) return null;
  const units = unitsOfSubjectTerm(subjectId, termName);
  const rows = units.map((u) => wide(`${u.name_ar} · ${u.files} ملف`, `U:${u.id}`));
  rows.push(back(`T:${termName}`, '⬅️ المواد'));
  const text = `<b>${esc(subject.name_ar)}</b> · ${esc(termName)}\n\n🗂 اختار الوحدة:`;
  return { text, markup: kb(rows) };
}

function unitScreen(unitId) {
  const info = unitInfo(unitId);
  if (!info) return null;
  const files = filesOfUnit(unitId);
  const rows = [];
  if (files.length > LESSON_THRESHOLD) {
    lessonsOfUnit(unitId).forEach((l) => rows.push(wide(`${l.name_ar} · ${l.files} ملف`, `L:${l.id}`)));
  } else {
    files.forEach((f) => rows.push(wide(`📄 ${trim(f.title_ar, 55)}`, `F:${f.id}`)));
  }
  rows.push(back(`S:${info.term_ar}:${info.subject_id}`, `⬅️ ${info.subject_ar}`));
  const head = `<b>${esc(info.name_ar)}</b>\n<i>${esc(info.subject_ar)} · ${esc(info.term_ar)}</i>\n\n`;
  const text = head + (files.length
    ? `📥 الملفات (${files.length}) — دوس على الملف يتبعتلك PDF:`
    : '📭 مفيش ملفات منشورة في الوحدة دي لسه.');
  return { text, markup: kb(rows) };
}

function lessonScreen(lessonId) {
  const info = lessonInfo(lessonId);
  if (!info) return null;
  const files = filesOfLesson(lessonId);
  const rows = files.map((f) => wide(`📄 ${trim(f.title_ar, 55)}`, `F:${f.id}`));
  rows.push(back(`U:${info.unit_id}`, `⬅️ ${info.unit_ar}`));
  return {
    text: `<b>${esc(info.name_ar)}</b>\n<i>${esc(info.unit_ar)}</i>\n\n📥 الملفات (${files.length}):`,
    markup: kb(rows),
  };
}

function looseScreen() {
  const files = looseFiles();
  const rows = files.map((f) => wide(`📄 ${trim(f.title_ar, 55)}`, `F:${f.id}`));
  rows.push(back('home', '⬅️ رجوع للبداية'));
  return { text: `📄 ملفات متنوعة (${files.length}):`, markup: kb(rows) };
}

/* ── الإرسال ──────────────────────────────────────────────────────── */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function deliverFile(chatId, fileId) {
  const file = fileById(fileId);
  if (!file) { await apiCall('sendMessage', { chat_id: chatId, text: 'الملف مش موجود خلاص.' }); return; }
  const where = [file.subject_ar, file.unit_ar, file.lesson_ar].filter(Boolean).join(' · ');
  const caption = `<b>${esc(file.title_ar)}</b>\n${esc(kindLabel(file.kind))} · ${fmtSize(file.size)}`
    + (where ? `\n${esc(where)}` : '')
    + `\n\n<i>Bac Zone 2027 · ${TAGLINE}</i>`;
  const full = filePathFor(file);
  try {
    await sendDocument(chatId, full, caption);
  } catch (e) {
    if (e && e.code === 'TOO_BIG') {
      await apiCall('sendMessage', {
        chat_id: chatId,
        text: `الملف ده حجمه ${fmtSize(e.size)} وتليجرام بيقبل لحد 50 ميجا من البوت.\nتقدر تفتحه من مكتبة المنصة: ${SITE}`,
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
    } catch (e) {
      if (e && /message is not modified/i.test(String(e.message || ''))) return;
      /* الرسالة قديمة أو مش قابلة للتعديل → نبعت واحدة جديدة */
    }
  }
  await apiCall('sendMessage', { chat_id: chatId, text: screen.text, parse_mode: 'HTML', reply_markup: screen.markup });
}

/* ── معالجة التحديثات ─────────────────────────────────────────────── */
async function onMessage(msg) {
  const chatId = msg.chat && msg.chat.id;
  if (!chatId) return;
  const text = String(msg.text || '').trim();
  const name = (msg.from && (msg.from.first_name || msg.from.username)) || '';
  if (/^\/(start|help|subjects|library)(@\w+)?$/i.test(text) || text === 'المواد' || text === 'ابدأ' || text === 'رجوع') {
    if (/^\/(start|help)(@\w+)?$/i.test(text) && name) {
      await apiCall('sendMessage', { chat_id: chatId, text: `أهلًا ${esc(name)} 👋`, parse_mode: 'HTML' });
    }
    return show(chatId, null, welcomeScreen(), true);
  }
  if (/^\/site(@\w+)?$/i.test(text)) {
    return apiCall('sendMessage', { chat_id: chatId, text: `🌐 موقع المنصة:\n${SITE}` });
  }
  return show(chatId, null, welcomeScreen(), true);
}

async function onCallback(cq) {
  const chatId = cq.message && cq.message.chat && cq.message.chat.id;
  const messageId = cq.message && cq.message.message_id;
  const data = String(cq.data || '');
  const i = data.indexOf(':');
  const kind = i < 0 ? data : data.slice(0, i);
  const rest = i < 0 ? '' : data.slice(i + 1);
  const args = i < 0 ? [] : rest.split(':');
  try { await apiCall('answerCallbackQuery', { callback_query_id: cq.id }); } catch (e) {}

  if (kind === 'home') return show(chatId, messageId, welcomeScreen());
  if (kind === 'T') return show(chatId, messageId, termScreen(rest));
  if (kind === 'S') {
    const j = rest.lastIndexOf(':');
    return show(chatId, messageId, subjectScreen(rest.slice(0, j), Number(rest.slice(j + 1))));
  }
  if (kind === 'U') return show(chatId, messageId, unitScreen(Number(args[0])));
  if (kind === 'L') return show(chatId, messageId, lessonScreen(Number(args[0])));
  if (kind === 'LF') return show(chatId, messageId, looseScreen());
  if (kind === 'F') return deliverFile(chatId, Number(args[0]));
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
  try {
    const terms = listTerms();
    const total = terms.reduce((a, t) => a + Number(t.files || 0), 0);
    console.log('[tg] content: ' + total + ' PDF file(s); terms: ' + terms.map((t) => t.name + '(' + t.files + ')').join(', '));
  } catch (e) { console.error('[tg] content count', e && e.message); }
  setTimeout(() => { loop().catch((e) => console.error('[tg] fatal', e && e.message)); }, 3000);
  return { stop() { running = false; } };
}

module.exports = { start, welcomeScreen, termScreen, subjectScreen, unitScreen, lessonScreen, looseScreen, fileById, sendDocument, apiCall };
