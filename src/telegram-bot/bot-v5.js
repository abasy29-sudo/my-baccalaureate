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
const searchLib = require('./search');

const TOKEN = String(process.env.TELEGRAM_BOT_TOKEN || '').trim();
const MAX_UPLOAD = 49 * 1024 * 1024; /* تليجرام بيقبل 50 ميجا من البوت */
const SITE = (process.env.PUBLIC_URL || 'https://my-baccalaureate-production.up.railway.app').replace(/\/$/, '');
const TAGLINE = 'اتعلم • راجع • حقق هدفك';
/* لينك قناة البوت: بيتظبط من متغير TELEGRAM_CHANNEL على Railway (@name أو https://t.me/...) */
const CHANNEL = (() => {
  const raw = String(process.env.TELEGRAM_CHANNEL || '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  return 'https://t.me/' + raw.replace(/^@/, '');
})();

/* معرّف القناة (@name) للتحقق من اشتراك الطالب */
const CHANNEL_ID = (() => {
  const raw = String(process.env.TELEGRAM_CHANNEL || '').trim();
  if (!raw) return '';
  const m = raw.match(/([A-Za-z0-9_]{4,})\s*$/);
  return m ? '@' + m[1] : '';
})();
const LESSON_THRESHOLD = 15; /* وحدة فيها أكتر من كده: نعرض الدروس الأول */

const KIND_LABEL = {
  explanation: 'شرح', exercise: 'تدريبات', review: 'مراجعة', final_review: 'مراجعة نهائية',
  exam: 'امتحان', model_exam: 'نموذج استرشادي', summary: 'ملخص', laws: 'قوانين',
  note: 'مذكرة', booklet: 'ملزمة', other: 'ملف',
};
const kindLabel = (k) => KIND_LABEL[k] || 'ملف';
const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const filesCountLabel = (n) => (Number(n) === 1 ? 'ملف جديد' : (Number(n) <= 10 ? 'ملفات جديدة' : 'ملف جديد'));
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

/* ── المكتبة الصوتية ─────────────────────────────────────────────── */
let AUDIO = null;
try { AUDIO = require('../audio'); } catch (e) { AUDIO = null; }

const FOCUS = [
  { id: 'rain', ar: 'مطر' }, { id: 'sea', ar: 'بحر وأمواج' }, { id: 'fire', ar: 'نار' },
  { id: 'wind', ar: 'ريح' }, { id: 'forest', ar: 'غابة' }, { id: 'birds', ar: 'عصافير' },
  { id: 'white', ar: 'ضوضاء بيضاء' },
];
const SURAH_COUNT = 114;
const PER_PAGE = 20;

const listReciters = () => db.prepare('SELECT id, name_ar, style_ar, base_url, missing FROM reciters WHERE hidden = 0 ORDER BY sort, id').all();
const reciterById = (id) => db.prepare('SELECT id, name_ar, style_ar, base_url, missing FROM reciters WHERE id = ?').get(Number(id));
const listAnthems = () => db.prepare('SELECT id, title_ar, artist_ar, youtube_id, audio_url FROM anthems WHERE hidden = 0 ORDER BY sort, id').all();
const anthemById = (id) => db.prepare('SELECT id, title_ar, artist_ar, youtube_id, audio_url FROM anthems WHERE id = ?').get(Number(id));

const surahName = (n) => (AUDIO && AUDIO.SURAHS && AUDIO.SURAHS[n - 1]) || ('سورة ' + n);
const surahUrlFor = (r, n) => {
  try { if (AUDIO && typeof AUDIO.surahUrl === 'function') return AUDIO.surahUrl(r, n); } catch (e) {}
  return String(r.base_url || '') + String(n).padStart(3, '0') + '.mp3';
};
const missingOf = (r) => String(r.missing || '').split(',').map((x) => Number(String(x).trim())).filter(Boolean);

function audioMenu() {
  return {
    text: '🎧 <b>المكتبة الصوتية</b>\n\n'
      + '<blockquote>📖 <b>القرآن الكريم:</b> تلاوات كاملة من سيرفراتها الأصلية.</blockquote>'
      + '<blockquote>🎵 <b>الأناشيد:</b> أناشيد تحفيزية للمذاكرة.</blockquote>'
      + '<blockquote>🌧 <b>أصوات التركيز:</b> مطر، بحر، غابة… تتولّد في متصفحك.</blockquote>'
      + '\nاختار القسم:',
    markup: kb([
      wide('📖 القرآن الكريم', 'A:q'),
      wide('🎵 الأناشيد', 'A:n'),
      wide('🌧 أصوات التركيز', 'A:f'),
      ...(uploadsInAudio().length ? [wide(`📥 من ملفاتك (${uploadsInAudio().length})`, 'MYA')] : []),
      back('home', '⬅️ رجوع للبداية'),
    ]),
  };
}

function recitersScreen() {
  const rows = listReciters().map((r) => wide(`🎙 ${r.name_ar}${r.style_ar ? ' · ' + r.style_ar : ''}`, `RC:${r.id}`));
  if (!rows.length) rows.push(wide('📭 مفيش قرّاء متاحين دلوقتي', 'A:q'));
  rows.push(back('A:q0', '⬅️ المكتبة الصوتية'));
  return { text: '📖 <b>القرآن الكريم</b>\n\nاختار القارئ:', markup: kb(rows) };
}

function surahScreen(reciterId, page) {
  const r = reciterById(reciterId);
  if (!r) return null;
  const miss = missingOf(r);
  const pages = Math.ceil(SURAH_COUNT / PER_PAGE);
  const p = Math.min(Math.max(Number(page) || 0, 0), pages - 1);
  const rows = [];
  for (let n = p * PER_PAGE + 1; n <= Math.min(SURAH_COUNT, (p + 1) * PER_PAGE); n += 1) {
    if (miss.indexOf(n) !== -1) continue;
    rows.push(wide(`${n} · ${surahName(n)}`, `AU:${r.id}:${n}`));
  }
  const nav = [];
  if (p > 0) nav.push({ text: '⬅️ السابق', callback_data: `RP:${r.id}:${p - 1}` });
  if (p < pages - 1) nav.push({ text: 'التالي ➡️', callback_data: `RP:${r.id}:${p + 1}` });
  if (nav.length) rows.push(nav);
  rows.push(back('A:q', '⬅️ القرّاء'));
  return {
    text: `📖 <b>${esc(r.name_ar)}</b>\n\n🎧 اختار السورة — صفحة ${p + 1} من ${pages}:`,
    markup: kb(rows),
  };
}

function anthemsScreen() {
  const rows = listAnthems().map((a) => wide(`🎵 ${trim(a.title_ar, 40)}${a.artist_ar ? ' — ' + trim(a.artist_ar, 22) : ''}`, `AN:${a.id}`));
  if (!rows.length) rows.push(wide('📭 مفيش أناشيد متاحة دلوقتي', 'A:n'));
  rows.push(back('A:q0', '⬅️ المكتبة الصوتية'));
  return { text: '🎵 <b>الأناشيد</b>\n\nاختار النشيد:', markup: kb(rows) };
}

function focusScreen() {
  const lines = FOCUS.map((f) => `• ${f.ar}`).join('\n');
  return {
    text: '🌧 <b>أصوات التركيز</b>\n\n'
      + 'أصوات بتتولّد في متصفحك لحظيًا — مفيش ملفات صوتية محفوظة، وبتفضل شغالة وانت بتتنقل في المنصة، ومعاها مؤقت نوم.\n\n'
      + lines
      + '\n\n🎧 تفتح من المنصة على طول:',
    markup: kb([
      [{ text: '▶️ افتح أصوات التركيز', url: SITE + '/audio' }],
      back('A:q0', '⬅️ المكتبة الصوتية'),
    ]),
  };
}

async function deliverSurah(chatId, reciterId, n) {
  const r = reciterById(reciterId);
  if (!r) return;
  const url = surahUrlFor(r, n);
  try {
    await apiCall('sendAudio', {
      chat_id: chatId, audio: url,
      title: `سورة ${surahName(n)}`, performer: r.name_ar,
      caption: `<b>سورة ${esc(surahName(n))}</b>\n🎙 ${esc(r.name_ar)}\n\n<i>Bac Zone 2027 · ${TAGLINE}</i>`,
      parse_mode: 'HTML',
    }, 90000);
  } catch (e) {
    await apiCall('sendMessage', { chat_id: chatId, text: '📡 مش قادر أبعت التلاوة دي دلوقتي، جرّب تاني بعد شوية.' });
  }
}

async function deliverAnthem(chatId, id) {
  const a = anthemById(id);
  if (!a) return;
  const audio = String(a.audio_url || '').trim();
  const yt = String(a.youtube_id || '').trim();
  const cap = `<b>${esc(a.title_ar)}</b>${a.artist_ar ? '\n🎤 ' + esc(a.artist_ar) : ''}\n\n<i>Bac Zone 2027</i>`;
  if (audio) {
    try {
      await apiCall('sendAudio', { chat_id: chatId, audio, title: a.title_ar, performer: a.artist_ar || '', caption: cap, parse_mode: 'HTML' }, 90000);
      return;
    } catch (e) { /* نكمّل على يوتيوب */ }
  }
  if (yt) {
    await apiCall('sendMessage', {
      chat_id: chatId, text: cap, parse_mode: 'HTML',
      reply_markup: kb([[{ text: '▶️ اسمع على يوتيوب', url: 'https://youtu.be/' + yt }]]),
    });
    return;
  }
  await apiCall('sendMessage', { chat_id: chatId, text: 'النشيد ده مش متاح دلوقتي.' });
}

/* ── الامتحانات الإلكترونية (نفس محرك المنصة) ─────────────────────── */
const bankEngine = require('../lecture-exams/bank');
const grader = require('../lecture-exams/grade');
const examStore = require('../lecture-exams-sqlite');

let EXAMS = null;
let EXAMS_AT = 0;
const EXAMS_TTL = 5 * 60 * 1000; /* امتحان جديد ينزل في الريبو يظهر في البوت خلال ٥ دقايق من غير restart */
function examsMap() {
  const now = Date.now();
  if (EXAMS && now - EXAMS_AT < EXAMS_TTL) return EXAMS;
  try {
    const root = config.root || path.join(__dirname, '..', '..');
    const fresh = bankEngine.loadBanks(path.join(root, 'exams'));
    EXAMS = fresh;
    EXAMS_AT = now;
  } catch (e) {
    console.error('[tg] exams', e && e.message);
    if (!EXAMS) { EXAMS = new Map(); EXAMS_AT = now; }
  }
  return EXAMS;
}
const examBySlug = (slug) => examsMap().get(String(slug)) || null;
const mcqOf = (exam) => (exam.publicQuestions || []).filter((q) => q.type === 'mcq' && Array.isArray(q.options) && q.options.length);

const examSessions = new Map(); /* chatId -> { slug, attempt, qs, i } */

function examsSubjects() {
  const map = new Map();
  examsMap().forEach((ex) => {
    if (!ex || !ex.slug) return;
    const key = ex.subjectSlug || 'other';
    const cur = map.get(key) || { slug: key, name: ex.subject || key, count: 0 };
    cur.count += 1;
    map.set(key, cur);
  });
  return [...map.values()].sort((a, b) => b.count - a.count);
}

function examsMenu() {
  const subs = examsSubjects();
  const rows = [];
  let bankPlaced = false;
  subs.forEach((s) => {
    rows.push(wide(`${s.name} · ${s.count} امتحان`, `EXS:${s.slug}`));
    if (!bankPlaced && isArabicSubject(s.name)) { rows.push(wide(QB_LABEL, 'QB')); bankPlaced = true; }
  });
  if (!bankPlaced) rows.unshift(wide(QB_LABEL, 'QB'));
  if (!subs.length) rows.push(wide('📭 مفيش امتحانات متاحة دلوقتي', 'home'));
  rows.push(back('home', '⬅️ رجوع للبداية'));
  return { text: '📝 <b>الامتحانات الإلكترونية</b>\n\n<blockquote>امتحانات المنصة نفسها — MCQ بأزرار، مؤقت، وتصحيح فوري.</blockquote>\nاختار المادة:', markup: kb(rows) };
}

function examsOfSubject(subjectSlug) {
  const list = [];
  examsMap().forEach((ex) => { if (ex && (ex.subjectSlug || 'other') === subjectSlug) list.push(ex); });
  list.sort((a, b) => String(a.title).localeCompare(String(b.title), 'ar'));
  const subjName = (examsSubjects().find((s) => s.slug === subjectSlug) || {}).name || '';
  const rows = [];
  if (isArabicSubject(subjName)) rows.push(wide(QB_LABEL, 'QB'));
  list.slice(0, 40).forEach((ex) => {
    const n = mcqOf(ex).length;
    rows.push(wide(`📝 ${trim(ex.title, 46)} · ${n} سؤال`, `EXV:${ex.slug}`));
  });
  rows.push(back('EXAMS', '⬅️ المواد'));
  return { text: `📝 <b>${list.length}</b> امتحان — اختار واحد:`, markup: kb(rows) };
}

function examIntro(slug) {
  const ex = examBySlug(slug);
  if (!ex) return null;
  const n = mcqOf(ex).length;
  const mins = (ex.durations && ex.durations[0]) || 90;
  const text = `<b>${esc(ex.title)}</b>\n`
    + `${esc(ex.subject || '')}${ex.teacher ? ' · ' + esc(ex.teacher) : ''}\n\n`
    + `<blockquote>📊 ${n} سؤال اختياري (MCQ)\n⏱ المدة: ${mins} دقيقة\n✍️ الأسئلة المقالية تتسلم من على المنصة</blockquote>\n`
    + `<i>${esc((ex.instructions || '').slice(0, 220))}</i>`;
  return {
    text,
    markup: kb([
      wide(`▶️ ابدأ الامتحان (${n} سؤال)`, `EXB:${ex.slug}`),
      back(`EXS:${ex.subjectSlug || 'other'}`, '⬅️ رجوع'),
    ]),
  };
}

const keysAr = ['أ', 'ب', 'ج', 'د'];

function questionView(exam, attempt, q, idx) {
  const left = Math.max(0, Math.round((Date.parse(attempt.endsAt) - Date.now()) / 60000));
  const passage = q.passageId ? (exam.passages || []).find((p) => p.id === q.passageId) : null;
  const passageText = passage ? String(passage.text || passage.body || passage.text_ar || '') : '';
  const text = `<b>سؤال ${idx + 1} من ${mcqOf(exam).length}</b> · ⏱ ${left} دقيقة\n\n`
    + (passageText ? `<blockquote>📖 ${esc(trim(passageText, 420))}</blockquote>\n` : '')
    + `<blockquote>${esc(q.stem || '')}</blockquote>\n`
    + (q.options || []).map((o) => `<b>${esc(o.key)}</b>) ${esc(o.text)}`).join('\n');
  const rows = [];
  (q.options || []).forEach((o) => rows.push(wide(`${o.key}) ${trim(o.text, 40)}`, `EXA:${exam.slug}:${q.id}:${o.key}`)));
  return { text, markup: kb(rows) };
}

async function examAnswer(chatId, messageId, slug, qid, key) {
  const ex = examBySlug(slug);
  const sess = examSessions.get(chatId);
  if (!ex || !sess || sess.slug !== slug) { await apiCall('sendMessage', { chat_id: chatId, text: 'المحاولة دي مش مفتوحة — ابدأ الامتحان من الأول.' }); return; }
  const attempt = sess.attempt;
  if (attempt.submittedAt) return;
  if (Date.parse(attempt.endsAt) < Date.now()) return finishExam(chatId, true);
  attempt.answers[qid] = key;
  examStore.put(attempt);

  const q = (ex.questions || []).find((x) => x.id === qid);
  const correct = q && String(q.answer || '') === String(key);
  const feedback = correct
    ? `✅ <b>صح</b>`
    : `❌ <b>غلط</b> — الإجابة الصح: <b>${esc(q ? q.answer : '')}</b>`
      + (q && q.explanation ? `\n<i>${esc(String(q.explanation).slice(0, 240))}</i>` : '');
  try {
    await apiCall('editMessageText', { chat_id: chatId, message_id: messageId, text: feedback, parse_mode: 'HTML' });
  } catch (e) {}
  sess.i += 1;
  const qs = mcqOf(ex);
  if (sess.i >= qs.length) return finishExam(chatId, false);
  const next = qs[sess.i];
  const view = questionView(ex, attempt, next, sess.i);
  await apiCall('sendMessage', { chat_id: chatId, text: view.text, parse_mode: 'HTML', reply_markup: view.markup });
}

async function finishExam(chatId, expired) {
  const sess = examSessions.get(chatId);
  if (!sess) return;
  const ex = examBySlug(sess.slug);
  const attempt = sess.attempt;
  examSessions.delete(chatId);
  if (!attempt.submittedAt) {
    attempt.submittedAt = new Date().toISOString();
    attempt.autoSubmitted = !!expired;
    try { attempt.result = grader.gradeAttempt(ex, attempt); } catch (e) { console.error('[tg] grade', e && e.message); attempt.result = null; }
    try { examStore.put(attempt); } catch (e) { console.error('[tg] attempt save', e && e.message); }
  }
  const r = attempt.result || {};
  const score = r.total != null ? r.total : '—';
  const total = r.max != null ? r.max : (ex.totalMarks || '—');
  const mcq = r.mcq || {};
  const answered = Object.keys(attempt.answers || {}).length;
  const text = `${expired ? '⏱ <b>خلص الوقت</b>' : '✅ <b>تم تسليم الامتحان</b>'}\n\n`
    + `<b>${esc(ex.title)}</b>\n`
    + `<blockquote>📊 النتيجة: <b>${score} / ${total}</b>\n✅ صح ${mcq.correct != null ? mcq.correct : '—'} من ${mcq.total != null ? mcq.total : '—'} اختياري\n✍️ جاوبت ${answered} سؤال</blockquote>\n`
    + `📄 المحاولة اتحفظت في «امتحاناتي» على المنصة.\n\n<i>Bac Zone 2027</i>`;
  await apiCall('sendMessage', { chat_id: chatId, text, parse_mode: 'HTML', reply_markup: kb([[{ text: '🌐 امتحاناتي على المنصة', url: SITE + '/lecture-exams' }]]) });
}

async function startExam(chatId, slug) {
  const ex = examBySlug(slug);
  if (!ex) { await apiCall('sendMessage', { chat_id: chatId, text: 'الامتحان مش موجود.' }); return; }
  const qs = mcqOf(ex);
  if (!qs.length) { await apiCall('sendMessage', { chat_id: chatId, text: 'الامتحان ده مفيهوش أسئلة اختيارية.' }); return; }
  const mins = (ex.durations && ex.durations[0]) || 90;
  const link = db.prepare('SELECT user_id FROM tg_links WHERE chat_id = ?').get(Number(chatId));
  const uid = link && link.user_id ? 'u:' + link.user_id : 'tg:' + chatId;
  const startedAt = new Date().toISOString();
  const attempt = {
    id: 'a_' + Math.random().toString(16).slice(2, 10) + Math.random().toString(16).slice(2, 10),
    examId: ex.slug, uid, owner: uid, minutes: mins,
    startedAt, endsAt: new Date(Date.now() + mins * 60000).toISOString(),
    submittedAt: null, autoSubmitted: false, answers: {}, essayMarks: {}, result: null,
  };
  try { examStore.put(attempt); } catch (e) { console.error('[tg] attempt start', e && e.message); }
  examSessions.set(chatId, { slug, attempt, qs, i: 0 });
  const view = questionView(ex, attempt, qs[0], 0);
  await apiCall('sendMessage', { chat_id: chatId, text: view.text, parse_mode: 'HTML', reply_markup: view.markup });
}

/* ── 🤲 أدعية الدراسة ──────────────────────────────────────────────── */
const DUAS = [
  {
    key: '1',
    title: 'قبل المذاكرة 📖',
    text: 'اللهم إني أسألك فهم النبيين، وحفظ المرسلين والملائكة المقربين. اللهم اجعل ألسنتنا عامرة بذكرك، إنك على كل شيء قدير، وحسبي الله ونعم الوكيل',
    hint: 'قولها قبل ما تفتح الكتاب.',
  },
  {
    key: '2',
    title: 'بعد المذاكرة ✅',
    text: 'اللهم إني أستودعك ما قرأت وما حفظت وما تعلمت، فرده عند حاجتي إليه، إنك على كل شيء قدير، وحسبي الله ونعم الوكيل',
    hint: 'قولها أول ما تخلص المذاكرة.',
  },
  {
    key: '3',
    title: 'لتسهيل الحفظ 🧠',
    text: 'اللهم افتح لي أبواب حكمتك، وامنن عليّ بالحفظ والفهم. سبحانك لا علم لنا إلا ما علمتنا، إنك أنت العليم الحكيم. ربّ اشرح لي صدري ويسّر لي أمري، واحلل عقدة من لساني يفقه قولي',
    hint: 'قولها لما الحفظ يبقى صعب.',
  },
];

function duasMenu() {
  const rows = DUAS.map((d) => wide(d.title, `DUA:${d.key}`));
  rows.push(back('home', '⬅️ رجوع للبداية'));
  return {
    text: '🤲 <b>أدعية الدراسة</b>\n\n<blockquote>اختار الدعاء اللي محتاجه، وقوله بقلب حاضر 🤍</blockquote>',
    markup: kb(rows),
  };
}

function duaScreen(key) {
  const d = DUAS.find((x) => x.key === String(key)) || DUAS[0];
  const rows = DUAS.filter((x) => x.key !== d.key).map((x) => wide(x.title, `DUA:${x.key}`));
  rows.push(back('DUA:menu', '⬅️ كل الأدعية'));
  return {
    text: `🤲 <b>${d.title}</b>\n\n<blockquote>${d.text}</blockquote>\n<i>${d.hint}</i>`,
    markup: kb(rows),
  };
}

/* ── 🧠 تريكات المواد ─────────────────────────────────────────────── */
const TRICKS = [
  { id: 'ar', name: 'العربي', emoji: '📘', sections: [
      { id: 'nahw', name: 'النحو', lessons: [
          { id: 'badal', name: 'البدل', body: '📚 تركيات المواد\n━━━━━━━━━━━━━━━━━━\n📖 المادة: اللغة العربية\n📌 الفرع: النحو\n🎯 الدرس: البدل\n━━━━━━━━━━━━━━━━━━\n\n<b>🔥 تركية 1: يعني إيه بدل؟</b>\nالبدل اسم تابع يأتي بعد اسم قبله يُسمى المبدل منه، ويكون هو المقصود بالحكم.\n\nمثال:\nجاء صديقك محمدٌ.\n• صديقك: المبدل منه.\n• محمد: البدل.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 2: البدل بيتبع اللي قبله</b>\nالبدل يتبع المبدل منه في الإعراب.\n\n• جاء أخوك محمدٌ. ← بدل مرفوع.\n• رأيت أخاك محمدًا. ← بدل منصوب.\n• سلمت على أخيك محمدٍ. ← بدل مجرور.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 3: أنواع البدل</b>\n1- بدل كل من كل.\n2- بدل بعض من كل.\n3- بدل اشتمال.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 4: بدل كل من كل (البدل المطابق)</b>\nالبدل والمبدل منه بيدلوا على نفس الشخص أو الشيء.\n\n• حضر الشاعر أحمدُ.\n• قرأت كتابَ الأيامِ.\n• زارني صديقك محمدٌ.\n\n💡 اسأل نفسك: هل البدل هو نفسه المبدل منه؟\nلو أيوه، يبقى بدل مطابق.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 5: بدل بعض من كل</b>\nالبدل بيكون جزءًا حقيقيًا من المبدل منه، ويشتمل غالبًا على ضمير يعود عليه.\n\n• أكلت الرغيفَ نصفَه.\n• قرأت الكتابَ ثلثَه.\n• غسلت السيارةَ محركَها.\n\n💡 لو البدل جزء مادي من المبدل منه، يبقى بدل بعض من كل.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 6: بدل الاشتمال</b>\nالبدل معنى أو صفة يشتمل عليها المبدل منه، لكنه مش جزء مادي منه.\n\n• أعجبني الطالبُ اجتهادُه.\n• أحببت المعلمَ أخلاقَه.\n• أعجبني الوردُ لونُه.\n\n💡 الاجتهاد والأخلاق واللون معانٍ وليست أجزاء مادية.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 7: الفرق بين بعض من كل والاشتمال</b>\n• قرأت الكتابَ نصفَه.\n← بعض من كل؛ لأن النصف جزء مادي.\n\n• أعجبني الكتابُ أسلوبُه.\n← اشتمال؛ لأن الأسلوب معنى يشتمل عليه الكتاب.\n\n⚠️ وجود الضمير لوحده مش كفاية لتحديد نوع البدل.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 8: الضمير في البدل</b>\nبدل البعض من الكل وبدل الاشتمال غالبًا بيكون فيهما ضمير يعود على المبدل منه.\n\n• أكلت التفاحةَ نصفَها.\n• أعجبني الطالبُ ذكاؤُه.\n\nها ← تعود على التفاحة.\nالهاء ← تعود على الطالب.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 9: البدل والمبدل منه مش لازم يتفقوا في النوع والعدد</b>\nالمهم إن البدل يتبع المبدل منه في الإعراب.\n\n• حضر القومُ أخوك.\n• أعجبني محمدٌ أخلاقُه.\n\nمش لازم يكونوا متطابقين في التذكير والتأنيث أو الإفراد والجمع.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 10: البدل مش لازم يكون مرفوع</b>\n• حضر الطالبُ محمدٌ. ← بدل مرفوع بالضمة.\n• كرّمت الطالبَ محمدًا. ← بدل منصوب بالفتحة.\n• سلمت على الطالبِ محمدٍ. ← بدل مجرور بالكسرة.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 11: البدل ممكن يُعرب بالحروف</b>\nحسب نوع الاسم وموقعه الإعرابي.\n\n• حضر الطالبانِ محمدٌ وعليٌّ.\n⚠️ محمد بدل مرفوع بالضمة، وليس بالألف.\n\n• حضر أخوك أبوك.\n← أبوك: بدل مرفوع بالواو لأنه من الأسماء الخمسة، إذا كان المقصود أن أخاك هو أبوك.\n\n• رأيت أخاك أباك.\n← أباك: بدل منصوب بالألف.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 12: الفرق بين البدل والنعت</b>\nالنعت بيصف الاسم اللي قبله.\n• جاء الطالبُ المجتهدُ.\n← المجتهد: نعت.\n\nالبدل هو المقصود بالحكم.\n• جاء الطالبُ محمدٌ.\n← محمد: بدل مطابق.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 13: الفرق بين البدل والعطف</b>\n• حضر محمدٌ وعليٌّ.\n← علي: معطوف؛ لوجود حرف العطف الواو.\n\n• حضر صديقك محمدٌ.\n← محمد: بدل.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 14: البدل ممكن ييجي في جملة اسمية</b>\n• أخوك محمدٌ مجتهدٌ.\n\nأخوك: مبتدأ مرفوع بالواو.\nمحمد: بدل مرفوع بالضمة.\nمجتهد: خبر مرفوع بالضمة.\n\n⚠️ مش كل اسم بعد اسم يبقى بدل، لازم تفهم معنى الجملة.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 15: اختبار حذف المبدل منه</b>\nمن الطرق اللي بتساعدك تكتشف البدل إنك تحذف المبدل منه وتشوف هل المعنى الأساسي يستقيم.\n\n• حضر صديقك محمدٌ.\n← حضر محمدٌ.\n\n• أعجبني الطالبُ اجتهادُه.\n← أعجبني اجتهادُ الطالبِ.\n\n⚠️ دي وسيلة مساعدة، مش قاعدة كافية لوحدها.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 16: خطوات حل البدل في الامتحان</b>\n1️⃣ حدد الكلمة اللي قبل البدل.\n2️⃣ حدد موقعها الإعرابي.\n3️⃣ افهم العلاقة بين الكلمتين.\n4️⃣ لو نفس الشخص أو الشيء ← بدل مطابق.\n5️⃣ لو جزء مادي منه ← بعض من كل.\n6️⃣ لو صفة أو معنى يشتمل عليه ← اشتمال.\n7️⃣ تأكد من الضمير لو موجود.\n8️⃣ حدد علامة إعراب البدل حسب نوعه.\n\n━━━━━━━━━━━━━━━━━━\n🧠 الخلاصة الذهبية\n📌 نفس الشيء = بدل مطابق.\n📌 جزء مادي = بدل بعض من كل.\n📌 معنى أو صفة = بدل اشتمال.\n📌 البدل يتبع المبدل منه في الإعراب.\n\n━━━━━━━━━━━━━━━━━━\n<b>💡 أهم تركية في الدرس:</b>\nمتحددش نوع البدل من شكل الكلمة، لكن من علاقتها بالاسم اللي قبلها.\n\n━━━━━━━━━━━━━━━━━━\n📚 تركيات المواد | النحو' },
          { id: 'naat', name: 'النعت الحقيقي والسببي', body: '📚 تركيات المواد\n━━━━━━━━━━━━━━━━━━\n📖 المادة: اللغة العربية\n📌 الفرع: النحو\n🎯 الدرس: النعت الحقيقي والسببي\n━━━━━━━━━━━━━━━━━━\n\n<b>🔥 تركية 1: يعني إيه نعت؟</b>\nالنعت هو تابع يصف اسمًا قبله يُسمى المنعوت، ويتبعه في الإعراب.\n\n• جاء الطالبُ المجتهدُ.\nالطالب: منعوت.\nالمجتهد: نعت.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 2: أنواع النعت</b>\nمن حيث المعنى:\n• نعت حقيقي.\n• نعت سببي.\n\nمن حيث الشكل:\n• نعت مفرد.\n• نعت جملة اسمية.\n• نعت جملة فعلية.\n• نعت شبه جملة.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 3: النعت الحقيقي</b>\nهو النعت الذي يصف المنعوت نفسه.\n\n• جاء الطالبُ المجتهدُ.\nمين المجتهد؟ الطالب نفسه.\n\nالنعت الحقيقي يتبع المنعوت في:\n1- الإعراب.\n2- التعريف والتنكير.\n3- التذكير والتأنيث.\n4- الإفراد والتثنية والجمع.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 4: النعت السببي</b>\nهو النعت الذي يصف اسمًا يأتي بعده، وله علاقة بالمنعوت.\n\n• جاء الرجلُ الحسنُ خُلُقُه.\n\nمين الحسن؟ الخُلُق، مش الرجل مباشرةً.\n\nالنعت السببي: الحسن.\nالاسم بعده: خُلُقُه.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 5: قواعد النعت السببي</b>\nالنعت السببي:\n• يتبع المنعوت في الإعراب.\n• يتبع المنعوت في التعريف والتنكير.\n• يوافق الاسم الذي بعده في التذكير والتأنيث.\n• يظل مفردًا.\n\nمثال:\n• جاءت المرأةُ الحسنُ خُلُقُها.\n• جاء الرجلُ الحسنةُ أخلاقُه.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 6: الفرق بين الحقيقي والسببي</b>\n• جاء الرجلُ الكريمُ.\nنعت حقيقي؛ لأن الرجل نفسه كريم.\n\n• جاء الرجلُ الكريمُ أبوه.\nنعت سببي؛ لأن الكرم صفة للأب.\n\n💡 اسأل نفسك: الصفة راجعة على مين؟\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 7: النعت المفرد</b>\nهو النعت الذي ليس جملة ولا شبه جملة.\n\n⚠️ كلمة مفرد هنا مش معناها واحد!\n\n• جاء الطالبُ المجتهدُ.\n• جاء الطالبانِ المجتهدانِ.\n• جاء الطلابُ المجتهدونَ.\n\nكلها نعت مفرد رغم اختلاف العدد.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 8: نعت الجملة الاسمية</b>\nيأتي المنعوت نكرة، وبعده جملة اسمية تصفه، وتشتمل على رابط يعود عليه.\n\n• رأيت طالبًا أخلاقُه جميلةٌ.\n\nأخلاقه: مبتدأ.\nجميلة: خبر.\nوالجملة الاسمية في محل نصب نعت.\nالرابط: الهاء في أخلاقه.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 9: نعت الجملة الفعلية</b>\n• جاء طالبٌ يذاكرُ دروسَه.\n\nيذاكر دروسه: جملة فعلية في محل رفع نعت.\nالرابط: ضمير مستتر تقديره هو يعود على طالب.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 10: نعت شبه الجملة</b>\nيأتي شبه الجملة في صورتين:\n• جار ومجرور.\n• ظرف.\n\nمثال الجار والمجرور:\nرأيت كتابًا على المكتبِ.\nعلى المكتب: شبه جملة في محل نصب نعت.\n\nمثال الظرف:\nرأيت طائرًا فوقَ الشجرةِ.\nفوق الشجرة: شبه جملة في محل نصب نعت.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 11: الجمل بعد النكرات والمعارف</b>\nالقاعدة المشهورة:\n• الجمل بعد النكرات صفات.\n• الجمل بعد المعارف أحوال.\n\nلكن لازم تتأكد من المعنى ووجود الرابط.\n\nمثال:\n• جاء طالبٌ يضحكُ.\nجملة يضحك: في محل رفع نعت.\n\n• جاء الطالبُ يضحكُ.\nجملة يضحك: في محل نصب حال.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 12: إعراب نعت الجملة</b>\nالجملة النعتية تتبع المنعوت في المحل الإعرابي.\n\n• جاء طالبٌ يذاكرُ.\nفي محل رفع نعت.\n\n• رأيت طالبًا يذاكرُ.\nفي محل نصب نعت.\n\n• مررت بطالبٍ يذاكرُ.\nفي محل جر نعت.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 13: إزاي تحوّل النعت المفرد لجملة؟</b>\n• جاء طالبٌ مجتهدٌ.\nنعت مفرد.\n\n• جاء طالبٌ يجتهدُ.\nنعت جملة فعلية.\n\n• جاء طالبٌ اجتهادُه عظيمٌ.\nنعت جملة اسمية.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 14: الفرق بين النعت والخبر</b>\n• الطالبُ المجتهدُ ناجحٌ.\nالمجتهد: نعت.\nناجح: خبر.\n\n• الطالبُ مجتهدٌ.\nمجتهد: خبر.\n\n⚠️ مش كل صفة في المعنى تبقى نعت في الإعراب.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 15: النعت مش لازم يكون مشتق</b>\nممكن يأتي النعت اسمًا جامدًا يُؤوَّل بمشتق.\n\n• رأيت رجلًا أسدًا.\nأسدًا: نعت بمعنى شجاعًا.\n\n• مررت برجلٍ ذي علمٍ.\nذي: نعت بمعنى صاحب علم.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 16: خطوات الحل في الامتحان</b>\n1️⃣ حدد الاسم المنعوت.\n2️⃣ حدد الكلمة أو الجملة اللي بتصفه.\n3️⃣ اسأل: الصفة بتوصف المنعوت نفسه ولا اسمًا بعده؟\n4️⃣ حدد: حقيقي ولا سببي؟\n5️⃣ حدد: مفرد ولا جملة ولا شبه جملة؟\n6️⃣ لو جملة، حدد نوعها والرابط.\n7️⃣ حدد إعراب المنعوت.\n8️⃣ حدد إعراب النعت.\n\n━━━━━━━━━━━━━━━━━━\n🧠 الخلاصة الذهبية\n📌 الحقيقي: يصف المنعوت نفسه.\n📌 السببي: يصف اسمًا بعده له علاقة بالمنعوت.\n📌 المفرد: ليس جملة ولا شبه جملة.\n📌 الجملة الاسمية: مبتدأ وخبر.\n📌 الجملة الفعلية: تبدأ بفعل.\n📌 شبه الجملة: جار ومجرور أو ظرف.\n\n<b>💡 أهم تركية:</b>\nمتخلطش بين نوع النعت من حيث المعنى ونوعه من حيث الشكل.\n\n━━━━━━━━━━━━━━━━━━\n📚 تركيات المواد | النحو' },
          { id: 'atf', name: 'العطف', body: '📚 تركيات المواد\n━━━━━━━━━━━━━━━━━━\n📖 المادة: اللغة العربية\n📌 الفرع: النحو\n🎯 الدرس: العطف\n━━━━━━━━━━━━━━━━━━\n\n<b>🔥 تركية 1: يعني إيه عطف؟</b>\nعطف النسق هو تابع يتوسط بينه وبين متبوعه حرف من حروف العطف.\n\nمثال:\n• حضر محمدٌ وعليٌّ.\n\nمحمد: المعطوف عليه.\nالواو: حرف العطف.\nعلي: المعطوف.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 2: أركان العطف</b>\nالعطف بيتكون من 3 أركان:\n1️⃣ المعطوف عليه.\n2️⃣ حرف العطف.\n3️⃣ المعطوف.\n\nمثال: قرأتُ القصةَ والروايةَ.\n• القصة: معطوف عليه.\n• الواو: حرف عطف.\n• الرواية: معطوف.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 3: القاعدة الأساسية للعطف</b>\nالمعطوف يتبع المعطوف عليه في الإعراب.\n\n• حضر محمدٌ وعليٌّ.\nعلي: معطوف مرفوع بالضمة.\n\n• رأيت محمدًا وعليًّا.\nعليًّا: معطوف منصوب بالفتحة.\n\n• سلمت على محمدٍ وعليٍّ.\nعليٍّ: معطوف مجرور بالكسرة.\n\n⚠️ حرف العطف لا محل له من الإعراب.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 4: حروف العطف التسعة</b>\nو – ف – ثم – أو – أم – بل – لا – لكن – حتى.\nكل حرف ليه معنى ووظيفة مختلفة.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 5: الواو (و)</b>\nتفيد مطلق الجمع والاشتراك في الحكم، دون الدلالة على الترتيب.\n• حضر محمدٌ وعليٌّ.\nمش شرط محمد يكون حضر قبل علي.\n⚠️ الواو لا تدل على الترتيب ولا التعقيب.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 6: الفاء (ف)</b>\nتفيد الترتيب والتعقيب.\nيعني الحدث التاني حصل بعد الأول مباشرةً دون مهلة تُذكر.\n• دخل المعلمُ فالطلابُ.\nالمعلم دخل الأول، وبعده الطلاب.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 7: ثم</b>\nتفيد الترتيب والتراخي.\nيعني الحدث التاني حصل بعد الأول بمدة.\n• زرعتُ الشجرةَ ثم أثمرتْ.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 8: الفرق بين الواو والفاء وثم</b>\n• الواو: الجمع دون ترتيب.\n• الفاء: الترتيب والتعقيب.\n• ثم: الترتيب والتراخي.\n\n💡 احفظها: و = جمع، ف = سرعة، ثم = مهلة.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 9: أو</b>\nتأتي بعدة معانٍ حسب السياق:\n1- التخيير: تزوج هندًا أو أختها. (اختيار أحدهما دون الجمع بينهما).\n2- الإباحة: اقرأ شعرًا أو نثرًا. (يجوز قراءة الاثنين).\n3- الشك: حضر محمدٌ أو عليٌّ. (المتكلم غير متأكد).\n4- التقسيم: الكلمة اسمٌ أو فعلٌ أو حرفٌ.\n5- الإبهام: جاء محمدٌ أو عليٌّ. (المتكلم يعرف لكنه لا يريد التحديد).\n\n⚠️ المعنى بيتحدد من سياق الجملة.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 10: الفرق بين التخيير والإباحة</b>\nالتخيير: لا يجوز الجمع بين الأمرين.\nالإباحة: يجوز الجمع بين الأمرين.\n💡 اسأل نفسك: ينفع أعمل الاتنين ولا لأ؟\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 11: أم</b>\nتأتي أم المتصلة بعد همزة الاستفهام التي يُطلب بها التعيين غالبًا.\n• أقرأتَ القصةَ أم الروايةَ؟\n• أمحمدٌ حضر أم عليٌّ؟\nالإجابة تكون بتحديد أحد الأمرين.\n⚠️ أم المتصلة لا تأتي هنا بمعنى الشك.\nوتأتي أم المنقطعة بمعنى بل والهمزة، ولها استعمالات أخرى.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 12: الفرق بين أو وأم</b>\n• أو: للتخيير أو الإباحة أو الشك وغيرها.\n• أم: لتعيين أحد الأمرين بعد همزة الاستفهام غالبًا.\nمثال:\n• اقرأ قصةً أو روايةً.\n• أقرأتَ قصةً أم روايةً؟\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 13: بل</b>\nتفيد الإضراب، أي العدول عن الحكم إلى ما بعدها.\n• حضر محمدٌ بل عليٌّ.\n• ما حضر محمدٌ بل عليٌّ.\nبعد الإثبات: يُصرف الحكم إلى ما بعد بل.\nبعد النفي: يبقى النفي لما قبلها، ويثبت الحكم لما بعدها.\n⚠️ تكون بل حرف عطف إذا جاء بعدها مفرد، أما إذا جاء بعدها جملة فهي حرف ابتداء وإضراب.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 14: لا</b>\nتنفي الحكم عما بعدها وتثبته لما قبلها.\n• حضر محمدٌ لا عليٌّ.\n• أحب الصدقَ لا الكذبَ.\nشروطها:\n1- أن يسبقها إثبات أو أمر.\n2- أن يكون معطوفها مفردًا.\n3- ألا تقترن بحرف عطف آخر.\n⚠️ لا النافية للعطف تختلف عن لا النافية ولا الناهية.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 15: لكن</b>\nتفيد الاستدراك.\n• ما حضر محمدٌ لكن عليٌّ.\n• لا تصاحب الكاذبَ لكن الصادقَ.\nشروط العطف بلكن:\n1- أن يسبقها نفي أو نهي.\n2- ألا تقترن بالواو.\n3- أن يكون ما بعدها مفردًا لا جملة.\n⚠️ لو قلت: ما حضر محمدٌ ولكن عليٌّ. فالواو حرف عطف، ولكن للاستدراك.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 16: حتى</b>\nتفيد الغاية.\n• أكلتُ السمكةَ حتى رأسَها.\n• نجح الطلابُ حتى الضعفاءُ.\nشروط العطف بحتى:\n1- أن يكون المعطوف اسمًا ظاهرًا.\n2- أن يكون جزءًا مما قبله أو كجزئه.\n3- أن يكون غاية في الزيادة أو النقص بالنسبة لما قبله.\n⚠️ حتى مش دايمًا حرف عطف.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 17: الفرق بين حروف العطف</b>\n📌 الواو: الجمع.\n📌 الفاء: الترتيب والتعقيب.\n📌 ثم: الترتيب والتراخي.\n📌 أو: التخيير والإباحة والشك وغيرها.\n📌 أم: التعيين في الاستفهام غالبًا.\n📌 بل: الإضراب.\n📌 لا: نفي الحكم عما بعدها.\n📌 لكن: الاستدراك.\n📌 حتى: الغاية.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 18: المعطوف مش لازم يكون مرفوع</b>\nالمعطوف بيتبع المعطوف عليه في الحالة الإعرابية، مش شرط نفس علامة الإعراب.\n• حضر الطالبُ والمعلمونَ.\nالمعلمون: معطوف مرفوع بالواو.\n• رأيت الطالبَ والمعلمينَ.\nالمعلمين: معطوف منصوب بالياء.\n• سلمت على الطالبِ والمعلمينَ.\nالمعلمين: معطوف مجرور بالياء.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 19: اختلاف علامة الإعراب</b>\n• حضر أبوك ومحمدٌ.\nأبوك: فاعل مرفوع بالواو.\nمحمد: معطوف مرفوع بالضمة.\n• رأيت أخاك ومحمدًا.\nأخاك: مفعول به منصوب بالألف.\nمحمدًا: معطوف منصوب بالفتحة.\n💡 الاتنين بيتفقوا في الحالة الإعرابية، لكن ممكن تختلف العلامة.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 20: العطف على المثنى</b>\n• حضر الطالبانِ والمعلمانِ. المعلمان: معطوف مرفوع بالألف.\n• رأيت الطالبينِ والمعلمينِ. المعلمين: معطوف منصوب بالياء.\n• سلمت على الطالبينِ والمعلمينِ. المعلمين: معطوف مجرور بالياء.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 21: العطف على الأسماء الخمسة</b>\n• حضر محمدٌ وأبوك. أبوك: معطوف مرفوع بالواو.\n• رأيت محمدًا وأباك. أباك: معطوف منصوب بالألف.\n• سلمت على محمدٍ وأبيك. أبيك: معطوف مجرور بالياء.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 22: العطف على الممنوع من الصرف</b>\n• حضر محمدٌ وأحمدُ. أحمد: معطوف مرفوع بالضمة.\n• رأيت محمدًا وأحمدَ. أحمد: معطوف منصوب بالفتحة.\n• سلمت على محمدٍ وأحمدَ. أحمد: معطوف مجرور بالفتحة نيابةً عن الكسرة؛ لأنه ممنوع من الصرف.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 23: العطف بين الأفعال</b>\nالعطف مش بيكون بين الأسماء بس، ممكن يكون بين الأفعال.\n• يقرأُ الطالبُ ويكتبُ. يكتب: فعل مضارع معطوف مرفوع بالضمة.\n• لن يهملَ الطالبُ ويقصّرَ. يقصّر: فعل مضارع معطوف منصوب بالفتحة.\n• لم يكتبْ الطالبُ ويقرأْ. يقرأ: فعل مضارع معطوف مجزوم بالسكون.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 24: العطف على فعل من الأفعال الخمسة</b>\n• الطلاب يكتبونَ ويقرؤونَ. يقرؤون: معطوف مرفوع بثبوت النون.\n• لن يهملوا ويقصّروا. يقصّروا: معطوف منصوب بحذف النون.\n• لم يهملوا ويقصّروا. يقصّروا: معطوف مجزوم بحذف النون.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 25: العطف على الضمائر</b>\nلو عطفت على ضمير رفع متصل أو مستتر، فالأصل أن تؤكده بضمير منفصل أو تفصل بينهما بفاصل.\n• حضرتُ أنا ومحمدٌ.\n• حضروا هم وأصدقاؤهم.\nولو عطفت على ضمير جر متصل، فالأصل في الاستعمال المدرسي إعادة حرف الجر.\n• سلمتُ عليه وعلى صديقه.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 26: العطف بين الجمل</b>\nممكن تعطف جملة على جملة.\n• حضر المعلمُ وبدأ الدرسُ.\n• اجتهد الطالبُ فنجحَ.\nالجملة المعطوفة تتبع الجملة المعطوف عليها في المحل الإعرابي إن كان لها محل.\nمثال: الطالبُ يقرأُ ويكتبُ.\nجملة يقرأ: في محل رفع خبر.\nجملة يكتب: في محل رفع معطوفة على جملة يقرأ.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 27: الفرق بين العطف والبدل</b>\n• حضر صديقك محمدٌ. محمد: بدل.\n• حضر صديقك وعليٌّ. علي: معطوف.\n💡 وجود حرف العطف بيفرق بين عطف النسق والبدل.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 28: الفرق بين العطف والنعت</b>\n• حضر الطالبُ المجتهدُ. المجتهد: نعت.\n• حضر الطالبُ والمعلمُ. المعلم: معطوف.\nالنعت بيصف الاسم اللي قبله.\nالعطف بيشرك المعطوف مع المعطوف عليه في الحكم، حسب معنى الحرف.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 29: مش كل واو تبقى واو عطف</b>\n• حضر محمدٌ وعليٌّ. الواو: حرف عطف.\n• سرتُ والنيلَ. الواو: واو المعية. النيل: مفعول معه منصوب.\n• جاء الطالبُ وهو يضحك. الواو: واو الحال.\n⚠️ لازم تفهم معنى الجملة قبل ما تعرب الواو.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 30: الفرق بين حتى العاطفة وحتى الجارة</b>\n• أكلتُ السمكةَ حتى رأسَها. حتى: حرف عطف. رأسها: معطوف منصوب.\n• سرتُ حتى الصباحِ. حتى: حرف جر. الصباح: اسم مجرور.\n• انتظرتُ حتى يعودَ أبي. حتى: حرف غاية ونصب، والفعل منصوب بأن مضمرة.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 31: الفرق بين لا العاطفة والنافية</b>\n• أحب الصدقَ لا الكذبَ. لا: حرف عطف. الكذب: معطوف منصوب.\n• لا يهملُ المجتهدُ. لا: حرف نفي. يهمل: فعل مضارع مرفوع.\n• لا تهملْ واجبك. لا: ناهية جازمة. تهمل: فعل مضارع مجزوم.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 32: الفرق بين بل العاطفة وبل الابتدائية</b>\n• حضر محمدٌ بل عليٌّ. بل: حرف عطف.\n• ما حضر محمدٌ بل حضر عليٌّ. بل: حرف ابتداء وإضراب؛ لأن بعدها جملة.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 33: العطف في أسئلة التصويب</b>\n❌ حضر محمدٌ وعليًّا. ✅ حضر محمدٌ وعليٌّ.\n❌ رأيت الطالبَ والمعلمونَ. ✅ رأيت الطالبَ والمعلمينَ.\n❌ سلمت على أخيك وأبوك. ✅ سلمت على أخيك وأبيك.\n❌ حضر أبوك ومحمدًا. ✅ حضر أبوك ومحمدٌ.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 34: العطف في أسئلة الاستخراج</b>\nلو السؤال قالك استخرج معطوفًا وبيّن علامة إعرابه:\n1️⃣ دور على حرف العطف.\n2️⃣ حدد المعطوف عليه.\n3️⃣ حدد المعطوف.\n4️⃣ اعرف الحالة الإعرابية.\n5️⃣ حدد علامة الإعراب حسب نوع الكلمة.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 35: نموذج إعراب كامل</b>\nحضر المعلمُ والطلابُ.\n• حضر: فعل ماضٍ مبني على الفتح.\n• المعلم: فاعل مرفوع بالضمة.\n• الواو: حرف عطف لا محل له من الإعراب.\n• الطلاب: معطوف مرفوع بالضمة.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 36: نموذج سؤال امتحان</b>\nما حضر محمدٌ لكن عليٌّ.\nالمطلوب: حدد حرف العطف ومعناه.\nالإجابة:\n• حرف العطف: لكن.\n• معناه: الاستدراك.\n• المعطوف: علي.\n• المعطوف عليه: محمد.\n\n━━━━━━━━━━━━━━━━━━\n🧠 الخلاصة الذهبية\n📌 حروف العطف 9: و – ف – ثم – أو – أم – بل – لا – لكن – حتى.\n📌 المعطوف يتبع المعطوف عليه في الإعراب.\n📌 المعطوف ممكن يكون اسمًا أو فعلًا أو جملة.\n📌 حرف العطف لا محل له من الإعراب.\n📌 اختلاف علامة الإعراب لا يمنع العطف.\n📌 مش كل حرف من حروف العطف بيكون عطف في كل استعمال.\n\n━━━━━━━━━━━━━━━━━━\n<b>💡 أهم تركية في الدرس:</b>\nمتحددش نوع الحرف من شكله بس، لكن افهم معناه وشروطه والسياق اللي جه فيه.\nومتعربش المعطوف قبل ما تعرف إعراب المعطوف عليه.\n\n━━━━━━━━━━━━━━━━━━\n📚 تركيات المواد | النحو' },
          { id: 'mamnoo', name: 'الممنوع من الصرف', body: '📚 تركيات المواد\n━━━━━━━━━━━━━━━━━━\n📖 المادة: اللغة العربية\n📌 الفرع: النحو\n🎯 الدرس: الممنوع من الصرف\n━━━━━━━━━━━━━━━━━━\n\n<b>🔥 تركية 1: يعني إيه ممنوع من الصرف؟</b>\nهو اسم لا يقبل التنوين، ويُجر بالفتحة بدلًا من الكسرة، بشرط ألا يكون مضافًا أو معرفًا بـ«ال».\n\nمثال:\n• جاء أحمدُ.\n• رأيت أحمدَ.\n• مررت بأحمدَ.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 2: علامات إعرابه</b>\n• الرفع بالضمة.\n• النصب بالفتحة.\n• الجر بالفتحة نيابةً عن الكسرة.\n\n⚠️ خد بالك: الممنوع من الصرف مش بيتجر بالفتحة في كل الحالات.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 3: الممنوع من الصرف لعلة واحدة</b>\nعندنا نوعان:\n1- ألف التأنيث.\n2- صيغة منتهى الجموع.\n\nألف التأنيث نوعان:\n• مقصورة: سلمى – حبلى – ذكرى.\n• ممدودة: صحراء – حمراء – حسناء.\n\nصيغة منتهى الجموع:\n• مساجد – مدارس – مصابيح – مفاتيح.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 4: ازاي تعرف صيغة منتهى الجموع؟</b>\nهي جمع تكسير بعد ألف تكسيره:\n• حرفان.\nأو\n• ثلاثة أحرف أوسطها ساكن.\n\nأمثلة:\nمساجد ← بعد الألف ج، د.\nمصابيح ← بعد الألف ب، ي، ح.\n\n⚠️ مش كل جمع تكسير ممنوع من الصرف.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 5: الممنوع من الصرف لعلتين</b>\nينقسم إلى قسمين:\n1- العلم الممنوع من الصرف.\n2- الصفة الممنوعة من الصرف.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 6: العلم الممنوع من الصرف</b>\nاحفظ الست حالات دول:\n• علم مؤنث: فاطمة – زينب.\n• علم أعجمي زائد على ثلاثة أحرف: إبراهيم – إسماعيل.\n• علم مركب تركيبًا مزجيًا غير مختوم بـ«ويه»: بعلبك.\n• علم على وزن الفعل: أحمد – يزيد.\n• علم مختوم بألف ونون زائدتين: عثمان – سليمان.\n• علم معدول: عُمَر.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 7: الصفة الممنوعة من الصرف</b>\nعندنا ثلاث حالات:\n1- صفة على وزن أفعل مؤنثها فعلاء. أحمر ← حمراء.\n2- صفة على وزن فعلان مؤنثها فعلى. عطشان ← عطشى.\n3- صفة معدولة. أُخَر – مثنى – ثلاث – رباع.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 8: خدعة دخول «ال»</b>\nلو الممنوع من الصرف دخلت عليه «ال» يُجر بالكسرة.\n• صليت في مساجدَ كثيرةٍ.\n• صليت في المساجدِ الكبيرةِ.\n\nمساجدَ: اسم مجرور بالفتحة.\nالمساجدِ: اسم مجرور بالكسرة.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 9: خدعة الإضافة</b>\nلو الممنوع من الصرف أصبح مضافًا، يُجر بالكسرة.\n• مررت بمدارسَ كثيرةٍ.\n• مررت بمدارسِ القريةِ.\n\nمدارسَ: مجرورة بالفتحة.\nمدارسِ: مجرورة بالكسرة لأنها مضافة.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 10: مش كل صفة على وزن أفعل ممنوعة</b>\nلازم تبص على المؤنث.\nأحمر ← حمراء. ✅ ممنوع.\nأعرج ← عرجاء. ✅ ممنوع.\nأرمل ← أرملة. ❌ مصروف.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 11: مش كل صفة على وزن فعلان ممنوعة</b>\nلازم يكون مؤنثها على وزن فعلى.\nعطشان ← عطشى. ✅ ممنوع.\nغضبان ← غضبى. ✅ ممنوع.\nندمان ← ندمانة. ❌ مصروف.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 12: العلم الأعجمي الثلاثي</b>\nالعلم الأعجمي الثلاثي ساكن الوسط يُصرف.\n• نوحٍ.\n• لوطٍ.\n\nلكن:\n• إبراهيمَ.\n• إسماعيلَ.\nممنوعان من الصرف للعلمية والعجمة.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 13: العلم المؤنث الثلاثي</b>\nلو كان العلم المؤنث ثلاثيًا ساكن الوسط، يجوز صرفه ومنعه من الصرف.\nمثال: هِنْد.\n• مررت بهندٍ. ✅\n• مررت بهندَ. ✅\nلكن فاطمة ممنوعة من الصرف.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 14: الفرق بين العلم والصفة</b>\nأحمد: علم ممنوع من الصرف للعلمية ووزن الفعل.\nأحمر: صفة ممنوعة من الصرف للوصفية ووزن أفعل.\n⚠️ متكتبش سبب المنع واحد في الكلمتين.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 15: خطوات الحل في الامتحان</b>\n1️⃣ حدد الكلمة المطلوبة.\n2️⃣ اعرف هل هي اسم علم ولا صفة ولا جمع.\n3️⃣ حدد سبب المنع من الصرف.\n4️⃣ تأكد من تحقق الشروط.\n5️⃣ حدد الموقع الإعرابي.\n6️⃣ شوف هل دخلت عليها «ال».\n7️⃣ شوف هل هي مضافة.\n8️⃣ حدد علامة الإعراب الصحيحة.\n\n━━━━━━━━━━━━━━━━━━\n🧠 الخلاصة الذهبية\nالممنوع من الصرف:\n• لا يقبل التنوين.\n• يُرفع بالضمة.\n• يُنصب بالفتحة.\n• يُجر بالفتحة.\n\nويُجر بالكسرة في حالتين:\n1- إذا دخلت عليه «ال».\n2- إذا كان مضافًا.\n\n━━━━━━━━━━━━━━━━━━\n<b>💡 أهم تركية في الدرس:</b>\nمتقولش إن الكلمة ممنوعة من الصرف لمجرد إن شكلها شبه كلمة ممنوعة.\nلازم تحدد سبب المنع وتتأكد من شروطه.\n\n━━━━━━━━━━━━━━━━━━\n📚 تركيات المواد | النحو' },
          { id: 'asmaa', name: 'الأسماء الخمسة', body: '📚 تركيات المواد\n━━━━━━━━━━━━━━━━━━\n📖 المادة: اللغة العربية\n📌 الفرع: النحو\n🎯 الدرس: الأسماء الخمسة\n━━━━━━━━━━━━━━━━━━\n\n<b>🔥 تركية 1: احفظ الأسماء الخمسة</b>\n━━━━━━━━━━━━━━━━━━\n\nأب – أخ – حم – فو – ذو.\n\n• حم: قريب الزوج أو الزوجة.\n• فو: بمعنى الفم.\n• ذو: بمعنى صاحب.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 2: علامات الإعراب</b>\n━━━━━━━━━━━━━━━━━━\n\n• الرفع بالواو.\n• النصب بالألف.\n• الجر بالياء.\n\nأمثلة:\nجاء أبوك. ← مرفوع بالواو.\nرأيت أباك. ← منصوب بالألف.\nمررت بأبيك. ← مجرور بالياء.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 3: شروط الإعراب بالحروف</b>\n━━━━━━━━━━━━━━━━━━\n\n1. أن تكون مفردة.\n2. أن تكون مكبرة (غير مصغرة).\n3. أن تكون مضافة.\n4. أن تضاف إلى غير ياء المتكلم.\n\nويشترط في «فو» حذف الميم، وفي «ذو» أن تكون بمعنى صاحب.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 4: خد بالك من الميم</b>\n━━━━━━━━━━━━━━━━━━\n\nلو كلمة «فو» رجعت فيها الميم وبقت «فم»، بتتعرب بالحركات الأصلية.\n\n• فمُك نظيف.\n• نظفت فمَك.\n• اهتم بنظافة فمِك.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 5: ذو مش دايمًا من الأسماء الخمسة</b>\n━━━━━━━━━━━━━━━━━━\n\nلازم تكون بمعنى صاحب.\n\n• محمد ذو خُلُق.\nأي: محمد صاحب خُلُق.\n\nأما لو «ذو» اسم موصول بمعنى الذي، فليست من الأسماء الخمسة.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 6: ياء المتكلم</b>\n━━━━━━━━━━━━━━━━━━\n\nلو الاسم اتضاف لياء المتكلم، بيتعرب بحركات مقدرة.\n\n• أبي رجل كريم.\n• احترمت أبي.\n• سلمت على أبي.\n\nعلامات الإعراب مقدرة، وليست حروفًا.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 7: لو الاسم مش مضاف</b>\n━━━━━━━━━━━━━━━━━━\n\nيتعرب بالحركات الأصلية.\n\n• هذا أبٌ.\n• رأيت أبًا.\n• مررت بأبٍ.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 8: لو الاسم مثنى أو جمع</b>\n━━━━━━━━━━━━━━━━━━\n\nلا يُعرب إعراب الأسماء الخمسة.\n\n• جاء أبوان. ← فاعل مرفوع بالألف لأنه مثنى.\n• جاء آباءٌ. ← فاعل مرفوع بالضمة لأنه جمع تكسير.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 9: الفرق بين الواو الأصلية وواو الإعراب</b>\n━━━━━━━━━━━━━━━━━━\n\n• جاء أبوك.\nأبوك: فاعل مرفوع بالواو لأنه من الأسماء الخمسة.\n\n• جاء أبوك مسرعًا.\nأبوك: فاعل مرفوع بالواو.\nمسرعًا: حال منصوب بالفتحة.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 10: الإضافة مش لازم تكون ضمير</b>\n━━━━━━━━━━━━━━━━━━\n\nممكن الاسم يتضاف لاسم ظاهر أو ضمير.\n\n• جاء أبو محمدٍ.\n• جاء أبوك.\n\nالاتنين مرفوعين بالواو.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 11: الأسماء الخمسة ممكن تيجي في أي موقع إعرابي</b>\n━━━━━━━━━━━━━━━━━━\n\n• أبوك مجتهد. ← مبتدأ مرفوع بالواو.\n• كان أبوك مجتهدًا. ← اسم كان مرفوع بالواو.\n• إن أباك مجتهدٌ. ← اسم إن منصوب بالألف.\n• احترمت أباك. ← مفعول به منصوب بالألف.\n• سلمت على أبيك. ← اسم مجرور بالياء.\n\n━━━━━━━━━━━━━━━━━━\n<b>🔥 تركية 12: متخليش وجود الألف أو الواو أو الياء يخدعك</b>\n━━━━━━━━━━━━━━━━━━\n\nلازم تحدد الموقع الإعرابي وتتأكد من تحقق الشروط الأول.\n\n• إن أخاك متفوقٌ.\nأخاك: اسم إن منصوب بالألف.\n\n• إن أخيك متفوقٌ.\nغلط، والصواب: «إن أخاك متفوقٌ».\n\n━━━━━━━━━━━━━━━━━━\n🧠 الخلاصة اللي لازم تثبت في دماغك\n━━━━━━━━━━━━━━━━━━\n\nالأسماء الخمسة:\nأب – أخ – حم – فو – ذو.\n\nشروطها:\n• مفردة.\n• مكبرة.\n• مضافة.\n• مضافة لغير ياء المتكلم.\n• فو بدون ميم.\n• ذو بمعنى صاحب.\n\nعلاماتها:\n• رفع = واو.\n• نصب = ألف.\n• جر = ياء.\n\n💡 قبل ما تعرب أي اسم من الأسماء الخمسة، اسأل نفسك:\nهل الاسم حقق كل الشروط؟\n\nلو حققها، أعربه بالحروف.\nلو فقد شرطًا، شوف طريقة إعرابه حسب حالته.\n\n━━━━━━━━━━━━━━━━━━\n📚 تركيات المواد | النحو' },
      ] },
      { id: 'balagha', name: 'البلاغة', lessons: [] },
      { id: 'nosos', name: 'النصوص', lessons: [
          { id: 'nosos', name: 'تريكات النصوص', body: 'اقرأ الأسئلة الأول. فيه أداة تشبيه يبقى تشبيه، والأداة اتشالت يبقى استعارة (تصريحية لو اللفظ للمشبه بيه، مكنية لو للمشبه). صفة وسكتت عن الموصوف يبقى كناية. جناس (لفظين شبه بعض ومعناهم مختلف)، طباق (متضادتين)، سجع (أواخر الجمل على حرف واحد). الأسلوب خبري أو إنشائي، وأغراض الخروج للإنشاء: تأكيد، تشويق، تحذير، تقرير، حسرة. الإجابة عن الصورة لازم: الصورة بالحرف + نوعها + أثرها. العاطفة تدعمها بكلمة من النص. أي سؤال «استخرج» انقل حرفيًا.' },
      ] },
      { id: 'tabeer', name: 'التعبير', lessons: [] },
      { id: 'imlaa', name: 'الإملاء', lessons: [] },
      { id: 'qissa', name: 'القصة', lessons: [] },
  ] },
  { id: 'hist', name: 'التاريخ', emoji: '🏛', lessons: [
      { id: 'hist1', name: 'تريكات التاريخ', body: 'كل تاريخ بحدث واحد. كل حدث = سبب + نتيجة. اذكر / اشرح / حلّل مش نفس الحاجة. الترتيب الزمني ابدأ بالأقدم. كل شخصية بحدث واحد. جدول: التاريخ / الحدث / السبب / النتيجة.' },
  ] },
  { id: 'en', name: 'الإنجليزي', emoji: '🔤', lessons: [
      { id: 'en1', name: 'تريكات الإنجليزي', body: 'اقرأ الجملة كاملة قبل الاختيار. الزمن من العلامة (yesterday, now, since, by the time). حروف الجر في جمل. Reading: الأسئلة الأول ودوّر على نفس الكلمة في النص. معنى الكلمة من السياق. Writing: مقدمة + فكرتين + خاتمة والربط أهم. لو اتنين شكلهم صح دور على الغلطة الصغيرة.' },
  ] },
  { id: 'phy', name: 'الفيزياء', emoji: '⚛️', lessons: [
      { id: 'phy1', name: 'تريكات الفيزياء', body: 'القانون قبل الأرقام ثم تحويل الوحدات ثم التعويض. حوّل الوحدات على طول (سم لمتر، جم لكجم). ارسم الشكل وحدد المعطيات والمطلوب. اختار معادلة الحركة بالمعطى الغائب. ارسم القوى وخد اتجاه الحركة موجب والوزن = mg. لو فيه سرعة أو ارتفاع ومفيش زمن استخدم الطاقة. توالي تيار واحد، توازي جهد واحد. راجع الوحدة بعد الناتج.' },
  ] },
];

const trickSubject = (id) => TRICKS.find((s) => s.id === id) || null;
const trickSection = (sub, id) => ((sub && sub.sections) || []).find((x) => x.id === id) || null;
const lessonsOf = (sub, secId) => {
  if (!sub) return [];
  if (!sub.sections) return sub.lessons || [];
  const sec = trickSection(sub, secId);
  return (sec && sec.lessons) || [];
};

function tricksMenu() {
  const rows = TRICKS.map((s) => wide(s.emoji + ' ' + s.name, 'TRK:s:' + s.id));
  rows.push(back('home', '⬅️ رجوع للبداية'));
  return { text: '<b>🧠 تريكات المواد</b>\n\n<blockquote>اختار المادة، وجوّاها الأقسام والدروس.</blockquote>', markup: kb(rows) };
}

function tricksSubjectScreen(id) {
  const sub = trickSubject(id);
  if (!sub) return tricksMenu();
  const rows = [];
  if (sub.sections) {
    sub.sections.forEach((sec) => {
      const n = (sec.lessons || []).length;
      rows.push(wide(sec.name + (n ? ' · ' + n : ''), 'TRK:x:' + sub.id + ':' + sec.id));
    });
  } else {
    (sub.lessons || []).forEach((l, i) => rows.push(wide((i + 1) + '. ' + l.name, 'TRK:l:' + sub.id + ':main:' + l.id)));
  }
  rows.push(back('TRK', '⬅️ المواد'));
  rows.push(back('home', '⬅️ رجوع للبداية'));
  return { text: '<b>' + sub.emoji + ' تريكات ' + sub.name + '</b>\n\nاختار:', markup: kb(rows) };
}

function tricksSectionScreen(sid, secId) {
  const sub = trickSubject(sid);
  const sec = trickSection(sub, secId);
  if (!sub || !sec) return tricksSubjectScreen(sid);
  const rows = (sec.lessons || []).map((l, i) => wide((i + 1) + '. ' + l.name, 'TRK:l:' + sub.id + ':' + sec.id + ':' + l.id));
  rows.push(back('TRK:s:' + sub.id, '⬅️ ' + sub.name));
  rows.push(back('home', '⬅️ رجوع للبداية'));
  const head = '<b>' + sec.name + '</b>\n<i>تريكات ' + sub.name + '</i>\n\n';
  if (!rows.length || !(sec.lessons || []).length) {
    return { text: head + 'المحتوى هيجي قريب', markup: kb(rows) };
  }
  return { text: head + 'اختار الدرس:', markup: kb(rows) };
}

function trickBlocks(body) {
  const blocks = [];
  let cur = [];
  let started = false;
  String(body).split('\n').forEach((ln) => {
    const t = ln.trim();
    const isTrick = /^(<b>)?\s*🔥?\s*تركية\s*\d/.test(t);
    if (isTrick && started) { blocks.push(cur.join('\n')); cur = [ln]; }
    else { cur.push(ln); if (isTrick) started = true; }
  });
  if (cur.length) blocks.push(cur.join('\n'));
  return blocks;
}

function splitLongText(text, limit) {
  const parts = [];
  let cur = '';
  text.split('\n').forEach((line) => {
    if (cur && (cur + '\n' + line).length > limit) { parts.push(cur); cur = line; }
    else { cur = cur ? cur + '\n' + line : line; }
  });
  if (cur) parts.push(cur);
  return parts;
}

function isTrickBlock(b) {
  return /^(<b>)?\s*🔥?\s*تركية\s*\d/.test(String(b).trim());
}

function trickPages(body) {
  if (body.length <= 4070) return [body];
  const blocks = trickBlocks(body);
  const total = body.length;
  const n = Math.max(2, Math.ceil(total / 3800));
  /* أولوية: تقسيم بعدد التركيات بالتساوي لو كل صفحة بتفضل جوه الحد */
  const tricks = blocks.filter(isTrickBlock).length;
  if (tricks >= n) {
    const per = Math.ceil(tricks / n);
    const byCount = [];
    let cur = '';
    let seen = 0;
    blocks.forEach((b) => {
      if (isTrickBlock(b) && seen >= per && cur) { byCount.push(cur); cur = b; seen = 0; }
      else { cur = cur ? cur + '\n' + b : b; }
      if (isTrickBlock(b)) seen += 1;
    });
    if (cur) byCount.push(cur);
    if (byCount.every((pg) => pg.length <= 4070)) return byCount;
  }
  /* وإلا: تقسيم متوازن بالحروف عند حدود التركيات */
  const pages = [];
  let cur = '';
  let used = 0;
  let left = n;
  blocks.forEach((b) => {
    const share = (total - used) / Math.max(left, 1);
    if (cur && left > 1 && (cur.length + 1 + b.length) > share) {
      pages.push(cur);
      used += cur.length + 1;
      left -= 1;
      cur = b;
    } else {
      cur = cur ? cur + '\n' + b : b;
    }
  });
  if (cur) pages.push(cur);
  const out = [];
  pages.forEach((pg) => {
    if (pg.length <= 4070) out.push(pg);
    else splitLongText(pg, 3800).forEach((x) => out.push(x));
  });
  return out;
}

function tricksLessonScreen(sid, secId, lid, page) {
  const sub = trickSubject(sid);
  if (!sub) return tricksMenu();
  const list = lessonsOf(sub, secId);
  const idx = list.findIndex((l) => l.id === lid);
  if (idx < 0) return sub.sections ? tricksSectionScreen(sid, secId) : tricksSubjectScreen(sid);
  const l = list[idx];
  const pages = trickPages(l.body);
  const pi = Math.min(Math.max(Number(page) || 0, 0), pages.length - 1);
  const base = 'TRK:l:' + sid + ':' + secId + ':' + lid;
  const rows = [];
  const nav = [];
  if (pi > 0) nav.push({ text: '⬅️ اللي قبله (' + pi + '/' + pages.length + ')', callback_data: base + ':' + (pi - 1) });
  if (pi < pages.length - 1) nav.push({ text: 'اللي بعده (' + (pi + 2) + '/' + pages.length + ') ➡️', callback_data: base + ':' + (pi + 1) });
  if (nav.length) rows.push(nav);
  rows.push(back(sub.sections ? 'TRK:x:' + sid + ':' + secId : 'TRK:s:' + sid, '⬅️ دروس ' + (sub.sections ? (trickSection(sub, secId) || {}).name : sub.name)));
  rows.push(back('home', '⬅️ رجوع للبداية'));
  return { text: pages[pi], markup: kb(rows) };
}

/* ── 📖 ازاي تذاكر ─────────────────────────────────────────────────── */
const HOW_PAGES = [
  { id: 'ar', title: 'اللغة العربية', body: '1- اقرأ عنوان الدرس واعرف هتتعلم إيه.\n2- اسمع شرح المدرس بتركيز.\n3- اكتب القواعد والملاحظات المهمة.\n4- افهم القاعدة واستخداماتها.\n5- حلل أمثلة الكتاب وافهمها.\n6- حل أسئلة بسيطة بنفسك.\n7- اتدرج في حل الأسئلة من السهل للصعب.\n8- سجل أخطاءك واعرف سبب كل غلطة.\n9- اقفل الكتاب واشرح القاعدة بصوتك.\n10- راجع الدرس بعد يوم، وبعد 3 أيام، وبعد أسبوع.' },
  { id: 'hist', title: 'التاريخ', body: '1- اقرأ عنوان الدرس وأهم الأحداث.\n2- افهم القصة التاريخية بدل الحفظ الصم.\n3- رتب الأحداث ترتيبًا زمنيًا.\n4- افهم أسباب كل حدث.\n5- اعرف النتائج المترتبة على كل حدث.\n6- اربط الشخصيات بأعمالها وإنجازاتها.\n7- اعمل خريطة ذهنية تربط الأحداث ببعضها.\n8- اقفل الكتاب واحكي الدرس بأسلوبك.\n9- حل أسئلة اختيار من متعدد وأسئلة مقالية.\n10- راجع التواريخ والأسباب والنتائج وأخطاءك.' },
  { id: 'en', title: 'اللغة الإنجليزية', body: '1- احفظ الكلمات الجديدة ومعانيها.\n2- اتعلم النطق الصحيح للكلمات.\n3- اتدرب على كتابة الكلمات (Spelling).\n4- افهم القواعد واستخداماتها (Grammar).\n5- كوّن جمل من عندك.\n6- اتدرب على فهم القطع (Reading).\n7- اتدرب على الترجمة في الاتجاهين.\n8- ذاكر الرواية وافهم الأحداث والشخصيات.\n9- حل أسئلة متنوعة على الوحدة.\n10- راجع الكلمات والقواعد اللي بتغلط فيها باستمرار.' },
  { id: 'phy', title: 'الفيزياء', body: '1- اعرف موضوع الدرس والظاهرة الفيزيائية.\n2- افهم المفهوم الفيزيائي قبل حفظ القانون.\n3- افهم التجارب ونتائجها والعوامل المؤثرة فيها.\n4- افهم أصل القانون واشتقاقه.\n5- اعرف معنى كل رمز ووحدة قياسه.\n6- افهم العلاقات الطردية والعكسية والرسوم البيانية.\n7- حلل الأمثلة المحلولة وافهم خطوات الحل.\n8- حل مسائل بنفسك من السهل للصعب.\n9- اعمل دفتر أخطاء وسجل المسائل اللي وقفت معاك.\n10- حل مسائل شاملة تربط الدرس بالدروس السابقة.' },
  { id: 'all', title: 'طريقة المذاكرة لكل المواد', body: 'نظام المراجعة لكل المواد\n- بعد انتهاء الدرس: تسميع سريع.\n- بعد يوم: مراجعة وحل.\n- بعد 3 أيام: اختبار قصير.\n- بعد أسبوع: مراجعة شاملة.\n- بعد شهر: اختبار تراكمي.\n\nأهم حاجة في كل مادة\n- العربي: الفهم والتطبيق.\n- التاريخ: الربط والتسلسل.\n- الإنجليزي: الممارسة المستمرة.\n- الفيزياء: الفهم وحل المسائل.\n\nالقاعدة الذهبية:\nمتعتبرش إنك خلصت الدرس لمجرد إنك سمعت الشرح، لازم تقدر تشرحه وتحل عليه من غير مساعدة.' }
];

function howScreen() {
  const rows = HOW_PAGES.map((p, i) => wide((i + 1) + '. ' + p.title, 'HOW:' + p.id));
  rows.push(back('home', '⬅️ رجوع للبداية'));
  return {
    text: '<b>📖 ازاي تذاكر</b>\n\n<blockquote>إزاي تذاكر كل مادة في تانية بكالوريا؟</blockquote>\nاختار المادة:',
    markup: kb(rows),
  };
}

function howPage(id) {
  const idx = HOW_PAGES.findIndex((p) => p.id === id);
  if (idx < 0) return howScreen();
  const p = HOW_PAGES[idx];
  const rows = [];
  const nav = [];
  if (idx > 0) nav.push({ text: '⬅️ اللي قبله', callback_data: 'HOW:' + HOW_PAGES[idx - 1].id });
  if (idx < HOW_PAGES.length - 1) nav.push({ text: 'اللي بعده ➡️', callback_data: 'HOW:' + HOW_PAGES[idx + 1].id });
  if (nav.length) rows.push(nav);
  rows.push(back('HOW', '📖 كل المواد'));
  rows.push(back('home', '⬅️ رجوع للبداية'));
  return { text: '<b>' + p.title + '</b>\n\n' + p.body, markup: kb(rows) };
}

/* ── 📚 بنك الأسئلة الشامل — عربي (ترم أول) ───────────────────────── */
const QB_PDF = path.join(__dirname, '..', 'files', 'bank-arabic-t1.pdf');
const QB_TITLE = 'بنك الأسئلة الشامل — عربي';
const QB_LABEL = '📚 بنك الأسئلة الشامل — عربي';
const isArabicSubject = (name) => /عرب/.test(String(name || ''));

function qbScreen() {
  const rows = [wide('📥 ابعت الملف PDF', 'QB:send')];
  rows.push(back('EXAMS', '⬅️ الامتحانات'));
  rows.push(back('home', '⬅️ رجوع للبداية'));
  const text = '<b>📚 ' + QB_TITLE + '</b>\n\n'
    + '<blockquote>الترم الأول كله: <b>٤٢٠ سؤال</b> — ٢٨٠ اختياري و١٤٠ مقالي، وكل الإجابات مشروحة في آخر الملف.</blockquote>\n'
    + '<blockquote>📄 ٩٥ صفحة — نزّله وذاكر منه، وسيب الإجابات تتأكد بيها بعد ما تحل.</blockquote>';
  return { text, markup: kb(rows) };
}

async function deliverQb(chatId) {
  const caption = '<b>📚 ' + QB_TITLE + '</b>\nالترم الأول · ٤٢٠ سؤال بإجاباتهم المشروحة · ٩٥ صفحة';
  try {
    await sendDocument(chatId, QB_PDF, caption);
    console.log('[qb] sent to ' + chatId);
  } catch (e) {
    if (e && e.code === 'TOO_BIG') {
      return apiCall('sendMessage', { chat_id: chatId, text: 'الملف أكبر من حد تيليجرام — هتلاقيه في مكتبة المنصة: ' + SITE });
    }
    console.error('[qb] send failed', e && e.message);
    return apiCall('sendMessage', { chat_id: chatId, text: 'مش قادر أبعت الملف دلوقتي، جرّب تاني بعد شوية.' });
  }
}

/* ── ⏱ جلسات المذاكرة (بومودورو) ──────────────────────────────────── */
const STUDY_OPTS = [25, 50];
const studyTimers = new Map(); /* chatId -> timeout */

function ensureStudyTable() {
  db.exec('CREATE TABLE IF NOT EXISTS tg_study (id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, minutes INTEGER NOT NULL, started_at TEXT NOT NULL, ends_at TEXT NOT NULL, done INTEGER DEFAULT 0)');
}

const arNum = (n) => String(Number(n) || 0);
function arDuration(totalMinutes) {
  const m = Math.max(0, Math.round(Number(totalMinutes) || 0));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return `${r} دقيقة`;
  return `${h} ساعة` + (r ? ` و${r} دقيقة` : '');
}

function studyStats(chatId) {
  const row = db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(minutes),0) AS mins FROM tg_study WHERE chat_id = ? AND done = 1").get(Number(chatId)) || { n: 0, mins: 0 };
  const last = db.prepare('SELECT minutes, ends_at FROM tg_study WHERE chat_id = ? AND done = 1 ORDER BY id DESC LIMIT 1').get(Number(chatId));
  return { count: Number(row.n || 0), minutes: Number(row.mins || 0), last };
}

function studyMenu(chatId) {
  const st = studyStats(chatId);
  const stats = st.count
    ? `<blockquote>📊 جلساتك: <b>${arNum(st.count)}</b> · مجموع الوقت: <b>${arDuration(st.minutes)}</b></blockquote>`
    : '<blockquote>📊 لسه مفيش جلسات — أول واحدة بتبدأ من هنا.</blockquote>';
  const rows = STUDY_OPTS.map((m) => wide(`⏱ ${arNum(m)} دقيقة`, `ST:s:${m}`));
  rows.push(back('home', '⬅️ رجوع للبداية'));
  const text = '⏱ <b>جلسة مذاكرة</b>\n\n'
    + stats
    + '<blockquote>اختار مدة الجلسة، وأنا هبعتلك رسالة أول ما الوقت يخلص.</blockquote>';
  return { text, markup: kb(rows) };
}

function clearStudyTimer(chatId) {
  const t = studyTimers.get(chatId);
  if (t) { clearTimeout(t); studyTimers.delete(chatId); }
}

function scheduleStudy(chatId, id, minutes, endsAt) {
  clearStudyTimer(chatId);
  const left = Math.max(0, Date.parse(endsAt) - Date.now());
  if (left > 2147000000) return;
  const t = setTimeout(() => { finishStudy(chatId, id, minutes, false).catch(() => {}); }, left + 300);
  studyTimers.set(chatId, t);
}

async function startStudy(chatId, minutes) {
  const mins = STUDY_OPTS.includes(Number(minutes)) ? Number(minutes) : 25;
  ensureStudyTable();
  const running = db.prepare('SELECT id, minutes, ends_at FROM tg_study WHERE chat_id = ? AND done = 0 ORDER BY id DESC LIMIT 1').get(Number(chatId));
  if (running) {
    const left = Math.max(0, Math.round((Date.parse(running.ends_at) - Date.now()) / 60000));
    await apiCall('sendMessage', {
      chat_id: chatId, parse_mode: 'HTML',
      text: `عندك جلسة شغالة بالفعل ⏱\n<blockquote>فاضل لها <b>${arNum(left)}</b> دقيقة من أصل ${arNum(running.minutes)}.</blockquote>`,
      reply_markup: kb([[{ text: '❌ إلغاء الجلسة', callback_data: `ST:c:${running.id}` }], wide('⬅️ البداية', 'home')]),
    });
    return;
  }
  const startedAt = new Date().toISOString();
  const endsAt = new Date(Date.now() + mins * 60000).toISOString();
  const info = db.prepare('INSERT INTO tg_study(chat_id, minutes, started_at, ends_at, done) VALUES(?,?,?,?,0)').run(Number(chatId), mins, startedAt, endsAt);
  const id = Number(info.lastInsertRowid);
  scheduleStudy(chatId, id, mins, endsAt);
  const st = studyStats(chatId);
  await apiCall('sendMessage', {
    chat_id: chatId, parse_mode: 'HTML',
    text: `⏱ <b>بدأت جلسة ${arNum(mins)} دقيقة</b>\n\n`
      + `<blockquote>سيب الموبايل بعيد وركّز 🤍\nهبعتلك رسالة أول ما الوقت يخلص (${arNum(mins)} دقيقة من دلوقتي).</blockquote>`
      + (st.count ? `\n<i>دي الجلسة رقم ${arNum(st.count + 1)} في رحلتك.</i>` : ''),
    reply_markup: kb([[{ text: '❌ إلغاء الجلسة', callback_data: `ST:c:${id}` }]]),
  });
}

async function finishStudy(chatId, id, minutes, cancelled) {
  ensureStudyTable();
  const row = db.prepare('SELECT id, minutes, done FROM tg_study WHERE id = ?').get(Number(id));
  if (!row || Number(row.done) !== 0) return;
  db.prepare('UPDATE tg_study SET done = ? WHERE id = ?').run(cancelled ? -1 : 1, Number(id));
  clearStudyTimer(chatId);
  if (cancelled) {
    await apiCall('sendMessage', { chat_id: chatId, parse_mode: 'HTML', text: '❌ <b>اتلغت الجلسة</b>\n\nمفيش مشكلة — نبدأ واحدة تانية وقت ما تحب.', reply_markup: kb([wide('⏱ جلسة جديدة', 'ST:menu'), back('home', '⬅️ البداية')]) });
    return;
  }
  const st = studyStats(chatId);
  await apiCall('sendMessage', {
    chat_id: chatId, parse_mode: 'HTML',
    text: `🎉 <b>خلصت جلسة ${arNum(row.minutes)} دقيقة</b>\n\n`
      + `<blockquote>✅ جلسة رقم <b>${arNum(st.count)}</b> في رحلتك\n📚 مجموع مذاكرتك: <b>${arDuration(st.minutes)}</b></blockquote>\n`
      + '<i>خد ٥ دقايق راحة، اشرب ميّة، وارجع تاني 🤍</i>',
    reply_markup: kb([wide(`⏱ جلسة ${arNum(row.minutes)} تانية`, `ST:s:${row.minutes}`), wide('📊 جلساتي', 'ST:stats'), back('home', '⬅️ البداية')]),
  });
}

/* بعد أي restart: نكمّل الجلسات اللي كانت شغالة */
async function resumeStudy() {
  try {
    ensureStudyTable();
    const rows = db.prepare('SELECT id, chat_id, minutes, ends_at FROM tg_study WHERE done = 0').all() || [];
    for (const r of rows) {
      if (Date.parse(r.ends_at) <= Date.now()) await finishStudy(r.chat_id, r.id, r.minutes, false).catch(() => {});
      else scheduleStudy(r.chat_id, r.id, r.minutes, r.ends_at);
    }
    if (rows.length) console.log('[tg] study sessions resumed: ' + rows.length);
  } catch (e) { console.error('[tg] study resume', e && e.message); }
}

/* ── 🎮 لعبة الأسئلة (كويز سريع من بنك أسئلة المنصة) ──────────────── */
const GAME_N = 10;
const GAME_MS = 20 * 1000;
const GAME_POINTS = 10;
const gameSessions = new Map(); /* chatId -> session */

function gamePool(subjectSlug) {
  const pool = [];
  examsMap().forEach((ex) => {
    if (!ex || !ex.slug) return;
    const sub = ex.subjectSlug || 'other';
    if (subjectSlug && subjectSlug !== '*' && sub !== subjectSlug) return;
    (ex.questions || []).forEach((q) => {
      if (q.type !== 'mcq' || !q.answer || !q.stem) return;
      if (!Array.isArray(q.options) || q.options.length < 2) return;
      pool.push({
        id: q.id, stem: q.stem, options: q.options, answer: q.answer,
        explanation: q.explanation || '', marks: Number(q.marks || 1), subject: sub,
      });
    });
  });
  return pool;
}

function shuffle(list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

function gameSubjects() {
  const names = new Map(examsSubjects().map((x) => [x.slug, x.name]));
  const map = new Map();
  gamePool('*').forEach((q) => {
    const cur = map.get(q.subject) || { slug: q.subject, name: names.get(q.subject) || q.subject, count: 0 };
    cur.count += 1;
    map.set(q.subject, cur);
  });
  return [...map.values()].sort((a, b) => b.count - a.count);
}

function gameMenu() {
  const rows = gameSubjects().map((s) => wide(`🎮 ${s.name} · ${s.count} سؤال`, `GAME:s:${s.slug}`));
  rows.push(wide('🎲 عشوائي من كل المواد', 'GAME:s:*'));
  rows.push(back('home', '⬅️ رجوع للبداية'));
  const text = '🎮 <b>ذاكر والعب</b>\n\n'
    + '<blockquote>١٠ أسئلة اختيار من متعدد من بنك أسئلة المنصة.\n⏱ ٢٠ ثانية للسؤال\n🏆 ١٠ نقاط للسؤال + بونص ستريك\n🔥 جاوب ورا بعضه وكبّر الستريك</blockquote>\n'
    + 'اختار المادة:';
  return { text, markup: kb(rows) };
}

function clearGameTimers(sess) {
  if (sess.timer) { clearTimeout(sess.timer); sess.timer = null; }
  if (sess.timer2) { clearTimeout(sess.timer2); sess.timer2 = null; }
}

function gameQuestionText(sess, hurry) {
  const q = sess.qs[sess.i];
  const head = sess.feedback ? sess.feedback + '\n\n' : '';
  const scoreLine = `🏆 نقاطك: <b>${sess.score}</b>` + (sess.streak > 1 ? ` · 🔥 ستريك ${sess.streak}` : '');
  return head
    + `<b>سؤال ${sess.i + 1} من ${sess.qs.length}</b> · ${hurry ? '⏱ باقي ١٠ ثواني' : '⏱ ٢٠ ثانية'}\n`
    + scoreLine + '\n\n'
    + `<blockquote>${esc(q.stem)}</blockquote>\n`
    + q.options.map((o) => `<b>${esc(o.key)}</b>) ${esc(o.text)}`).join('\n');
}

function gameMarkup(sess) {
  const q = sess.qs[sess.i];
  const rows = q.options.map((o) => wide(`${o.key}) ${trim(o.text, 40)}`, `GAME:a:${sess.token}:${sess.i}:${o.key}`));
  rows.push([{ text: '🚪 خروج من اللعبة', callback_data: `GAME:x:${sess.token}` }]);
  return kb(rows);
}

async function gameRender(chatId, sess, editId) {
  sess.answered = false;
  const text = gameQuestionText(sess, false);
  const markup = gameMarkup(sess);
  let mid = editId || sess.messageId || null;
  if (mid) {
    try {
      await apiCall('editMessageText', { chat_id: chatId, message_id: mid, text, parse_mode: 'HTML', reply_markup: markup });
    } catch (e) { mid = null; }
  }
  if (!mid) {
    const sent = await apiCall('sendMessage', { chat_id: chatId, text, parse_mode: 'HTML', reply_markup: markup });
    mid = sent && sent.message_id;
  }
  sess.messageId = mid;
  const idx = sess.i;
  clearGameTimers(sess);
  sess.deadline = Date.now() + GAME_MS;
  sess.timer = setTimeout(() => { gameTimeout(chatId, sess.token).catch(() => {}); }, GAME_MS + 200);
  sess.timer2 = setTimeout(() => {
    const cur = gameSessions.get(chatId);
    if (!cur || cur.token !== sess.token || cur.answered || cur.i !== idx || !cur.messageId) return;
    apiCall('editMessageText', { chat_id: chatId, message_id: cur.messageId, text: gameQuestionText(cur, true), parse_mode: 'HTML', reply_markup: gameMarkup(cur) }).catch(() => {});
  }, Math.floor(GAME_MS / 2));
}

async function gameStart(chatId, subjectSlug, messageId) {
  const pool = gamePool(subjectSlug);
  if (pool.length < 4) {
    await apiCall('sendMessage', { chat_id: chatId, text: 'الأسئلة في الجزء ده لسه مش كفاية — جرّب مادة تانية أو «عشوائي من كل المواد».' });
    return;
  }
  const old = gameSessions.get(chatId);
  if (old) clearGameTimers(old);
  const sess = {
    token: Math.random().toString(16).slice(2, 8),
    subject: subjectSlug || '*',
    qs: shuffle(pool).slice(0, Math.min(GAME_N, pool.length)),
    i: 0, score: 0, streak: 0, best: 0, correct: 0, wrong: [],
    answered: false, feedback: '', messageId: messageId || null, timer: null, timer2: null, deadline: 0,
  };
  gameSessions.set(chatId, sess);
  await gameRender(chatId, sess, messageId || null);
}

async function gameTimeout(chatId, token) {
  const sess = gameSessions.get(chatId);
  if (!sess || sess.token !== token || sess.answered) return;
  sess.answered = true;
  clearGameTimers(sess);
  const q = sess.qs[sess.i];
  sess.streak = 0;
  sess.wrong.push({ q, picked: null });
  sess.feedback = `⏱ <b>خلص الوقت</b> — الإجابة الصح: <b>${esc(q.answer)}</b>`;
  sess.i += 1;
  if (sess.i >= sess.qs.length) return gameFinish(chatId, sess);
  return gameRender(chatId, sess);
}

async function gameAnswer(chatId, token, idx, key) {
  const sess = gameSessions.get(chatId);
  if (!sess || sess.token !== token || sess.answered) return;
  if (Number(idx) !== sess.i) return;
  if (sess.deadline && Date.now() > sess.deadline + 600) return gameTimeout(chatId, token);
  sess.answered = true;
  clearGameTimers(sess);
  const q = sess.qs[sess.i];
  if (String(q.answer) === String(key)) {
    sess.streak += 1;
    sess.best = Math.max(sess.best, sess.streak);
    sess.correct += 1;
    const gain = GAME_POINTS + Math.min(sess.streak - 1, 5) * 2;
    sess.score += gain;
    sess.feedback = `✅ <b>صح</b> +${gain}` + (sess.streak > 1 ? ` · 🔥 ستريك ${sess.streak}` : '');
  } else {
    sess.streak = 0;
    sess.wrong.push({ q, picked: key });
    sess.feedback = `❌ <b>غلط</b> — الصح: <b>${esc(q.answer)}</b>`;
  }
  sess.i += 1;
  if (sess.i >= sess.qs.length) return gameFinish(chatId, sess);
  return gameRender(chatId, sess);
}

async function gameFinish(chatId, sess) {
  clearGameTimers(sess);
  gameSessions.delete(chatId);
  const total = sess.qs.length;
  const pct = Math.round((sess.correct / total) * 100);
  const verdict = pct >= 90 ? '🔥 مستوى عالي جدًا' : pct >= 70 ? '👏 كويس جدًا' : pct >= 50 ? '💪 محتاج مراجعة بسيطة' : '📚 ذاكر الجزء ده تاني';
  const top = sess.wrong.slice().sort((a, b) => (b.q.marks || 1) - (a.q.marks || 1))[0];
  const worst = top
    ? `\n\n<b>أعلى سؤال غلته</b> (${esc(top.q.marks || 1)} درجة):\n<blockquote>${esc(trim(top.q.stem, 220))}\n✅ الصح: <b>${esc(top.q.answer)}</b></blockquote>`
      + (top.q.explanation ? `\n<i>${esc(trim(top.q.explanation, 200))}</i>` : '')
    : '';
  const text = `${sess.feedback ? sess.feedback + '\n\n' : ''}🏁 <b>خلصت الجولة</b>\n\n`
    + `<blockquote>🏆 النقاط: <b>${sess.score}</b>\n✅ صح ${sess.correct} من ${total} (${pct}%)\n🔥 أحسن ستريك: ${sess.best}\n${verdict}</blockquote>`
    + worst;
  const rows = [
    wide('🔁 العب تاني', `GAME:again:${sess.subject}`),
    wide('🎮 مادة تانية', 'GAME:menu'),
    back('home', '⬅️ البداية'),
  ];
  await apiCall('sendMessage', { chat_id: chatId, text, parse_mode: 'HTML', reply_markup: kb(rows) });
}

async function gameQuit(chatId, token, messageId) {
  const sess = gameSessions.get(chatId);
  if (sess && sess.token === token) { clearGameTimers(sess); gameSessions.delete(chatId); }
  const text = '🚪 <b>خرجت من اللعبة</b>\n\n<blockquote>نقاطك في الجولة دي كانت <b>' + (sess ? sess.score : 0) + '</b>.</blockquote>';
  const rows = [wide('🔁 العب تاني', `GAME:again:${(sess && sess.subject) || '*'}`), wide('🎮 مادة تانية', 'GAME:menu'), back('home', '⬅️ البداية')];
  if (messageId) {
    try { await apiCall('editMessageText', { chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML', reply_markup: kb(rows) }); return; } catch (e) {}
  }
  await apiCall('sendMessage', { chat_id: chatId, text, parse_mode: 'HTML', reply_markup: kb(rows) });
}

/* ── محاضرات المدرسين (مادة ← مدرس ← خانة ← محاضرة) ───────────────── */
const lectureSubjects = () => db.prepare(`
  SELECT s.id, s.name_ar, s.sort, COUNT(le.id) AS lectures
  FROM subjects s JOIN lectures le ON le.subject_id = s.id
  WHERE le.published = 1
  GROUP BY s.id ORDER BY s.sort, s.id`).all();

const lectureTeachers = (subjectId) => db.prepare(`
  SELECT COALESCE(t.id, 0) AS id, COALESCE(t.name, 'بدون مدرس') AS name, COUNT(le.id) AS lectures
  FROM lectures le LEFT JOIN teachers t ON t.id = le.teacher_id
  WHERE le.published = 1 AND le.subject_id = ?
  GROUP BY COALESCE(t.id, 0) ORDER BY lectures DESC, name`).all(Number(subjectId));

const lectureChapters = (subjectId, teacherId) => db.prepare(`
  SELECT COALESCE(u.id, 0) AS id, COALESCE(u.name_ar, 'بدون خانة') AS name, COUNT(le.id) AS lectures
  FROM lectures le
  LEFT JOIN units u ON u.id = le.chapter_id
  WHERE le.published = 1 AND le.subject_id = ? AND COALESCE(le.teacher_id, 0) = ?
  GROUP BY COALESCE(u.id, 0) ORDER BY MIN(u.sort), name`).all(Number(subjectId), Number(teacherId));

const lecturesOf = (subjectId, teacherId, chapterId) => db.prepare(`
  SELECT le.id, le.title, le.youtube_id, le.video_path, le.duration_sec, le.term
  FROM lectures le
  WHERE le.published = 1 AND le.subject_id = ? AND COALESCE(le.teacher_id, 0) = ? AND COALESCE(le.chapter_id, 0) = ?
  ORDER BY le.sort, le.id`).all(Number(subjectId), Number(teacherId), Number(chapterId));

const lectureById = (id) => db.prepare(`
  SELECT le.*, s.name_ar AS subject_ar, t.name AS teacher_name, u.name_ar AS chapter_ar
  FROM lectures le
  LEFT JOIN subjects s ON s.id = le.subject_id
  LEFT JOIN teachers t ON t.id = le.teacher_id
  LEFT JOIN units u ON u.id = le.chapter_id
  WHERE le.id = ?`).get(Number(id));

function lecturesMenu() {
  const subs = lectureSubjects();
  const rows = subs.map((x) => wide(`${x.name_ar} · ${x.lectures} محاضرة`, `LC:${x.id}`));
  rows.push(back('home', '⬅️ رجوع للبداية'));
  return { text: '🎬 <b>محاضرات المدرسين</b>\n\n<blockquote>مادة ← مدرس ← خانة ← محاضرة</blockquote>\nاختار المادة:', markup: kb(rows) };
}

function teachersScreen(subjectId) {
  const subject = db.prepare('SELECT name_ar FROM subjects WHERE id = ?').get(Number(subjectId));
  const rows = lectureTeachers(subjectId).map((t) => wide(`${t.name} · ${t.lectures}`, `LT:${subjectId}:${t.id}`));
  rows.push(back('LEC', '⬅️ المواد'));
  return { text: `<b>${esc(subject ? subject.name_ar : '')}</b>\n\n👨‍🏫 اختار المدرس:`, markup: kb(rows) };
}

function chaptersScreen(subjectId, teacherId) {
  const rows = lectureChapters(subjectId, teacherId).map((c) => wide(`${c.name} · ${c.lectures}`, `LU:${subjectId}:${teacherId}:${c.id}`));
  rows.push(back(`LC:${subjectId}`, '⬅️ المدرسين'));
  return { text: '🗂 اختار الخانة:', markup: kb(rows) };
}

function lecturesScreen(subjectId, teacherId, chapterId) {
  const rows = lecturesOf(subjectId, teacherId, chapterId).map((l) => wide(`▶️ ${trim(l.title, 52)}`, `LV:${l.id}`));
  rows.push(back(`LT:${subjectId}:${teacherId}`, '⬅️ الخانات'));
  return { text: `🎬 المحاضرات (${rows.length - 1}):`, markup: kb(rows) };
}

async function sendLecture(chatId, lectureId) {
  const le = lectureById(lectureId);
  if (!le) { await apiCall('sendMessage', { chat_id: chatId, text: 'المحاضرة مش موجودة.' }); return; }
  const where = [le.subject_ar, le.chapter_ar, le.teacher_name].filter(Boolean).join(' · ');
  const mins = le.duration_sec ? ` · ${Math.round(Number(le.duration_sec) / 60)} دقيقة` : '';
  const text = `<b>${esc(le.title)}</b>\n${esc(where)}${mins}\n\n<i>Bac Zone 2027 · ${TAGLINE}</i>`;
  const buttons = [];
  if (le.youtube_id) {
    buttons.push([{ text: '▶️ اتفرج على يوتيوب', url: 'https://youtu.be/' + le.youtube_id }]);
  } else if (le.video_path) {
    buttons.push([{ text: '▶️ اتفرج على المنصة', url: SITE + '/media/lecture/' + le.id }]);
  }
  buttons.push([{ text: '🌐 صفحة المحاضرة', url: SITE + '/lectures/' + le.id }]);
  await apiCall('sendMessage', { chat_id: chatId, text, parse_mode: 'HTML', reply_markup: kb(buttons), disable_web_page_preview: false });
}

/* ── المشتركون وتحديثات الجديد ─────────────────────────────────────── */
function ensureUpdateTables() {
  db.exec(`CREATE TABLE IF NOT EXISTS tg_users (
    chat_id INTEGER PRIMARY KEY,
    name TEXT NOT NULL DEFAULT '',
    started_at TEXT NOT NULL
  )`);
  db.exec(`CREATE TABLE IF NOT EXISTS tg_links (
    chat_id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    linked_at TEXT NOT NULL
  )`);
  db.exec(`CREATE TABLE IF NOT EXISTS tg_state (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL DEFAULT ''
  )`);
}

const addSubscriber = (chatId, name) => {
  try {
    db.prepare('INSERT OR IGNORE INTO tg_users(chat_id, name, started_at) VALUES(?,?,?)')
      .run(Number(chatId), String(name || '').slice(0, 80), new Date().toISOString());
  } catch (e) { console.error('[tg] sub', e && e.message); }
};
const allSubscribers = () => db.prepare('SELECT chat_id, name FROM tg_users').all();
const getState = (k) => { const r = db.prepare('SELECT value FROM tg_state WHERE key = ?').get(String(k)); return r ? r.value : ''; };
const setState = (k, v) => db.prepare('INSERT INTO tg_state(key, value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(String(k), String(v));

/* ── شرط الاشتراك في قناة التحديثات ────────────────────────────────── */
const memberCache = new Map();
const MEMBER_TTL = 30 * 60 * 1000;

function isAdminChat(chatId) {
  try {
    const row = db.prepare('SELECT u.role AS role, u.email AS email FROM tg_links l JOIN users u ON u.id = l.user_id WHERE l.chat_id = ?').get(Number(chatId));
    if (!row) return false;
    if (String(row.role) === 'admin') return true;
    const em = String(row.email || '').toLowerCase();
    return em === 'aalabasy29@gmail.com' || em === 'aalobasy29@gmail.com';
  } catch (e) { return false; }
}

async function memberStatus(chatId, fresh) {
  if (!CHANNEL_ID) return 'member';
  const key = Number(chatId);
  const now = Date.now();
  const hit = memberCache.get(key);
  if (!fresh && hit && now - hit.at < MEMBER_TTL) return hit.st;
  let st = 'left';
  try {
    const m = await apiCall('getChatMember', { chat_id: CHANNEL_ID, user_id: key });
    st = String((m && m.status) || 'left');
  } catch (e) { st = 'left'; }
  memberCache.set(key, { at: now, st: st });
  return st;
}

const inChannel = (st) => st === 'creator' || st === 'administrator' || st === 'member' || st === 'restricted';

function joinScreen() {
  return {
    text: '📣 <b>قناة Bac Zone 2027</b>\n\n'
      + 'قناة التحديثات الرسمية: كل جديد على المنصة بينزل عليها أول بأول — ملازم ومذكرات، امتحانات جديدة، محاضرات وميزات، ونصايح مذاكرة.\n\n'
      + 'اشترك الأول عشان البوت يفتحلك 👇',
    markup: kb([
      [{ text: '📣 اشترك في القناة', url: CHANNEL || 'https://t.me/BacZone2027Updates' }],
      [{ text: '✅ تحققت', callback_data: 'CHK' }],
    ]),
  };
}

async function allowed(chatId, messageId, forceNew) {
  if (!CHANNEL_ID) return true;
  const st = await memberStatus(chatId, false);
  if (inChannel(st)) return true;
  if (isAdminChat(chatId)) return true;
  await show(chatId, messageId, joinScreen(), forceNew);
  return false;
}

/* أحدث الإضافات (ملفات + محاضرات) في آخر عدد أيام */
function latestAdditions(days) {
  const since = new Date(Date.now() - Number(days || 7) * 86400000).toISOString();
  const files = db.prepare(`
    SELECT f.id, f.title_ar, f.kind, f.created_at, s.name_ar AS subject_ar,
           u.name_ar AS unit_ar, l.name_ar AS lesson_ar
    FROM files f
    LEFT JOIN subjects s ON s.id = f.subject_id
    LEFT JOIN lessons l ON l.id = f.lesson_id
    LEFT JOIN units u ON u.id = l.unit_id
    WHERE f.published = 1 AND f.mime LIKE 'application/pdf%' AND f.created_at >= ?
    ORDER BY f.created_at DESC, f.id DESC`).all(since);
  let lectures = [];
  try {
    lectures = db.prepare(`
      SELECT le.id, le.title, le.created_at, s.name_ar AS subject_ar
      FROM lectures le LEFT JOIN subjects s ON s.id = le.subject_id
      WHERE le.published = 1 AND le.created_at >= ?
      ORDER BY le.created_at DESC, le.id DESC`).all(since);
  } catch (e) { lectures = []; }
  return { files, lectures, since };
}

function additionsText(list, maxItems) {
  const out = [];
  const shown = list.slice(0, maxItems || 12);
  shown.forEach((f) => {
    const where = [f.subject_ar, f.unit_ar].filter(Boolean).join(' · ');
    out.push(`• <b>${esc(trim(f.title_ar, 60))}</b>${where ? '\\n  ' + esc(where) : ''}\\n  ${SITE}/library/f/${f.id}`);
  });
  if (list.length > shown.length) out.push(`… و${list.length - shown.length} ملف كمان`);
  return out.join('\\n');
}

function updatesScreen(days) {
  const { files, lectures } = latestAdditions(days || 7);
  if (!files.length && !lectures.length) {
    return { text: '🔄 مفيش إضافات جديدة في آخر ٧ أيام.', markup: kb([back('home', '⬅️ رجوع للبداية')]) };
  }
  let text = '';
  if (files.length) {
    text += `🔄 <b>تم إضافة ${files.length} ${filesCountLabel(files.length)}</b>\\n\\n${additionsText(files, 12)}`;
  }
  if (lectures.length) {
    text += (text ? '\\n\\n' : '') + `🎬 <b>محاضرات جديدة (${lectures.length})</b>\\n\\n` + lectures.slice(0, 8).map((l) => `• <b>${esc(trim(l.title, 60))}</b>${l.subject_ar ? '\\n  ' + esc(l.subject_ar) : ''}\\n  ${SITE}/lectures/${l.id}`).join('\\n');
  }
  return { text, markup: kb([back('home', '⬅️ رجوع للبداية')]) };
}

/* إرسال تحديث تلقائي: مرة كل ٢٤ ساعة كحد أقصى، ورسالة واحدة مجمّعة */
async function maybeBroadcast() {
  try {
    const last = getState('last_broadcast_at');
    const lastMs = last ? Date.parse(last) : 0;
    if (lastMs && Date.now() - lastMs < 24 * 3600 * 1000) return;
    const sinceIso = last || new Date(Date.now() - 7 * 86400000).toISOString();
    const files = db.prepare(`
      SELECT id, title_ar FROM files
      WHERE published = 1 AND mime LIKE 'application/pdf%' AND created_at > ?
      ORDER BY created_at DESC, id DESC`).all(sinceIso);
    let lectures = [];
    try { lectures = db.prepare('SELECT id, title FROM lectures WHERE published = 1 AND created_at > ? ORDER BY created_at DESC').all(sinceIso); } catch (e) {}
    if (!files.length && !lectures.length) { setState('last_broadcast_at', new Date().toISOString()); return; }
    const subs = allSubscribers();
    if (!subs.length) { setState('last_broadcast_at', new Date().toISOString()); return; }
    let text = '';
    if (files.length) {
      text += `🔄 <b>تم إضافة ${files.length} ${filesCountLabel(files.length)}</b>\\n\\n`
        + files.slice(0, 10).map((f) => `• ${esc(trim(f.title_ar, 55))}\\n  ${SITE}/library/f/${f.id}`).join('\\n')
        + (files.length > 10 ? `\\n… و${files.length - 10} كمان` : '');
    }
    if (lectures.length) {
      text += (text ? '\\n\\n' : '') + `🎬 <b>محاضرات جديدة (${lectures.length})</b>\\n`
        + lectures.slice(0, 6).map((l) => `• ${esc(trim(l.title, 55))}\\n  ${SITE}/lectures/${l.id}`).join('\\n');
    }
    text += '\\n\\n<i>Bac Zone 2027 · اتعلم • راجع • حقق هدفك</i>';
    for (const u of subs) {
      try { await apiCall('sendMessage', { chat_id: u.chat_id, text, parse_mode: 'HTML', disable_web_page_preview: true }); } catch (e) { /* مستخدم قافل البوت */ }
    }
    setState('last_broadcast_at', new Date().toISOString());
    console.log('[tg] broadcast sent to ' + subs.length + ' user(s): ' + files.length + ' file(s), ' + lectures.length + ' lecture(s)');
  } catch (e) { console.error('[tg] broadcast', e && e.message); }
}

/* ── الملفات اللي بتوصل البوت (تحويل/إرسال مباشر) ─────────────────── */
function ensureUploadTable() {
  db.exec(`CREATE TABLE IF NOT EXISTS tg_uploads (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    file_id TEXT NOT NULL UNIQUE,
    kind TEXT NOT NULL DEFAULT 'document',
    title TEXT NOT NULL DEFAULT '',
    mime TEXT NOT NULL DEFAULT '',
    size INTEGER NOT NULL DEFAULT 0,
    chat_id INTEGER,
    place TEXT NOT NULL DEFAULT '',
    subject_id INTEGER,
    unit_id INTEGER,
    created_at TEXT NOT NULL
  )`);
}

const saveUpload = (u) => {
  try {
    const r = db.prepare(`INSERT OR IGNORE INTO tg_uploads(file_id, kind, title, mime, size, chat_id, created_at)
      VALUES(?,?,?,?,?,?,?)`).run(u.file_id, u.kind, u.title, u.mime, u.size, u.chat_id, new Date().toISOString());
    if (!r.changes) return { added: false, row: db.prepare('SELECT * FROM tg_uploads WHERE file_id = ?').get(u.file_id) };
    return { added: true, row: db.prepare('SELECT id, file_id, title, kind, size FROM tg_uploads WHERE file_id = ?').get(u.file_id) };
  } catch (e) { console.error('[tg] save', e && e.message); return { added: false, row: null }; }
};

const uploadById = (id) => db.prepare('SELECT * FROM tg_uploads WHERE id = ?').get(Number(id));
const uploadsInUnit = (unitId) => db.prepare("SELECT id, title, kind, size FROM tg_uploads WHERE place = 'unit' AND unit_id = ? ORDER BY id").all(Number(unitId));
const uploadsInAudio = () => db.prepare("SELECT id, title, kind, size FROM tg_uploads WHERE place = 'audio' ORDER BY id").all();
const uploadsUnsorted = () => db.prepare("SELECT id, title, kind, size FROM tg_uploads WHERE place = '' ORDER BY id").all();

const uploadLabel = (u) => (u.kind === 'audio' ? '🎵' : u.kind === 'video' ? '🎬' : '📄') + ' ' + trim(u.title || 'ملف', 48);

function uploadMenu(uploadId) {
  const u = uploadById(uploadId);
  if (!u) return null;
  const rows = [wide('🎧 المكتبة الصوتية', `UPX:${u.id}:audio`)];
  listTerms().forEach((t) => rows.push(wide(`📚 ${t.name}`, `UPT:${u.id}:${t.name}`)));
  rows.push(back('home', '⬅️ رجوع للبداية'));
  return { text: `📂 <b>${esc(u.title || 'الملف')}</b>\n\nفين نحطه؟\nاختار المكتبة الصوتية أو مادة وترم:`, markup: kb(rows) };
}

function uploadTermScreen(uploadId, termName) {
  const subs = subjectsInTerm(termName);
  const rows = subs.map((x) => wide(x.name_ar, `UPS:${uploadId}:${termName}:${x.id}`));
  rows.push(back(`UP:${uploadId}`, '⬅️ رجوع'));
  return { text: `<b>${esc(termName)}</b>\n\nاختار المادة:`, markup: kb(rows) };
}

function uploadSubjectScreen(uploadId, termName, subjectId) {
  const subject = db.prepare('SELECT id, name_ar FROM subjects WHERE id = ?').get(Number(subjectId));
  const units = unitsOfSubjectTerm(subjectId, termName);
  const rows = units.map((u) => wide(u.name_ar, `UPU:${uploadId}:${u.id}`));
  rows.push(back(`UPT:${uploadId}:${termName}`, '⬅️ رجوع'));
  return { text: `<b>${esc(subject ? subject.name_ar : '')}</b> · ${esc(termName)}\n\nاختار الوحدة:`, markup: kb(rows) };
}

async function placeUpload(chatId, uploadId, unitId, termName, subjectId) {
  const u = uploadById(uploadId);
  if (!u) return;
  if (unitId) {
    const info = unitInfo(unitId);
    db.prepare("UPDATE tg_uploads SET place = 'unit', unit_id = ?, subject_id = ? WHERE id = ?").run(Number(unitId), Number(info ? info.subject_id : 0), Number(uploadId));
    await apiCall('sendMessage', { chat_id: chatId, parse_mode: 'HTML', text: `✅ <b>${esc(u.title || 'الملف')}</b>\nبقى جوه: ${esc(info ? info.name_ar : '')} — ${esc(info ? info.subject_ar : '')} · ${esc(info ? info.term_ar : '')}` });
    return;
  }
  if (termName) { /* مش مستخدم دلوقتي */ }
  db.prepare("UPDATE tg_uploads SET place = 'audio' WHERE id = ?").run(Number(uploadId));
  await apiCall('sendMessage', { chat_id: chatId, parse_mode: 'HTML', text: `✅ <b>${esc(u.title || 'الملف')}</b>\nبقى في المكتبة الصوتية.` });
}

async function deliverUpload(chatId, uploadId) {
  const u = uploadById(uploadId);
  if (!u) { await apiCall('sendMessage', { chat_id: chatId, text: 'الملف مش موجود.' }); return; }
  const cap = `<b>${esc(u.title || 'ملف')}</b>\n\n<i>Bac Zone 2027 · ${TAGLINE}</i>`;
  try {
    if (u.kind === 'audio') await apiCall('sendAudio', { chat_id: chatId, audio: u.file_id, caption: cap, parse_mode: 'HTML' }, 90000);
    else if (u.kind === 'video') await apiCall('sendVideo', { chat_id: chatId, video: u.file_id, caption: cap, parse_mode: 'HTML' }, 180000);
    else await apiCall('sendDocument', { chat_id: chatId, document: u.file_id, caption: cap, parse_mode: 'HTML' }, 90000);
  } catch (e) {
    await apiCall('sendMessage', { chat_id: chatId, text: 'مش قادر أبعت الملف ده دلوقتي، جرّب تاني.' });
  }
}

function uploadsScreen(title, rows) {
  return { text: `<b>${esc(title)}</b>\n\n📥 ${rows.length} ملف:`, markup: kb(rows.map((u) => wide(uploadLabel(u), `UPD:${u.id}`)).concat([back('home', '⬅️ رجوع للبداية')])) };
}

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
  rows.push(wide('🎮 ذاكر والعب', 'GAME:menu'));
  rows.push(wide('⏱ جلسة مذاكرة', 'ST:menu'));
  rows.push(wide('🤲 أدعية الدراسة', 'DUA:menu'));
  rows.push(wide('🧠 تريكات المواد', 'TRK'));
  rows.push(wide('📖 ازاي تذاكر', 'HOW'));
  rows.push(wide('📝 الامتحانات الإلكترونية', 'EXAMS'));
  rows.push(wide('🎬 محاضرات المدرسين', 'LEC'));
  rows.push(wide('🎧 المكتبة الصوتية', 'A:q0'));
  rows.push(wide('🔄 الجديد في المنصة', 'UPD7'));
  const mine = uploadsUnsorted();
  if (mine.length) rows.push(wide(`📥 ملفات محفوظة (${mine.length})`, 'MYF'));
  const loose = looseFiles();
  if (loose.length) rows.push(wide(`📄 ملفات متنوعة (${loose.length})`, 'LF'));
  rows.push([{ text: '🌐 موقع المنصة', url: SITE }]);
  if (CHANNEL) rows.push([{ text: '📣 قناة البوت', url: CHANNEL }]);
  const text = '<b>مرحبًا بك في Bac Zone 2027 🎓</b>\n'
    + '<i>' + TAGLINE + '</i>\n\n'
    + '<blockquote>📚 <b>مكتبتك الشاملة:</b> مذكرات وملفات كل المواد، من أول درس لحد المراجعة النهائية.</blockquote>'
    + '<blockquote>❓ <b>بنك الأسئلة:</b> نماذج امتحانات ومراجعات لكل وحدة.</blockquote>'
    + '<blockquote>🔄 <b>تحديث يومي:</b> أي ملزمة جديدة تنزل على المنصة تبقى عندك هنا فور صدورها.</blockquote>'
    + '<blockquote>💡 <b>انطلاقتك تبدأ هنا:</b> اختار الترم من الأزرار اللي تحت وابدأ رحلة النجاح بسهولة.</blockquote>'
    + '<blockquote>🤍🔥 نتمنى لك التوفيق والسداد.</blockquote>'
    + (CHANNEL ? `\n📣 كل الجديد بينزل الأول في قناتنا: ${CHANNEL}` : '');
  return { text, markup: kb(rows) };
}

function termScreen(termName) {
  const subs = subjectsInTerm(termName);
  const rows = subs.map((s) => wide(`${s.name_ar} · ${s.files} ملف`, `S:${termName}:${s.id}`));
  rows.push(back('home', '⬅️ رجوع للبداية'));
  const text = `<b>${esc(termName)} 🔥</b>\n\n<blockquote>📖 اختار المادة اللي عايز مذكراتها.</blockquote>`;
  return { text, markup: kb(rows) };
}

function subjectScreen(termName, subjectId) {
  const subject = db.prepare('SELECT id, name_ar FROM subjects WHERE id = ?').get(Number(subjectId));
  if (!subject) return null;
  const units = unitsOfSubjectTerm(subjectId, termName);
  const rows = units.map((u) => wide(`${u.name_ar} · ${u.files} ملف`, `U:${u.id}`));
  rows.push(back(`T:${termName}`, '⬅️ المواد'));
  const text = `<b>${esc(subject.name_ar)}</b> · ${esc(termName)}\n\n<blockquote>🗂 اختار الوحدة.</blockquote>`;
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
  uploadsInUnit(unitId).forEach((u) => rows.push(wide(uploadLabel(u), `UPD:${u.id}`)));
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
    if (/^\/start(@\w+)?$/i.test(text)) addSubscriber(chatId, name);
    if (/^\/(start|help)(@\w+)?$/i.test(text) && name) {
      await apiCall('sendMessage', { chat_id: chatId, text: `أهلًا ${esc(name)} 👋`, parse_mode: 'HTML' });
    }
    return show(chatId, null, welcomeScreen(), true);
  }
  if (/^\/updates(@\w+)?$/i.test(text)) return show(chatId, null, updatesScreen(7), true);
  const sm = text.match(/^\/(?:search|بحث)(?:@\w+)?\s*([\s\S]*)$/i) || text.match(/^ابحث\s*[:\-]?\s*([\s\S]+)$/);
  if (sm) return runSearch(chatId, sm[1]);
  if (/^\/stats(@\w+)?$/i.test(text)) {
    const st = await memberStatus(chatId, false);
    if (!isAdminChat(chatId) && !(st === 'creator' || st === 'administrator')) return;
    let total = 0, week = 0, files = 0, lectures = 0;
    try { total = db.prepare('SELECT COUNT(*) AS n FROM tg_users').get().n; } catch (e) {}
    try { week = db.prepare('SELECT COUNT(*) AS n FROM tg_users WHERE started_at >= ?').get(new Date(Date.now() - 7 * 86400000).toISOString()).n; } catch (e) {}
    try { files = db.prepare('SELECT COUNT(*) AS n FROM files WHERE published = 1').get().n; } catch (e) {}
    try { lectures = db.prepare('SELECT COUNT(*) AS n FROM lectures WHERE published = 1').get().n; } catch (e) {}
    return apiCall('sendMessage', {
      chat_id: chatId, parse_mode: 'HTML',
      text: '📊 <b>أرقام البوت</b>\n\n'
        + '👥 المستخدمين: <b>' + total + '</b>\n'
        + '🆕 دخلوا آخر ٧ أيام: <b>' + week + '</b>\n'
        + '📚 ملفات المكتبة: <b>' + files + '</b>\n'
        + '🎬 محاضرات: <b>' + lectures + '</b>',
    });
  }
  if (/^\/link(@\w+)?/i.test(text)) {
    const email = text.replace(/^\/link(@\w+)?/i, '').trim().toLowerCase();
    if (!email) {
      return apiCall('sendMessage', { chat_id: chatId, parse_mode: 'HTML', text: '🔗 <b>ربط حسابك</b>\n\nابعت: <code>/link بريدك@على المنصة</code>\nعشان امتحاناتك تتحفظ في «امتحاناتي» على المنصة.' });
    }
    let user = null;
    try { user = db.prepare('SELECT id, email, name FROM users WHERE lower(email) = ? LIMIT 1').get(email); } catch (e) { user = null; }
    if (!user) {
      return apiCall('sendMessage', { chat_id: chatId, text: 'مفيش حساب على المنصة بالبريد ده. اتأكد من البريد اللي سجلت بيه.' });
    }
    db.prepare('INSERT INTO tg_links(chat_id, user_id, email, linked_at) VALUES(?,?,?,?) ON CONFLICT(chat_id) DO UPDATE SET user_id = excluded.user_id, email = excluded.email, linked_at = excluded.linked_at')
      .run(Number(chatId), Number(user.id), String(user.email || email), new Date().toISOString());
    return apiCall('sendMessage', { chat_id: chatId, parse_mode: 'HTML', text: `✅ <b>تم الربط</b>\nحسابك: ${esc(user.name || user.email || email)}\nمن دلوقتي أي امتحان تعمله هنا بيتحفظ في «امتحاناتي» على المنصة.` });
  }
  if (/^\/game(@\w+)?$/i.test(text) || text === 'العب') return show(chatId, null, gameMenu(), true);
  if (/^\/study(@\w+)?$/i.test(text) || text === 'مذاكرة') return show(chatId, null, studyMenu(chatId), true);
  if (/^\/dua(@\w+)?$/i.test(text) || text === 'أدعية' || text === 'ادعية') return show(chatId, null, duasMenu(), true);
  if (/^\/bank(@\w+)?$/i.test(text) || text === 'بنك' || text === 'بنك الأسئلة') return show(chatId, null, qbScreen(), true);
  if (/^\/audio(@\w+)?$/i.test(text)) return show(chatId, null, audioMenu(), true);
  if (/^\/site(@\w+)?$/i.test(text)) {
    return apiCall('sendMessage', { chat_id: chatId, text: `🌐 موقع المنصة:\n${SITE}` });
  }
  if (/^\/help(@\w+)?$/i.test(text)) {
    return apiCall('sendMessage', {
      chat_id: chatId, parse_mode: 'HTML',
      text: '<b>إزاي تستخدم البوت 🎓</b>\n\n'
        + '/start — المواد والملفات من الأول\n'
        + '/subjects — نفس شاشة المواد (ترم ← مادة ← وحدة ← ملفات)\n'
        + '/game — ذاكر والعب: ١٠ أسئلة · ٢٠ ثانية للسؤال\n'
        + '/study — جلسة مذاكرة بمؤقت (٢٥ أو ٥٠ دقيقة)\n'
        + '/dua — أدعية الدراسة (قبل/بعد المذاكرة ولتسهيل الحفظ)\n'
        + '/bank — بنك الأسئلة الشامل — عربي (ترم أول) 📚\n'
        + '/audio — المكتبة الصوتية (قرآن · أناشيد · أصوات تركيز)\n'
        + '/site — رابط منصة Bac Zone 2027\n\n'
        + 'دوس على أي ملف يتبعتلك PDF على طول، و«رجوع» بترجعك خطوة.',
    });
  }
  /* ملف اتبعت أو اتحوّل للبوت: نحفظ الـfile_id ونخليه يختار مكانه */
  const doc = msg.document || msg.audio || msg.video || (msg.animation && msg.animation.document) || null;
  if (doc && doc.file_id) {
    const kind = msg.audio ? 'audio' : msg.video ? 'video' : 'document';
    const title = doc.file_name || msg.audio && msg.audio.title || msg.video && msg.video.file_name || ('ملف ' + kind);
    const saved = saveUpload({
      file_id: doc.file_id, kind,
      title: String(title).slice(0, 160),
      mime: doc.mime_type || '', size: doc.file_size || 0, chat_id: chatId,
    });
    if (!saved.row) { await apiCall('sendMessage', { chat_id: chatId, text: 'مش قادر أحفظ الملف، جرّب تاني.' }); return; }
    if (!saved.added) {
      await apiCall('sendMessage', { chat_id: chatId, parse_mode: 'HTML', text: `الملف ده محفوظ عندي خلاص ✅`, reply_markup: kb([[{ text: '📂 فين أحطه؟', callback_data: `UP:${saved.row.id}` }]]) });
      return;
    }
    await apiCall('sendMessage', {
      chat_id: chatId, parse_mode: 'HTML',
      text: `تم حفظ الملف ✅\n<b>${esc(saved.row.title || 'ملف')}</b>`,
      reply_markup: kb([[{ text: '📂 فين أحطه؟', callback_data: `UP:${saved.row.id}` }]]),
    });
    return;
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
  if (kind === 'DUA') {
    if (rest === 'menu' || !rest) return show(chatId, messageId, duasMenu());
    return show(chatId, messageId, duaScreen(rest));
  }
  if (kind === 'QB') {
    if (rest === 'send') return deliverQb(chatId);
    return show(chatId, messageId, qbScreen());
  }
  if (kind === 'TRK') {
    if (args[0] === 's') return show(chatId, messageId, tricksSubjectScreen(args[1]));
    if (args[0] === 'x') return show(chatId, messageId, tricksSectionScreen(args[1], args[2]));
    if (args[0] === 'l') return show(chatId, messageId, tricksLessonScreen(args[1], args[2], args[3], args[4]));
    return show(chatId, messageId, tricksMenu());
  }
  if (kind === 'HOW') {
    if (args[0]) return show(chatId, messageId, howPage(args[0]));
    return show(chatId, messageId, howScreen());
  }
  if (kind === 'ST') {
    if (args[0] === 's') return startStudy(chatId, Number(args[1]));
    if (args[0] === 'c') return finishStudy(chatId, Number(args[1]), 0, true);
    if (args[0] === 'stats') return show(chatId, messageId, studyMenu(chatId));
    return show(chatId, messageId, studyMenu(chatId));
  }
  if (kind === 'GAME') {
    if (args[0] === 's') return gameStart(chatId, args[1] || '*', messageId);
    if (args[0] === 'a') return gameAnswer(chatId, args[1], args[2], args[3]);
    if (args[0] === 'x') return gameQuit(chatId, args[1], messageId);
    if (args[0] === 'again') return gameStart(chatId, args[1] || '*', null);
    return show(chatId, messageId, gameMenu());
  }
  if (kind === 'EXAMS') return show(chatId, messageId, examsMenu());
  if (kind === 'EXS') return show(chatId, messageId, examsOfSubject(args[0]));
  if (kind === 'EXV') return show(chatId, messageId, examIntro(args[0]));
  if (kind === 'EXB') return startExam(chatId, args[0]);
  if (kind === 'EXA') return examAnswer(chatId, messageId, args[0], args[1], args[2]);
  if (kind === 'LEC') return show(chatId, messageId, lecturesMenu());
  if (kind === 'LC') return show(chatId, messageId, teachersScreen(Number(args[0])));
  if (kind === 'LT') return show(chatId, messageId, chaptersScreen(Number(args[0]), Number(args[1])));
  if (kind === 'LU') return show(chatId, messageId, lecturesScreen(Number(args[0]), Number(args[1]), Number(args[2])));
  if (kind === 'LV') return sendLecture(chatId, Number(args[0]));
  if (kind === 'A') {
    if (rest === 'q') return show(chatId, messageId, recitersScreen());
    if (rest === 'q0') return show(chatId, messageId, audioMenu());
    if (rest === 'n') return show(chatId, messageId, anthemsScreen());
    if (rest === 'f') return show(chatId, messageId, focusScreen());
    return show(chatId, messageId, audioMenu());
  }
  if (kind === 'UP') return show(chatId, messageId, uploadMenu(Number(args[0])));
  if (kind === 'UPT') return show(chatId, messageId, uploadTermScreen(Number(args[0]), rest.slice(rest.indexOf(':') + 1)));
  if (kind === 'UPS') {
    const parts = rest.split(':');
    const uid = Number(parts.shift());
    const sid = Number(parts.pop());
    return show(chatId, messageId, uploadSubjectScreen(uid, parts.join(':'), sid));
  }
  if (kind === 'UPU') return placeUpload(chatId, Number(args[0]), Number(args[1]), '', 0);
  if (kind === 'UPX') return placeUpload(chatId, Number(args[0]), 0, '', 0);
  if (kind === 'UPD') return deliverUpload(chatId, Number(args[0]));
  if (kind === 'RC') return show(chatId, messageId, surahScreen(Number(args[0]), 0));
  if (kind === 'RP') return show(chatId, messageId, surahScreen(Number(args[0]), Number(args[1])));
  if (kind === 'AU') return deliverSurah(chatId, Number(args[0]), Number(args[1]));
  if (kind === 'AN') return deliverAnthem(chatId, Number(args[0]));
  if (kind === 'T') return show(chatId, messageId, termScreen(rest));
  if (kind === 'S') {
    const j = rest.lastIndexOf(':');
    return show(chatId, messageId, subjectScreen(rest.slice(0, j), Number(rest.slice(j + 1))));
  }
  if (kind === 'U') return show(chatId, messageId, unitScreen(Number(args[0])));
  if (kind === 'L') return show(chatId, messageId, lessonScreen(Number(args[0])));
  if (kind === 'LF') return show(chatId, messageId, looseScreen());
  if (kind === 'UPD7') return show(chatId, messageId, updatesScreen(7));
  if (kind === 'MYF') return show(chatId, messageId, uploadsScreen('ملفاتك المحفوظة', uploadsUnsorted()));
  if (kind === 'MYA') return show(chatId, messageId, uploadsScreen('ملفاتك في المكتبة الصوتية', uploadsInAudio()));
  if (kind === 'F') return deliverFile(chatId, Number(args[0]));
}

/* ── البحث في الإنترنت ────────────────────────────────────────────── */
const searchHits = new Map();
const SEARCH_LIMIT = 6;
const SEARCH_WINDOW = 10 * 60 * 1000;

function searchRateOk(chatId) {
  const key = Number(chatId);
  const now = Date.now();
  const arr = (searchHits.get(key) || []).filter((t) => now - t < SEARCH_WINDOW);
  if (arr.length >= SEARCH_LIMIT) { searchHits.set(key, arr); return false; }
  arr.push(now);
  searchHits.set(key, arr);
  return true;
}

const IMG_OK = (u) => /\.(jpe?g|png|webp)(\?|$)/i.test(String(u || ''));

async function runSearch(chatId, query) {
  const q = String(query || '').trim();
  if (!q) {
    return apiCall('sendMessage', { chat_id: chatId, text: 'اكتب اللي عايز تبحث عنه بعد الأمر، مثال:\n/search الحركة التوافقية البسيطة' });
  }
  if (!searchRateOk(chatId)) {
    return apiCall('sendMessage', { chat_id: chatId, text: '⏳ بحثت كتير في وقت قصير. استنى شوية وجرّب تاني.' });
  }
  await apiCall('sendMessage', { chat_id: chatId, text: '🔎 ببحث عن: ' + q });
  let r;
  try { r = await searchLib.search(q); } catch (e) {
    console.error('[search] failed', e && e.message);
    return apiCall('sendMessage', { chat_id: chatId, text: 'حصلت مشكلة في البحث، جرّب تاني.' });
  }
  console.log('[search] q="' + q + '" results=' + r.results.length + ' images=' + r.images.length + ' sources=' + r.sources.join('|'));
  if (r.blocked) {
    return apiCall('sendMessage', { chat_id: chatId, text: 'البحث ده مش مسموح. جرّب صياغة تانية.' });
  }
  if (!r.results.length) {
    return apiCall('sendMessage', { chat_id: chatId, text: 'مفيش نتائج واضحة لـ«' + q + '». جرّب كلمات تانية.' });
  }
  const label = (k) => (k === 'video' ? '🎬 فيديو' : k === 'doc' ? '📄 ملف' : '🌐');
  let msg = '🔎 نتائج «' + q + '»\n';
  r.results.forEach((x, i) => {
    msg += '\n' + (i + 1) + '. ' + label(x.kind) + ' ' + x.title + '\n' + x.url + '\n' + (x.snippet ? x.snippet + '\n' : '');
  });
  if (r.sources.length) msg += '\n📚 المصادر: ' + r.sources.join(' · ');
  await apiCall('sendMessage', { chat_id: chatId, text: msg.slice(0, 4000), disable_web_page_preview: true });

  /* فيديو يوتيوب: رسالة لوحدها عشان يوتيوب يطلع بـpreview */
  const vid = r.results.find((x) => x.kind === 'video' && /youtu/.test(x.url));
  if (vid) {
    try {
      await apiCall('sendMessage', { chat_id: chatId, text: '🎬 ' + vid.title + '\n' + vid.url }, 20000);
    } catch (e) { console.error('[search] video', e && e.message); }
  }

  const imgs = (r.images || []).filter((i) => IMG_OK(i.url)).slice(0, 3);
  for (const im of imgs) {
    try {
      await apiCall('sendPhoto', {
        chat_id: chatId, photo: im.url,
        caption: (im.title || q).slice(0, 900) + '\n' + (im.link || ''),
      }, 25000);
    } catch (e) { console.error('[search] photo', e && e.message); }
  }
  return true;
}

/* ── إعلان لمرة واحدة لكل اللي عملوا /start ────────────────────────── */
async function sendAnnouncements() {
  let data;
  try { data = JSON.parse(fs.readFileSync(path.join(__dirname, 'announce.json'), 'utf8')); } catch (e) { return; }
  if (!data || !data.id || !Array.isArray(data.messages) || !data.messages.length) return;
  const key = 'announce_' + data.id;
  if (getState(key)) return;
  const subs = allSubscribers();
  if (!subs.length) { setState(key, new Date().toISOString()); return; }
  let sent = 0;
  for (const u of subs) {
    for (const text of data.messages) {
      try { await apiCall('sendMessage', { chat_id: u.chat_id, text: text, disable_web_page_preview: false }); sent++; }
      catch (e) { console.error('[announce] fail ' + u.chat_id + ' ' + (e && e.message)); }
    }
  }
  setState(key, new Date().toISOString());
  console.log('[announce] id=' + data.id + ' messages=' + data.messages.length + ' users=' + subs.length + ' sent=' + sent);
}

async function handleUpdate(update) {
  if (update.message) {
    const chatId = update.message.chat && update.message.chat.id;
    if (chatId && !(await allowed(chatId))) return;
    return onMessage(update.message);
  }
  if (update.callback_query) {
    const cq = update.callback_query;
    const chatId = cq.message && cq.message.chat && cq.message.chat.id;
    const messageId = cq.message && cq.message.message_id;
    if (String(cq.data || '') === 'CHK') {
      try { await apiCall('answerCallbackQuery', { callback_query_id: cq.id }); } catch (e) {}
      const st = await memberStatus(chatId, true);
      if (inChannel(st) || isAdminChat(chatId)) return show(chatId, messageId, welcomeScreen());
      return show(chatId, messageId, joinScreen());
    }
    if (chatId && !(await allowed(chatId, messageId))) return;
    return onCallback(cq);
  }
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
        { command: 'subjects', description: 'المواد والترمات' },
        { command: 'game', description: 'ذاكر والعب 🎮' },
        { command: 'study', description: 'جلسة مذاكرة بمؤقت ⏱' },
        { command: 'dua', description: 'أدعية الدراسة 🤲' },
        { command: 'bank', description: 'بنك الأسئلة الشامل — عربي 📚' },
        { command: 'audio', description: 'المكتبة الصوتية' },
        { command: 'updates', description: 'الجديد في المنصة' },
        { command: 'search', description: 'بحث في الإنترنت 🔎' },
        { command: 'site', description: 'موقع المنصة' },
        { command: 'help', description: 'مساعدة' },
      ],
    });
  } catch (e) {}
  if (CHANNEL) {
    try {
      await apiCall('setMyDescription', {
        description: 'Bac Zone 2027 — ملازم وملفات وامتحانات كل مواد البكالوريا.\nكل الجديد بينزل في قناتنا: ' + CHANNEL,
      });
    } catch (e) { console.error('[tg] description', e && e.message); }
  }
  try {
    await apiCall('setChatMenuButton', {
      menu_button: { type: 'web_app', text: 'المنصة', web_app: { url: SITE + '/' } },
    });
  } catch (e) { console.error('[tg] menu button', e && e.message); }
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
  try { ensureUploadTable(); ensureUpdateTables(); } catch (e) { console.error('[tg] table', e && e.message); }
  try {
    const terms = listTerms();
    const total = terms.reduce((a, t) => a + Number(t.files || 0), 0);
    console.log('[tg] content: ' + total + ' PDF file(s); terms: ' + terms.map((t) => t.name + '(' + t.files + ')').join(', '));
    try {
      const newest = db.prepare("SELECT f.id AS id, f.title_ar AS title, f.created_at AS created, s.name_ar AS subject FROM files f LEFT JOIN subjects s ON s.id = f.subject_id WHERE f.published = 1 AND f.mime LIKE 'application/pdf%' AND f.created_at >= ? ORDER BY f.created_at DESC, f.id DESC LIMIT 25").all(new Date(Date.now() - 24 * 3600 * 1000).toISOString());
      newest.forEach((f) => console.log('[tg] newest: #' + f.id + ' ' + f.title + ' | ' + (f.subject || '-') + ' | ' + f.created));
    } catch (e) { console.error('[tg] newest', e && e.message); }
    try {
      const uTotal = db.prepare('SELECT COUNT(*) AS n FROM tg_users').get().n;
      const uWeek = db.prepare('SELECT COUNT(*) AS n FROM tg_users WHERE started_at >= ?').get(new Date(Date.now() - 7 * 86400000).toISOString()).n;
      console.log('[tg] users: ' + uTotal + ' total, ' + uWeek + ' in last 7d');
    } catch (e) { console.error('[tg] users count', e && e.message); }
  } catch (e) { console.error('[tg] content count', e && e.message); }
  try { console.log('[tg] qb pdf: ' + fs.statSync(QB_PDF).size + ' bytes'); }
  catch (e) { console.error('[tg] qb pdf missing', e && e.message); }
  setTimeout(() => { loop().catch((e) => console.error('[tg] fatal', e && e.message)); }, 3000);
  /* فحص الجديد كل ٦ ساعات: بيبعت مرة واحدة في اليوم كحد أقصى */
  setTimeout(() => { resumeStudy().catch(() => {}); }, 8000);
  /* صفحات شرح الدروس: بتتولّد في الخلفية وتتحفظ في public/explain */
  try { require('../explain-pages').start(SITE); } catch (e) { console.error('[tg] explain', e && e.message); }
  setTimeout(() => { sendAnnouncements().catch((e) => console.error('[announce] ', e && e.message)); }, 12000);
  setTimeout(() => { maybeBroadcast(); }, 60000);
  /* فحص ذاتي لمزوّدي البحث بعد التشغيل (سطر لوج بس، مش بيبعت حاجة) */
  setTimeout(() => {
    searchLib.search('الحركة التوافقية البسيطة').then((r) => {
      console.log('[search-selftest] results=' + r.results.length + ' images=' + r.images.length + ' sources=' + (r.sources || []).join('|'));
      if (r.results && r.results[0]) console.log('[search-selftest] first=' + String(r.results[0].title).slice(0, 60));
    }).catch((e) => console.error('[search-selftest] fail', e && e.message));
  }, 25000);
  setInterval(() => { maybeBroadcast(); }, 6 * 3600 * 1000);
  return { stop() { running = false; } };
}

module.exports = { start, duasMenu, duaScreen, studyMenu, startStudy, finishStudy, studyStats, ensureStudyTable, resumeStudy, gameMenu, gameStart, gameAnswer, gameTimeout, gameFinish, gamePool, gameSubjects, welcomeScreen, termScreen, subjectScreen, unitScreen, lessonScreen, looseScreen, fileById, sendDocument, apiCall };
