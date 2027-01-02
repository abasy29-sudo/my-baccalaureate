'use strict';
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const { config } = require('./config');

fs.mkdirSync(config.dataDir, { recursive: true });
fs.mkdirSync(path.join(config.uploadsDir, 'files'), { recursive: true });
fs.mkdirSync(path.join(config.uploadsDir, 'videos'), { recursive: true });
fs.mkdirSync(path.join(config.uploadsDir, 'images'), { recursive: true });

const db = new DatabaseSync(path.join(config.dataDir, 'app.db'));
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  password_hash TEXT,
  provider TEXT NOT NULL DEFAULT 'local',
  google_sub TEXT,
  role TEXT NOT NULL DEFAULT 'student',
  avatar_color TEXT NOT NULL DEFAULT '#2f6bff',
  lang TEXT NOT NULL DEFAULT 'ar',
  theme TEXT NOT NULL DEFAULT 'dark',
  blocked INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  last_seen_at TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  user_agent TEXT
);

CREATE TABLE IF NOT EXISTS subjects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#2f6bff',
  icon TEXT NOT NULL DEFAULT 'book',
  sort INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS terms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS units (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  term_id INTEGER NOT NULL REFERENCES terms(id) ON DELETE CASCADE,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS lessons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  unit_id INTEGER NOT NULL REFERENCES units(id) ON DELETE CASCADE,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lesson_id INTEGER REFERENCES lessons(id) ON DELETE SET NULL,
  subject_id INTEGER REFERENCES subjects(id) ON DELETE SET NULL,
  title_ar TEXT NOT NULL,
  title_en TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'explanation',
  stored_path TEXT NOT NULL,
  original_name TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL DEFAULT 0,
  published INTEGER NOT NULL DEFAULT 1,
  allow_download INTEGER NOT NULL DEFAULT 1,
  uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS teachers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  subject_id INTEGER REFERENCES subjects(id) ON DELETE SET NULL,
  channel_url TEXT NOT NULL DEFAULT '',
  image_path TEXT,
  grade TEXT NOT NULL DEFAULT '2 Bac',
  term TEXT NOT NULL DEFAULT 'term1',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lectures (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  teacher_id INTEGER REFERENCES teachers(id) ON DELETE SET NULL,
  subject_id INTEGER REFERENCES subjects(id) ON DELETE SET NULL,
  lesson_id INTEGER REFERENCES lessons(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  youtube_id TEXT,
  video_path TEXT,
  duration_sec INTEGER NOT NULL DEFAULT 0,
  published INTEGER NOT NULL DEFAULT 1,
  term TEXT NOT NULL DEFAULT 'term1',
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lecture_files (
  lecture_id INTEGER NOT NULL REFERENCES lectures(id) ON DELETE CASCADE,
  file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  PRIMARY KEY (lecture_id, file_id)
);

CREATE TABLE IF NOT EXISTS lecture_progress (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lecture_id INTEGER NOT NULL REFERENCES lectures(id) ON DELETE CASCADE,
  position_sec REAL NOT NULL DEFAULT 0,
  duration_sec REAL NOT NULL DEFAULT 0,
  completed INTEGER NOT NULL DEFAULT 0,
  favorite INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, lecture_id)
);

CREATE TABLE IF NOT EXISTS lecture_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lecture_id INTEGER NOT NULL REFERENCES lectures(id) ON DELETE CASCADE,
  at_sec REAL NOT NULL DEFAULT 0,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS file_opens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  opened_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  href TEXT,
  read_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reciters (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL DEFAULT '',
  style_ar TEXT NOT NULL DEFAULT '',
  style_en TEXT NOT NULL DEFAULT '',
  photo_url TEXT,
  base_url TEXT NOT NULL DEFAULT '',
  missing TEXT NOT NULL DEFAULT '',
  hidden INTEGER NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reciter_tracks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reciter_id INTEGER NOT NULL REFERENCES reciters(id) ON DELETE CASCADE,
  title_ar TEXT NOT NULL,
  title_en TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL,
  hidden INTEGER NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS anthems (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title_ar TEXT NOT NULL,
  title_en TEXT NOT NULL DEFAULT '',
  artist_ar TEXT NOT NULL DEFAULT '',
  artist_en TEXT NOT NULL DEFAULT '',
  youtube_id TEXT NOT NULL DEFAULT '',
  audio_url TEXT NOT NULL DEFAULT '',
  hidden INTEGER NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER REFERENCES subjects(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notebooks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER REFERENCES subjects(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notebook_pages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  notebook_id INTEGER NOT NULL REFERENCES notebooks(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0,
  paper TEXT NOT NULL DEFAULT 'ruled',
  html TEXT NOT NULL DEFAULT '',
  ink TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  subject_id INTEGER REFERENCES subjects(id) ON DELETE SET NULL,
  lesson_id INTEGER REFERENCES lessons(id) ON DELETE SET NULL,
  type TEXT NOT NULL DEFAULT 'mcq',
  difficulty TEXT NOT NULL DEFAULT 'medium',
  prompt TEXT NOT NULL,
  options TEXT NOT NULL DEFAULT '',
  answer TEXT NOT NULL DEFAULT '',
  explanation TEXT NOT NULL DEFAULT '',
  hidden INTEGER NOT NULL DEFAULT 0,
  term TEXT NOT NULL DEFAULT 'term1',
  created_by INTEGER,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS mistakes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question_id INTEGER,
  subject_id INTEGER,
  lesson_id INTEGER,
  prompt TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'mcq',
  options TEXT NOT NULL DEFAULT '',
  given TEXT NOT NULL DEFAULT '',
  correct TEXT NOT NULL DEFAULT '',
  explanation TEXT NOT NULL DEFAULT '',
  times INTEGER NOT NULL DEFAULT 1,
  first_at TEXT NOT NULL,
  last_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS exams (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER,
  lesson_id INTEGER,
  source TEXT NOT NULL DEFAULT 'subject',
  title TEXT NOT NULL,
  duration_min INTEGER NOT NULL DEFAULT 20,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS exam_questions (
  exam_id INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  question_id INTEGER NOT NULL,
  position INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS exam_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  exam_id INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  started_at TEXT NOT NULL,
  submitted_at TEXT,
  score REAL NOT NULL DEFAULT 0,
  total INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'open'
);

CREATE TABLE IF NOT EXISTS exam_answers (
  attempt_id INTEGER NOT NULL REFERENCES exam_attempts(id) ON DELETE CASCADE,
  question_id INTEGER NOT NULL,
  given TEXT NOT NULL DEFAULT '',
  is_correct INTEGER,
  score REAL NOT NULL DEFAULT 0,
  feedback TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS cards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER,
  front TEXT NOT NULL,
  back TEXT NOT NULL DEFAULT '',
  image_url TEXT,
  box INTEGER NOT NULL DEFAULT 1,
  due_at TEXT NOT NULL,
  reps INTEGER NOT NULL DEFAULT 0,
  lapses INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  last_at TEXT
);

CREATE TABLE IF NOT EXISTS dictionary (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  word TEXT NOT NULL,
  meaning TEXT NOT NULL DEFAULT '',
  example TEXT NOT NULL DEFAULT '',
  subject_id INTEGER,
  tag TEXT NOT NULL DEFAULT 'forgot',
  card_id INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS push_subs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  ua TEXT,
  created_at TEXT NOT NULL,
  fails INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS lesson_slots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  subject_id INTEGER,
  teacher TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  day INTEGER NOT NULL DEFAULT 0,
  start_min INTEGER NOT NULL DEFAULT 960,
  duration_min INTEGER NOT NULL DEFAULT 60,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notif_state (
  user_id INTEGER PRIMARY KEY,
  cards_next_at TEXT,
  cards_stage INTEGER NOT NULL DEFAULT 0,
  prayer_sent TEXT NOT NULL DEFAULT '',
  lesson_sent TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS prayer_cache (
  key TEXT PRIMARY KEY,
  times TEXT NOT NULL,
  fetched_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS mindmaps (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title_ar TEXT NOT NULL,
  title_en TEXT NOT NULL DEFAULT '',
  subject_id INTEGER,
  term TEXT NOT NULL DEFAULT 'term1',
  lesson TEXT NOT NULL DEFAULT '',
  image_path TEXT,
  kind TEXT NOT NULL DEFAULT 'image',
  hidden INTEGER NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS motivations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  image_path TEXT NOT NULL,
  caption_ar TEXT NOT NULL DEFAULT '',
  caption_en TEXT NOT NULL DEFAULT '',
  hidden INTEGER NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  title_ar TEXT NOT NULL,
  title_en TEXT NOT NULL DEFAULT '',
  note_ar TEXT NOT NULL DEFAULT '',
  note_en TEXT NOT NULL DEFAULT '',
  icon TEXT NOT NULL DEFAULT 'folder',
  sort INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS section_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  section_id INTEGER NOT NULL REFERENCES sections(id) ON DELETE CASCADE,
  title_ar TEXT NOT NULL,
  title_en TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'link',
  sort INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS schedule_tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  start_min INTEGER NOT NULL DEFAULT 540,
  duration_min INTEGER NOT NULL DEFAULT 60,
  subject_id INTEGER,
  title TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'normal',
  done INTEGER NOT NULL DEFAULT 0,
  moved_from TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER,
  body TEXT NOT NULL,
  image_url TEXT,
  hidden INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS post_comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  hidden INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS post_media (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER REFERENCES posts(id) ON DELETE CASCADE,
  comment_id INTEGER REFERENCES post_comments(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS inquiry_media (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  inquiry_id INTEGER NOT NULL REFERENCES inquiries(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS post_likes (
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE IF NOT EXISTS post_saves (
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE IF NOT EXISTS post_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER REFERENCES posts(id) ON DELETE CASCADE,
  comment_id INTEGER,
  user_id INTEGER NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  resolved INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS xp_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  points INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  image_path TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  actor_email TEXT,
  action TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS inquiries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'question',
  body TEXT NOT NULL,
  lecture_id INTEGER REFERENCES lectures(id) ON DELETE SET NULL,
  subject_id INTEGER REFERENCES subjects(id) ON DELETE SET NULL,
  page TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new',
  reply TEXT NOT NULL DEFAULT '',
  replied_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  replied_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS favorites (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  item_id INTEGER NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  href TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, kind, item_id)
);

CREATE INDEX IF NOT EXISTS idx_terms_subject ON terms(subject_id);
CREATE INDEX IF NOT EXISTS idx_units_term ON units(term_id);
CREATE INDEX IF NOT EXISTS idx_lessons_unit ON lessons(unit_id);
CREATE INDEX IF NOT EXISTS idx_files_lesson ON files(lesson_id);
CREATE INDEX IF NOT EXISTS idx_lectures_subject ON lectures(subject_id);
CREATE INDEX IF NOT EXISTS idx_progress_user ON lecture_progress(user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id);
`);

const now = () => new Date().toISOString();

/* ── settings helpers ─────────────────────────────────────────────── */
function getSetting(key, fallback = '') {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}
function setSetting(key, value) {
  db.prepare('INSERT INTO settings(key, value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, String(value));
}
const defaultSettings = {
  site_name: 'Bac Zone 2027',
  site_tagline_ar: 'اتعلم • راجع • حقق هدفك',
  site_tagline_en: 'Learn • Review • Achieve',
  accent: '#2563ff',
  site_logo: '/static/img/baczone-logo.png',
  allow_signups: '1',
  support_email: '',
};

function seed() {
  for (const [k, v] of Object.entries(defaultSettings)) {
    if (db.prepare('SELECT 1 FROM settings WHERE key = ?').get(k) === undefined) setSetting(k, v);
  }

  /* rebrand: Bac Zone 2027 — كحلي داكن / أزرق كهربائي / أبيض / ذهبي */
  if (getSetting('brand_baczone_v1') !== '1') {
    setSetting('site_name', 'Bac Zone 2027');
    setSetting('site_tagline_ar', 'اتعلم • راجع • حقق هدفك');
    setSetting('site_tagline_en', 'Learn • Review • Achieve');
    setSetting('accent', '#2563ff');
    if (!getSetting('site_logo')) setSetting('site_logo', '/static/img/baczone-logo.png');
    setSetting('brand_baczone_v1', '1');
    console.log('[brand] Bac Zone 2027 identity applied');
  }
  /* اللوجو الرسمي وصل من أحمد — بنحوّل الشكل المؤقت للوجو الحقيقي مرة واحدة */
  if (getSetting('brand_logo_v2') !== '1') {
    const cur = getSetting('site_logo');
    if (!cur || /baczone-logo\.svg$/.test(cur)) setSetting('site_logo', '/static/img/baczone-logo.png');
    setSetting('brand_logo_v2', '1');
  }

  const count = db.prepare('SELECT COUNT(*) AS c FROM subjects').get().c;
  if (count > 0) return;

  const subjects = [
    { slug: 'arabic', ar: 'اللغة العربية', en: 'Arabic', color: '#3b82f6', icon: 'pen' },
    { slug: 'history', ar: 'التاريخ', en: 'History', color: '#6366f1', icon: 'history' },
    { slug: 'english', ar: 'اللغة الإنجليزية', en: 'English', color: '#06b6d4', icon: 'globe' },
    { slug: 'physics', ar: 'الفيزياء', en: 'Physics', color: '#0ea5e9', icon: 'atom' },
  ];
  const insSub = db.prepare('INSERT INTO subjects(slug, name_ar, name_en, color, icon, sort) VALUES(?,?,?,?,?,?)');
  const insTerm = db.prepare('INSERT INTO terms(subject_id, name_ar, name_en, sort) VALUES(?,?,?,?)');
  subjects.forEach((s, i) => {
    const res = insSub.run(s.slug, s.ar, s.en, s.color, s.icon, i);
    const sid = Number(res.lastInsertRowid);
    insTerm.run(sid, 'الترم الأول', 'Term 1', 0);
    insTerm.run(sid, 'الترم الثاني', 'Term 2', 1);
  });
}

/* Column migrations for databases that were created before a feature existed. */
function ensureColumn(table, column, type) {
  const has = db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column);
  if (!has) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
}
ensureColumn('inquiries', 'contact', 'TEXT');
ensureColumn('users', 'recovery_hash', 'TEXT');
ensureColumn('users', 'recovery_at', 'TEXT');
ensureColumn('mistakes', 'type', "TEXT NOT NULL DEFAULT 'mcq'");
/* جدولة النشر: المحاضرات والملفات ممكن تتحفظ وتنشر لوحدها في وقت محدد. */
ensureColumn('files', 'publish_at', 'TEXT');
ensureColumn('lectures', 'publish_at', 'TEXT');

/* أكواد التفعيل: كود بيتولّد من الإدارة، الطالب بيدخله فياخد مدة عضوية. */
db.exec(`CREATE TABLE IF NOT EXISTS activation_codes (
  code TEXT PRIMARY KEY,
  days INTEGER NOT NULL DEFAULT 30,
  note TEXT NOT NULL DEFAULT '',
  revoked INTEGER NOT NULL DEFAULT 0,
  used_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  used_at TEXT,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);`);
ensureColumn('users', 'member_until', 'TEXT');

/* تقدّم «ذاكر والعب»: XP ومستويات وشارات وأخطاء ولوحة صدارة. */
db.exec(`CREATE TABLE IF NOT EXISTS game_profiles (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  xp INTEGER NOT NULL DEFAULT 0,
  games INTEGER NOT NULL DEFAULT 0,
  correct INTEGER NOT NULL DEFAULT 0,
  answered INTEGER NOT NULL DEFAULT 0,
  best_streak INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT
);`);
db.exec(`CREATE TABLE IF NOT EXISTS game_badges (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  badge TEXT NOT NULL,
  earned_at TEXT NOT NULL,
  PRIMARY KEY (user_id, badge)
);`);
db.exec(`CREATE TABLE IF NOT EXISTS game_mistakes (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question_id INTEGER NOT NULL,
  subject TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, question_id)
);`);

/* بينشر أي حاجة وقتها جه. بتتنادى عند التشغيل وكل دقيقة من السيرفر.
   مابتلمسش أي حاجة منشورة بالفعل ومابتلمسش أي صف مالوش publish_at. */
function publishDue() {
  const t = now();
  const out = { lectures: 0, files: 0 };
  try {
    out.lectures = db.prepare("UPDATE lectures SET published = 1 WHERE published = 0 AND publish_at IS NOT NULL AND publish_at <> '' AND publish_at <= ?").run(t).changes;
  } catch (e) { console.error('[schedule] lectures:', e && e.message); }
  try {
    out.files = db.prepare("UPDATE files SET published = 1 WHERE published = 0 AND publish_at IS NOT NULL AND publish_at <> '' AND publish_at <= ?").run(t).changes;
  } catch (e) { console.error('[schedule] files:', e && e.message); }
  if (out.lectures || out.files) console.log('[schedule] published: lectures +' + out.lectures + ', files +' + out.files);
  return out;
}
ensureColumn('lectures', 'term', "TEXT NOT NULL DEFAULT 'term1'");
ensureColumn('lectures', 'chapter_id', 'INTEGER');
ensureColumn('lectures', 'sort', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('lectures', 'external_url', 'TEXT');
ensureColumn('ai_messages', 'image_path', "TEXT NOT NULL DEFAULT ''");
ensureColumn('teachers', 'site_url', 'TEXT');
/* 'top' = المدرس المميز (⭐ الأفضل) ويظهر أول القائمة */
ensureColumn('teachers', 'tier', "TEXT NOT NULL DEFAULT ''");
/* صورة القناة الرسمية على يوتيوب (بتتحمّل من يوتيوب نفسه، مش مرفوعة عندنا) */
ensureColumn('teachers', 'avatar_url', "TEXT NOT NULL DEFAULT ''");
/* ملزمة المدرس (PDF) اللي بتظهر كزر جنب اسمه */
ensureColumn('teachers', 'booklet_url', "TEXT NOT NULL DEFAULT ''");
ensureColumn('lecture_progress', 'watched_sec', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('files', 'term', "TEXT NOT NULL DEFAULT 'term1'");
ensureColumn('questions', 'image', 'TEXT');
ensureColumn('questions', 'bank_id', 'TEXT');
ensureColumn('questions', 'term', "TEXT NOT NULL DEFAULT 'term1'");
ensureColumn('anthems', 'image_url', 'TEXT');
ensureColumn('users', 'notif_prayer', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('users', 'notif_lessons', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('users', 'notif_cards', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('users', 'notif_motivation', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('users', 'avatar_path', 'TEXT');
ensureColumn('notif_state', 'motivation_sent', 'TEXT');
ensureColumn('motivations', 'placement', "TEXT NOT NULL DEFAULT 'home'");
ensureColumn('users', 'prayer_mode', "TEXT NOT NULL DEFAULT 'auto'");
ensureColumn('users', 'prayer_lat', 'REAL');
ensureColumn('users', 'prayer_lon', 'REAL');
ensureColumn('users', 'prayer_place', "TEXT NOT NULL DEFAULT 'سنفا'");
ensureColumn('users', 'prayer_manual', "TEXT NOT NULL DEFAULT ''");
ensureColumn('users', 'quiet_from', 'INTEGER NOT NULL DEFAULT 1320');
ensureColumn('users', 'quiet_to', 'INTEGER NOT NULL DEFAULT 420');
ensureColumn('users', 'tz', "TEXT NOT NULL DEFAULT 'Africa/Cairo'");
ensureColumn('notif_state', 'content_lecture', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('notif_state', 'content_file', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('notif_state', 'content_init', 'INTEGER NOT NULL DEFAULT 0');

/* Teacher lectures (physics by three teachers, Arabic by محمد رمضان): each set is
   seeded once, idempotent on youtube_id. */
function seedTeacherLectures(modulePath, flagKey) {
  const { SUBJECT_SLUG, TEACHERS, sec } = require(modulePath);

  /* The seed is idempotent on youtube_id and runs on every boot, so a lecture that
     disappears is put back. A lecture deleted from the admin panel is remembered in
     deleted_lecture_ids and never comes back. */
  const deleted = new Set(String(getSetting('deleted_lecture_ids') || '').split(',').map((x) => x.trim()).filter(Boolean));

  const subject = db.prepare('SELECT * FROM subjects WHERE slug = ?').get(SUBJECT_SLUG);
  if (!subject) return;
  const terms = db.prepare('SELECT id, sort FROM terms WHERE subject_id = ? ORDER BY sort, id').all(subject.id);
  if (!terms.length) return;
  const termIdFor = (key) => (terms.find((t) => (key === 'term2' ? t.sort === 1 : t.sort === 0)) || terms[0]).id;

  const chapterFor = (termId, name, sort) => {
    const found = db.prepare('SELECT id, sort FROM units WHERE term_id = ? AND TRIM(name_ar) = ? LIMIT 1').get(termId, name);
    if (found) {
      /* an explicit sort in the seed keeps the خانات in a fixed order whatever
         order the teachers are listed in */
      if (Number.isInteger(sort) && Number(found.sort) !== sort) {
        db.prepare('UPDATE units SET sort = ? WHERE id = ?').run(sort, found.id);
      }
      return Number(found.id);
    }
    const sortRow = db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM units WHERE term_id = ?').get(termId);
    const res = db.prepare('INSERT INTO units(term_id, name_ar, name_en, sort) VALUES(?,?,?,?)')
      .run(termId, name, name, Number.isInteger(sort) ? sort : sortRow.n);
    return Number(res.lastInsertRowid);
  };

  const ins = db.prepare(`INSERT INTO lectures(teacher_id, subject_id, chapter_id, title, description, youtube_id, external_url, duration_sec, sort, published, term, created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`);
  let added = 0;
  TEACHERS.forEach((t) => {
    let teacher = db.prepare('SELECT * FROM teachers WHERE TRIM(name) = ? LIMIT 1').get(t.name);
    if (!teacher) {
      const res = db.prepare('INSERT INTO teachers(name, subject_id, channel_url, site_url, grade, term, tier, created_at) VALUES(?,?,?,?,?,?,?,?)')
        .run(t.name, subject.id, t.channel_url || '', t.site_url || '', '2 Bac', 'term1', t.tier || '', now());
      teacher = { id: Number(res.lastInsertRowid) };
    } else {
      db.prepare("UPDATE teachers SET channel_url = COALESCE(NULLIF(channel_url, ''), ?), site_url = COALESCE(NULLIF(site_url, ''), ?), tier = COALESCE(NULLIF(?, ''), tier) WHERE id = ?")
        .run(t.channel_url || '', t.site_url || '', t.tier || '', teacher.id);
    }
    t.chapters.forEach((ch) => {
      const termKey = ch.term || 'term1';
      const chapterId = chapterFor(termIdFor(termKey), ch.name, ch.sort);
      ch.items.forEach((item, i) => {
        const [title, dur, yt] = item;
        if (deleted.has(yt)) return;
        if (db.prepare('SELECT 1 FROM lectures WHERE youtube_id = ?').get(yt)) return;
        ins.run(teacher.id, subject.id, chapterId, title, '', yt, null, sec(dur), i + 1, 1, termKey, now());
        added += 1;
      });
    });
  });
  if (added) console.log(`[seed] added ${added} lecture(s) for ${SUBJECT_SLUG}`);
  setSetting(flagKey, '1');
}

function seedLectures() {
  /* الاسم الظاهر بيتغيّر قبل السيد عشان السيد يلاقي نفس المدرس مش يعمل واحد جديد */
  renameFullmarkTeacher();
  /* one-off: the paid platform card is no longer wanted, and must not come back */
  if (getSetting('lectures_platform_removed') !== '1') {
    db.prepare("DELETE FROM lectures WHERE external_url IS NOT NULL AND external_url <> ''").run();
    setSetting('lectures_platform_removed', '1');
  }
  seedTeacherLectures('./lectures-seed', 'lectures_seeded_v2');
  seedTeacherLectures('./arabic-seed', 'arabic_lectures_seeded_v1');
  seedTeacherLectures('./history-seed', 'history_lectures_seeded_v1');
  seedTeacherLectures('./masdar-seed', 'masdar_lectures_seeded_v1');
  seedTeacherLectures('./english-seed', 'english_lectures_seeded_v1');
  require('./lost-world-seed').seedLostWorld(db, getSetting, setSetting, now);
  try { require('./history-pages-seed').seedHistoryPages(db, now); } catch (e) { console.error('[seed] history pages', e && e.message); }
  try { require('./motivation-images-seed').seedMotivationImages(db, now); } catch (e) { console.error('[seed] motivation images', e && e.message); }
  /* محمد صلاح: خانة واحدة اسمها «روائع الأدب» بترتيب المنهج، والمراجعات والتأسيس في خاناتهم،
     و«زيد بن أرقم» برّه. بننقل المحاضرات الموجودة بدل ما نمسحها عشان تقدّم الطلاب ما يضيعش. */
  if (getSetting('salah_section_v2') !== '1') {
    const salah = db.prepare("SELECT * FROM teachers WHERE TRIM(name) = 'محمد صلاح'").get();
    const subject = db.prepare("SELECT id FROM subjects WHERE slug = 'arabic'").get();
    if (salah && subject) {
      const term = db.prepare('SELECT id FROM terms WHERE subject_id = ? ORDER BY sort, id LIMIT 1').get(subject.id);
      if (term) {
        const unitFor = (name, sort) => {
          let u = db.prepare('SELECT id FROM units WHERE term_id = ? AND TRIM(name_ar) = ? ORDER BY id LIMIT 1').get(term.id, name);
          if (u) { db.prepare('UPDATE units SET sort = ? WHERE id = ?').run(sort, u.id); return Number(u.id); }
          const r = db.prepare('INSERT INTO units(term_id, name_ar, name_en, sort) VALUES(?,?,?,?)').run(term.id, name, name, sort);
          return Number(r.lastInsertRowid);
        };
        const lit = unitFor('روائع الأدب', 0);
        const rev = unitFor('المراجعات', 1);
        const nahw = unitFor('تأسيس النحو', 2);
        const plan = {
          gylGlHFadmo: [lit, 'قصة الأرض', 1],
          k0hYZh2P_u4: [lit, 'قصة كفاح طيبة', 2],
          '9HPehEfPWqY': [lit, 'قصة عودة الروح', 3],
          hvqGyNibVdk: [lit, 'قصة حكايات الغريب', 4],
          vigQbRS47wM: [rev, 'مراجعة شهر أكتوبر — المراجعة الشهرية الأولى', 1],
          _lxUvqHJvzU: [rev, 'مراجعة الشهر الثاني', 2],
          '1l6-MzGJ5DA': [nahw, 'المحاضرة التأسيسية في النحو', 1],
        };
        const mine = db.prepare('SELECT id, youtube_id FROM lectures WHERE teacher_id = ? ORDER BY id').all(salah.id);
        const kept = new Set();
        mine.forEach((row) => {
          const want = plan[row.youtube_id];
          if (!want || kept.has(row.youtube_id)) {
            db.prepare('DELETE FROM lectures WHERE id = ?').run(row.id);
            return;
          }
          kept.add(row.youtube_id);
          db.prepare('UPDATE lectures SET chapter_id = ?, title = ?, sort = ? WHERE id = ?').run(want[0], want[1], want[2], row.id);
        });
        Object.keys(plan).forEach((yt) => {
          if (kept.has(yt)) return;
          db.prepare(`INSERT INTO lectures(teacher_id, subject_id, chapter_id, title, description, youtube_id, external_url, duration_sec, sort, published, term, created_at)
            VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
            .run(salah.id, subject.id, plan[yt][0], plan[yt][1], '', yt, null, 0, plan[yt][2], 1, 'term1', now());
        });
        const gone = new Set(String(getSetting('deleted_lecture_ids') || '').split(',').map((x) => x.trim()).filter(Boolean));
        gone.add('ekKogeriUJg');
        setSetting('deleted_lecture_ids', Array.from(gone).join(','));
        ['الأدب والنصوص', 'النصوص', 'روائع الأدب'].forEach((name) => {
          db.prepare(`DELETE FROM units WHERE TRIM(name_ar) = ? AND id NOT IN (SELECT DISTINCT chapter_id FROM lectures WHERE chapter_id IS NOT NULL)`).run(name);
        });
      }
    }
    setSetting('salah_section_v2', '1');
  }
  /* خانة لكل مدرس لوحده: أي خانة فيها محاضرات لأكتر من مدرس بتتنسخ لكل مدرس
     عشان «روائع الأدب» بتاعة صلاح تبقى منفصلة عن بتاعة رمضان، ومايتلخبطوش. */
  if (getSetting('teacher_chapters_v1') !== '1') {
    const units = db.prepare('SELECT id, term_id, name_ar, name_en, sort FROM units').all();
    units.forEach((u) => {
      const groups = db.prepare('SELECT teacher_id, COUNT(*) AS c FROM lectures WHERE chapter_id = ? GROUP BY teacher_id ORDER BY c DESC, teacher_id').all(u.id);
      if (groups.length < 2) return;
      groups.slice(1).forEach((g) => {
        const r = db.prepare('INSERT INTO units(term_id, name_ar, name_en, sort) VALUES(?,?,?,?)').run(u.term_id, u.name_ar, u.name_en, u.sort);
        const newId = Number(r.lastInsertRowid);
        if (g.teacher_id === null) db.prepare('UPDATE lectures SET chapter_id = ? WHERE chapter_id = ? AND teacher_id IS NULL').run(newId, u.id);
        else db.prepare('UPDATE lectures SET chapter_id = ? WHERE chapter_id = ? AND teacher_id = ?').run(newId, u.id, g.teacher_id);
      });
    });
    /* «النصوص» و«الأدب والنصوص» اسمهم الصح «روائع الأدب» */
    db.prepare("UPDATE units SET name_ar = 'روائع الأدب', name_en = 'Literary classics' WHERE TRIM(name_ar) IN ('النصوص', 'الأدب والنصوص')").run();
    setSetting('teacher_chapters_v1', '1');
  }

  applyArabicReviews();
  applyArabicTextsMerge();
  applyTeacherContentChapters();
  /* booklets written from each lecture's own explanation (src/booklets) */
  require('./booklets-seed').seedLectureBooklets(db, config, now);
  removeSeededBooklets();
  /* files pulled from the teachers' own lecture pages + the platform chapter */
  require('./files-seed').seedFiles(db, config, now);
  /* الدهبي: المنهج كامل للترم الأول (٣ وحدات + مراجعات + تقييمات)، وأي فيديو تاني بره */
  if (getSetting('eldahaby_full_v1') !== '1') {
    const seed = require('./history-seed');
    const dahabi = db.prepare("SELECT * FROM teachers WHERE TRIM(name) = 'أحمد الدهبي'").get();
    const subject = db.prepare("SELECT id FROM subjects WHERE slug = 'history'").get();
    if (dahabi && subject) {
      const term = db.prepare('SELECT id FROM terms WHERE subject_id = ? ORDER BY sort, id LIMIT 1').get(subject.id);
      const wanted = {};
      seed.TEACHERS.filter((x) => x.name === 'أحمد الدهبي').forEach((T) => {
        T.chapters.forEach((ch) => {
          ch.items.forEach((it, i) => { wanted[it[2]] = { chapter: ch.name, chapterSort: ch.sort || 0, title: it[0], sort: i + 1 }; });
        });
      });
      const unitFor = (name, sort) => {
        const found = db.prepare(`SELECT u.id FROM units u JOIN lectures le ON le.chapter_id = u.id
          WHERE le.teacher_id = ? AND TRIM(u.name_ar) = ? LIMIT 1`).get(dahabi.id, name);
        if (found) { db.prepare('UPDATE units SET sort = ? WHERE id = ?').run(sort, found.id); return Number(found.id); }
        const r = db.prepare('INSERT INTO units(term_id, name_ar, name_en, sort) VALUES(?,?,?,?)').run(term.id, name, name, sort);
        return Number(r.lastInsertRowid);
      };
      const mine = db.prepare('SELECT id, youtube_id FROM lectures WHERE teacher_id = ? ORDER BY id').all(dahabi.id);
      const kept = new Set();
      mine.forEach((row) => {
        const want = wanted[row.youtube_id];
        if (!want || kept.has(row.youtube_id)) { db.prepare('DELETE FROM lectures WHERE id = ?').run(row.id); return; }
        kept.add(row.youtube_id);
        const uid = unitFor(want.chapter, want.chapterSort);
        db.prepare('UPDATE lectures SET chapter_id = ?, title = ?, sort = ? WHERE id = ?').run(uid, want.title, want.sort, row.id);
      });
      Object.keys(wanted).forEach((yt) => {
        if (kept.has(yt)) return;
        const w = wanted[yt];
        const uid = unitFor(w.chapter, w.chapterSort);
        db.prepare(`INSERT INTO lectures(teacher_id, subject_id, chapter_id, title, description, youtube_id, external_url, duration_sec, sort, published, term, created_at)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).run(dahabi.id, subject.id, uid, w.title, '', yt, null, 0, w.sort, 1, 'term1', now());
      });
      /* خاناته القديمة اللي فضيت تتشال */
      db.prepare('DELETE FROM units WHERE id NOT IN (SELECT DISTINCT chapter_id FROM lectures WHERE chapter_id IS NOT NULL)').run();
    }
    setSetting('eldahaby_full_v1', '1');
  }

  /* أفاتار المدرسين الجدد (٢٠٢٧) */
  if (getSetting('teacher_avatars_v2') !== '1') {
    const avatars2 = {"أحمد غنيم": "https://yt3.googleusercontent.com/se3sWYC3oNd5rGoWmMaplGM5JZUDL4HRqK_xZIcLzWad9gFmKpYko8jJ0-l2tTADsdsqICHd-2c=s176-c-k-c0x00ffffff-no-rj", "عبدالحميد حامد — Fullmark": "https://yt3.googleusercontent.com/lWGpx-kA5BS_HkqJujnCIpLX6gh5Tgo0LSN3HfnFELGkj9BJdkG0PVkIsWkcNX1ln9OO9Rjwww=s176-c-k-c0x00ffffff-no-rj", "More English": "https://yt3.googleusercontent.com/bgtpSgOJ1NV0s3kGURO0jln2EkSM_TCIjdnCgdpSsSJbYuoKu_GvRPgDrJG1i7UOaoM2BYntOQ=s176-c-k-c0x00ffffff-no-rj", "عبدالله الشهاوي": "https://yt3.googleusercontent.com/KaKcXCLwWCYX1XUzbrBUeZ-vdu8mXHgwQLIVGBlmFgbEq8LdoiT0pvb6JuMIqCA49v0iFX8kjQ=s176-c-k-c0x00ffffff-no-rj", "عبدالله الشافعي": "https://yt3.googleusercontent.com/PP1ZQuBB5d46vkztLStOi8XrRO066gNDgVz8pJ_NEFa_tFjZ56j2y9ed_HOlzDfkoa7I29F0B8Q=s176-c-k-c0x00ffffff-no-rj", "محمد ضياء": "https://yt3.googleusercontent.com/rw1I0GLbOZDMyi_iwDv85QPmezkvx2Syy87oVTqQNiOZwzvXDmI-kUueAjelK8hlT2DBECEkr_s=s176-c-k-c0x00ffffff-no-rj", "بروف إنجلش - السيد مصطفى": "https://yt3.googleusercontent.com/m_uTsZg2Fao54XwLwiIEGvCRpgyk2RdSz8hOgDgL_JcliPKgdv8Q-nPeeJSd-Jy6iL55zV4fFxA=s176-c-k-c0x00ffffff-no-rj", "عبدالله أبوالعلا": "https://yt3.googleusercontent.com/WgIBhIhpTRc2fPDNW-43y6I8IogiXYKkPQ5Pmi7258YuZa0nz6TXuXhpNMxNR_qoUGaL1fWf=s176-c-k-c0x00ffffff-no-rj"};
    const upd2 = db.prepare("UPDATE teachers SET avatar_url = ? WHERE TRIM(name) = ? AND (avatar_url IS NULL OR avatar_url = '')");
    Object.keys(avatars2).forEach((name) => { upd2.run(avatars2[name], name); });
    setSetting('teacher_avatars_v2', '1');
  }

  /* صورة كل مدرس: أفاتار قناته الرسمية على يوتيوب */
  if (getSetting('teacher_avatars_v1') !== '1') {
    const avatars = {"جمعة السيد": "https://yt3.googleusercontent.com/zItUR24SwmnSAT0pi830jbnVQK6xbjjUXYQE4WNBTyXhf1lZPFXMayHp0tgavRjXQ7UZLZpmo_c=s176-c-k-c0x00ffffff-no-rj", "محمد صلاح": "https://yt3.googleusercontent.com/n6aKylT58nhklS4o8jf34DgsTf_oU5bUixd6pmojCUf1m_jo-AAG7Ny8aG7aSnyHDA5Z7xRWXaI=s176-c-k-c0x00ffffff-no-rj", "محمد عبد المعبود": "https://yt3.googleusercontent.com/ytc/AIdro_ljVUgpcQpDaqUpWC1InEXY6ez0g7N74i4Zrym33dGWD7w=s176-c-k-c0x00ffffff-no-rj", "أحمد الدهبي": "https://yt3.googleusercontent.com/vUSs4XvKy7xEzDmRZ4IAE_QytUc7-p8YTyWwckUjtUs9whMWR5xfss35uubGZWUpw1TAz6V9gW0=s176-c-k-c0x00ffffff-no-rj", "أحمد عادل": "https://yt3.googleusercontent.com/wOiE8YbSkCc7gsYdAgT430XT3MO2T7-Sfuyg4CBc1VkpbAFChRhbkom70-1l0hx0KzbikGTiZA=s176-c-k-c0x00ffffff-no-rj", "رضا الفاروق": "https://yt3.googleusercontent.com/75hrm3Dqk5xOF9RTv9cR1eSlR58vHpurntP9QnwRfog1HqvGUvcPAuM2oIjbeqkoeT-MQ64O=s176-c-k-c0x00ffffff-no-rj"};
    const upd = db.prepare("UPDATE teachers SET avatar_url = ? WHERE TRIM(name) = ? AND (avatar_url IS NULL OR avatar_url = '')");
    Object.keys(avatars).forEach((name) => { upd.run(avatars[name], name); });
    setSetting('teacher_avatars_v1', '1');
  }

  /* عبد المعبود: ملخصات المحاضرات وإعلاناتها برّه — قسمه «مراجعات وورش» بس */
  if (getSetting('maaboud_reviews_v1') !== '1') {
    const seedP = require('./lectures-seed');
    const maaboud = db.prepare("SELECT * FROM teachers WHERE TRIM(name) = 'محمد عبد المعبود'").get();
    const subject = db.prepare("SELECT id FROM subjects WHERE slug = 'physics'").get();
    if (maaboud && subject) {
      const term = db.prepare('SELECT id FROM terms WHERE subject_id = ? ORDER BY sort, id LIMIT 1').get(subject.id);
      const wanted = {};
      seedP.TEACHERS.filter((x) => x.name === 'محمد عبد المعبود').forEach((T) => {
        T.chapters.forEach((ch) => { ch.items.forEach((it, i) => { wanted[it[2]] = { chapter: ch.name, title: it[0], sort: i + 1 }; }); });
      });
      let unit = db.prepare(`SELECT u.id FROM units u JOIN lectures le ON le.chapter_id = u.id
        WHERE le.teacher_id = ? AND TRIM(u.name_ar) = 'مراجعات وورش' LIMIT 1`).get(maaboud.id);
      if (!unit) {
        const r = db.prepare('INSERT INTO units(term_id, name_ar, name_en, sort) VALUES(?,?,?,?)').run(term.id, 'مراجعات وورش', 'Reviews & workshops', 0);
        unit = { id: Number(r.lastInsertRowid) };
      }
      const mine = db.prepare('SELECT id, youtube_id FROM lectures WHERE teacher_id = ? ORDER BY id').all(maaboud.id);
      const kept = new Set();
      mine.forEach((row) => {
        const w = wanted[row.youtube_id];
        if (!w || kept.has(row.youtube_id)) { db.prepare('DELETE FROM lectures WHERE id = ?').run(row.id); return; }
        kept.add(row.youtube_id);
        db.prepare('UPDATE lectures SET chapter_id = ?, title = ?, sort = ? WHERE id = ?').run(unit.id, w.title, w.sort, row.id);
      });
      Object.keys(wanted).forEach((yt) => {
        if (kept.has(yt)) return;
        const w = wanted[yt];
        db.prepare(`INSERT INTO lectures(teacher_id, subject_id, chapter_id, title, description, youtube_id, external_url, duration_sec, sort, published, term, created_at)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).run(maaboud.id, subject.id, unit.id, w.title, '', yt, null, 0, w.sort, 1, 'term1', now());
      });
      db.prepare('DELETE FROM units WHERE id NOT IN (SELECT DISTINCT chapter_id FROM lectures WHERE chapter_id IS NOT NULL)').run();
    }
    setSetting('maaboud_reviews_v1', '1');
  }

  /* ملازم المدرسين: زر «الملزمة» في خانة كل مدرس */
  if (getSetting('teacher_booklets_v1') !== '1') {
    db.prepare("UPDATE teachers SET booklet_url = ? WHERE TRIM(name) = ?")
      .run('/static/booklets/dahaby-history-term1.pdf', 'أحمد الدهبي');
    setSetting('teacher_booklets_v1', '1');
  }

  /* صور باقي المدرسين: أفاتار قنواتهم الرسمية على يوتيوب */
  if (getSetting('teacher_avatars_v2') !== '1') {
    const more = {"دكتور انجلش": "https://yt3.googleusercontent.com/FrYWqdLWxJYvtRx-A-bQ5LRV4TJ5507-RWsOpR13Ye1Vvv4Z5xMgAr-UVf4xPGlSuRpLy03xCA=s176-c-k-c0x00ffffff-no-rj", "حسام خليل": "https://yt3.googleusercontent.com/QNxsILgizXcNcRwdFEWoRTZJVU52_Phr5o7NGegB5SXYEs6ehZZbRUmPXo0nz8C7AL389JpHYw=s176-c-k-c0x00ffffff-no-rj", "انجلشاوي": "https://yt3.googleusercontent.com/Sz-2VfzbmCGRDtAFDqf3Cnqh_CFR2DkTTYuDREa3iPrn9ZDFESCxbBIVeYWQmIKC_Ea9j-7vCA=s176-c-k-c0x00ffffff-no-rj", "حسن رضوان": "https://yt3.googleusercontent.com/j9Ec1H5Iu0946pSHmUjOTntpH8P1S4lcyRJch5-pLqsBd_gGFXSU68DxzCiU21gBvJqX8GWgXko=s176-c-k-c0x00ffffff-no-rj", "عمرو رجب": "https://yt3.googleusercontent.com/QUZDP7S7ImPFax8imQDmWx136WKPBX20b9cQwK--ZsyPFdLxVSc-kOgiS4UUEOScgigOQTW0ibM=s176-c-k-c0x00ffffff-no-rj", "فارس العناني": "https://yt3.googleusercontent.com/5ZXTvhsf9e4wB_LGjUG3t9fSwXVWY0GEeTK89tVbu1g1DKrL-CdWI7CRy01PBQvr7W3reOa9yg=s176-c-k-c0x00ffffff-no-rj", "عادل بسيوني": "https://yt3.googleusercontent.com/rwDU5jX2lBLPqgJ7v3jh-loETWUENhbdqXNWoPmH4wHE6EYQE1MhxH5XRYvTnA4vRkXDSgxvmA=s176-c-k-c0x00ffffff-no-rj", "عبقري لغة": "https://yt3.googleusercontent.com/fwOMHsXFis4DFiaJTfnvfiNy_uv2deQZcj0i0lOgLDjCGhsIGM5ibb6q4_2QZ0BGxvXu8YYB=s176-c-k-c0x00ffffff-no-rj", "مستر انجلش": "https://yt3.googleusercontent.com/7oiQ4fyC5dKW6AzwGl0MvNkHkyLEnyvsKRGXs3epsuxuBfXgzhsl4Fgo4abCkwjg31xoQLnfOoI=s176-c-k-c0x00ffffff-no-rj", "محمد رمضان": "https://yt3.googleusercontent.com/aqZPRZTUIWS4ET0TALmtxPvzSp4VJQcfQ8k4i_KlaeJkGjb5bu25MmUMq-2L3-fUPzAjBh7gew=s176-c-k-c0x00ffffff-no-rj"};
    const upd = db.prepare("UPDATE teachers SET avatar_url = ? WHERE TRIM(name) = ? AND (avatar_url IS NULL OR avatar_url = '')");
    Object.keys(more).forEach((name) => { upd.run(more[name], name); });
    db.prepare("UPDATE teachers SET avatar_url = ? WHERE TRIM(name) = ? AND (avatar_url IS NULL OR avatar_url = '')")
      .run('https://yt3.ggpht.com/CRzkETOMzOB7XV6Z2XOYXFYgn5mrKGq0M6U54LlkuOCNLicKhzknE20N5ztO4_a2KxryNFWrXw=s176-c-k-c0x00ffffff-no-rj', 'علوم الأرض والتاريخ');
    setSetting('teacher_avatars_v2', '1');
  }

  applySeedOrder();
  /* اسم «النصوص» الصح «روائع الأدب» — بعد كل خطوات الدمج عشان مايرجعش تاني */
  db.prepare("UPDATE units SET name_ar = 'روائع الأدب', name_en = 'Literary classics' WHERE TRIM(name_ar) IN ('النصوص', 'الأدب والنصوص')").run();
  ensureTerm2BookletUnit();
  ensureFreshLectures();
  ensureUnitDedup();
  try { require('./tricks-seed').ensureTricks(db, now); } catch (e) { console.error('[seed] subject tricks', e && e.message); }
  ensureBatchLectures();
  ensureTeacherExpansion();
  ensureEhabAnwar();
  ensureMohamedElsaeed();
  ensureTeacherChannels();
  ensureNewTeachers();
  ensureTeacherChannels2();
  dropCheckAccounts();
  dropCheckAttempts();
  dropEmptyUploadLesson();
  recheckEmptyLesson103();
  placeMaaboudMergedFile();
  placeEnglishMergedFile();
  diagUnitsOnce();
  dedupeMaaboudLessonOne();
  dropDuplicateEnglishFileRecord();
  dropResurrectedEnglishBooklets();
  dropBrokenFullmarkLecture();
  spaceCleanup();
  /* النماذج الثابتة بعد ما بنك الأسئلة يتحمّل بالكامل */
  try { require('./exam-models').ensureExamModels(db, now); } catch (e) { console.error('[seed] exam models', e && e.message); }
}

/* في وحدة «مراجعة عبد المعبود — الفصل الثاني» فيه درس «درس 1» مكرر مرتين (58 و59).
   بنسيب اللي عليه ملفات/محاضرات (أو الأصغر ترتيبًا) ونشيل التاني **لو فاضي تمامًا**. */
function dedupeMaaboudLessonOne() {
  if (getSetting('maaboud_lesson1_dedupe_v1') === '1') return;
  const unit = db.prepare(`SELECT u.id FROM units u JOIN terms t ON t.id = u.term_id JOIN subjects s ON s.id = t.subject_id
    WHERE s.slug = 'physics' AND TRIM(u.name_ar) = 'مراجعة عبد المعبود — الفصل الثاني' ORDER BY t.sort DESC LIMIT 1`).get();
  if (!unit) { setSetting('maaboud_lesson1_dedupe_v1', '1'); return; }
  const rows = db.prepare("SELECT id, name_ar, sort FROM lessons WHERE unit_id = ? AND TRIM(name_ar) LIKE 'درس 1 —%' ORDER BY sort, id").all(unit.id);
  if (rows.length < 2) { console.log('[cleanup] lesson-1 duplicate: none (count ' + rows.length + ')'); setSetting('maaboud_lesson1_dedupe_v1', '1'); return; }
  const info = rows.map((r) => ({
    id: r.id, sort: r.sort, name: r.name_ar,
    files: db.prepare('SELECT id FROM files WHERE lesson_id = ? ORDER BY id').all(r.id).map((f) => f.id),
    lectures: Number(db.prepare('SELECT COUNT(*) AS c FROM lectures WHERE lesson_id = ?').get(r.id).c || 0),
  }));
  const keep = info.find((x) => x.files.length || x.lectures) || info[0];
  const keepFiles = new Set(keep.files);
  let removed = 0;
  info.forEach((x) => {
    if (x.id === keep.id) return;
    if (x.lectures) return;
    /* بنشيل بس لو كل ملفاته موجودة أصلًا في الدرس اللي بنسيبه (مفيش محتوى فريد) */
    if (x.files.some((f) => !keepFiles.has(f))) return;
    db.prepare('DELETE FROM lessons WHERE id = ?').run(x.id);
    removed += 1;
  });
  const left = Number(db.prepare('SELECT COUNT(*) AS c FROM lessons WHERE unit_id = ?').get(unit.id).c || 0);
  console.log('[cleanup] lesson-1 duplicate: ' + JSON.stringify(info) + ' kept ' + keep.id + ', removed ' + removed + ', unit lessons now ' + left);
  if (removed) setSetting('maaboud_lesson1_dedupe_v1', '1');
}

/* في أول درس بوحدة الإنجليزي كان الملف الواحد مرفوع مرتين: صفّين (f/26 و f/32) على نفس
   المسار على السيرفر بنفس الحجم. بنشيل الصف الزيادة من قاعدة البيانات **بس** — البايتات
   على الديسك مبتتلمسش خالص، لأن f/26 لسه بيشاور على نفس الملف. */
function dropDuplicateEnglishFileRecord() {
  if (getSetting('en_dup_file_record_v1') === '1') return;
  const KEEP = 26;
  const DROP = 32;
  const cols = 'id, lesson_id, subject_id, stored_path, size, title_ar, original_name, published';
  const keep = db.prepare('SELECT ' + cols + ' FROM files WHERE id = ?').get(KEEP);
  const drop = db.prepare('SELECT ' + cols + ' FROM files WHERE id = ?').get(DROP);
  if (!keep || !drop) {
    console.log('[cleanup] en dup file: keep=' + Boolean(keep) + ', drop=' + Boolean(drop) + ' (nothing to do)');
    return;
  }
  const samePath = Boolean(keep.stored_path) && keep.stored_path === drop.stored_path;
  const sameSize = Number(keep.size) === Number(drop.size);
  const sameLesson = keep.lesson_id != null && keep.lesson_id === drop.lesson_id;
  if (!samePath || !sameSize || !sameLesson) {
    console.log('[cleanup] en dup file: skipped — samePath=' + samePath + ', sameSize=' + sameSize + ', sameLesson=' + sameLesson
      + ' | keep ' + JSON.stringify(keep) + ' | drop ' + JSON.stringify(drop));
    return;
  }
  db.prepare('DELETE FROM lecture_files WHERE file_id = ?').run(DROP);
  try { db.prepare('DELETE FROM file_opens WHERE file_id = ?').run(DROP); } catch (e) {}
  db.prepare('DELETE FROM files WHERE id = ?').run(DROP);
  /* الكاش بتاع صفحات PDF للصف المشيل — بيتولد تاني لو احتاجه، مش ملف مصدر */
  try { fs.rmSync(path.join(config.dataDir, 'pdfpages', String(DROP)), { recursive: true, force: true }); } catch (e) {}
  /* تحقق: الملف على الديسك لسه موجود وبيتقرا، وكام صفحة، وكام صف فاضل في الدرس */
  const full = path.join(config.dataDir, String(keep.stored_path));
  let onDisk = false;
  let bytes = 0;
  try { const st = fs.statSync(full); onDisk = true; bytes = st.size; } catch (e) {}
  let pages = 0;
  try {
    const out = require('child_process').execFileSync(process.env.PDFINFO_PATH || 'pdfinfo', [full], { encoding: 'utf8', timeout: 20000 });
    const m = /Pages:\s+(\d+)/i.exec(String(out || ''));
    pages = m ? Number(m[1]) : 0;
  } catch (e) {}
  const left = db.prepare('SELECT id, original_name, size FROM files WHERE lesson_id = ? ORDER BY id').all(keep.lesson_id);
  const sharing = Number(db.prepare('SELECT COUNT(*) AS c FROM files WHERE stored_path = ?').get(keep.stored_path).c || 0);
  console.log('[cleanup] en dup file: kept ' + KEEP + ', removed row ' + DROP + ' (disk untouched) | lesson ' + keep.lesson_id
    + ' files now ' + JSON.stringify(left) + ' | rows sharing the path ' + sharing
    + ' | disk exists=' + onDisk + ' bytes=' + bytes + ' pdf pages=' + pages + ' published=' + keep.published);
  setSetting('en_dup_file_record_v1', '1');
}

/* ملازم الإنجليزي القديمة (اللي رسم الحروف فيها مكسور) اتشالت من لستة السيد،
   بس البووت اللي نزل قبل التعديل رجّعها بصفوف جديدة (133–137). بنشيل الصفوف دي
   مرة واحدة بالمسار بالظبط، من غير أي لمس لملفات الريبو. */
function dropResurrectedEnglishBooklets() {
  if (getSetting('en_booklet_rows_v1') === '1') return;
  const paths = [
    'uploads/files/booklet-EWeD5Es0AQc.pdf',
    'uploads/files/booklet-ez2KeO9RBRM.pdf',
    'uploads/files/booklet-tJz95l1Z_og.pdf',
    'uploads/files/booklet-TR-yWnVbA-g.pdf',
    'uploads/files/booklet-cSXvUclDLsA.pdf',
  ];
  const english = db.prepare("SELECT id FROM subjects WHERE slug = 'english'").get();
  if (!english) return;
  const marks = paths.map(() => '?').join(',');
  const rows = db.prepare('SELECT id, stored_path, size, lesson_id FROM files WHERE stored_path IN (' + marks + ') AND (subject_id = ? OR subject_id IS NULL)')
    .all(...paths, english.id);
  const removed = [];
  rows.forEach((r) => {
    db.prepare('DELETE FROM lecture_files WHERE file_id = ?').run(r.id);
    try { db.prepare('DELETE FROM file_opens WHERE file_id = ?').run(r.id); } catch (e) {}
    db.prepare('DELETE FROM files WHERE id = ?').run(r.id);
    removed.push(r.id);
  });
  const left = db.prepare("SELECT id, stored_path FROM files WHERE subject_id = ? AND stored_path LIKE 'uploads/files/booklet-%' ORDER BY id").all(english.id);
  const lessonIds = Array.from(new Set(rows.map((r) => r.lesson_id).filter((x) => x != null)));
  const lessonLeft = lessonIds.length
    ? db.prepare('SELECT id FROM files WHERE lesson_id = ? ORDER BY id').all(lessonIds[0]).map((f) => f.id)
    : [];
  console.log('[cleanup] en booklet rows: found ' + rows.length + ' removed ' + JSON.stringify(removed)
    + ' | english booklet rows left ' + left.length + ' | english lesson ' + (lessonIds[0] || '-') + ' files now ' + JSON.stringify(lessonLeft));
  setSetting('en_booklet_rows_v1', '1');
}

/* محاضرة اتسجلت بمعرّف يوتيوب ناقص (V5LeNiyl5s — ١٠ حروف بدل ١١) فطلعت بلا عنوان وفيديو مكسور.
   البذرة اتصلحت للمعرّف الصح، وده بيشيل الصف الغلط مرة واحدة. */
function dropBrokenFullmarkLecture() {
  if (getSetting('fullmark_broken_lecture_v1') === '1') return;
  const row = db.prepare("SELECT id, title, chapter_id FROM lectures WHERE youtube_id = 'V5LeNiyl5s'").get();
  if (!row) { setSetting('fullmark_broken_lecture_v1', '1'); return; }
  db.prepare("DELETE FROM lectures WHERE id = ?").run(row.id);
  const fixed = db.prepare("SELECT id, title FROM lectures WHERE youtube_id = 'V5LePNiyl5s'").get();
  const teacher = db.prepare("SELECT COUNT(*) AS c FROM lectures l JOIN teachers t ON t.id = l.teacher_id WHERE TRIM(t.name) IN ('Fullmark In English', 'عبدالحميد حامد — Fullmark')").get();
  console.log('[cleanup] removed broken lecture ' + row.id + " (youtube_id V5LeNiyl5s) — fixed row present " + Boolean(fixed)
    + ', Fullmark lectures now ' + (teacher ? teacher.c : 0));
  setSetting('fullmark_broken_lecture_v1', '1');
}

/* اسم المدرس الظاهر للطلاب: «عبدالحميد حامد — Fullmark» بدل الاسم التجاري لوحده.
   لو السيد كان عمل مدرس تاني بالاسم الجديد، بننقل محاضراته ونشيل الفاضي. */
function renameFullmarkTeacher() {
  if (getSetting('fullmark_rename_v1') === '1') return;
  const NEW_NAME = 'عبدالحميد حامد — Fullmark';
  const oldT = db.prepare("SELECT id FROM teachers WHERE TRIM(name) = 'Fullmark In English'").get();
  if (!oldT) { setSetting('fullmark_rename_v1', '1'); return; }
  const newT = db.prepare('SELECT id FROM teachers WHERE TRIM(name) = ?').get(NEW_NAME);
  if (!newT) {
    db.prepare('UPDATE teachers SET name = ? WHERE id = ?').run(NEW_NAME, oldT.id);
    const n = db.prepare('SELECT COUNT(*) AS c FROM lectures WHERE teacher_id = ?').get(oldT.id);
    console.log('[cleanup] renamed teacher ' + oldT.id + ' → ' + NEW_NAME + ' (lectures ' + (n ? n.c : 0) + ')');
    setSetting('fullmark_rename_v1', '1');
    return;
  }
  if (Number(newT.id) === Number(oldT.id)) { setSetting('fullmark_rename_v1', '1'); return; }
  const oldCount = Number(db.prepare('SELECT COUNT(*) AS c FROM lectures WHERE teacher_id = ?').get(oldT.id).c || 0);
  const newCount = Number(db.prepare('SELECT COUNT(*) AS c FROM lectures WHERE teacher_id = ?').get(newT.id).c || 0);
  let moved = 0;
  if (newCount === 0) moved = Number(db.prepare('UPDATE lectures SET teacher_id = ? WHERE teacher_id = ?').run(newT.id, oldT.id).changes) || 0;
  let removed = false;
  if (oldCount === moved) { db.prepare('DELETE FROM teachers WHERE id = ?').run(oldT.id); removed = true; }
  console.log('[cleanup] merged Fullmark teacher: kept ' + newT.id + ', old ' + oldT.id + ' removed=' + removed + ', lectures moved ' + moved);
  setSetting('fullmark_rename_v1', '1');
}

/* تشخيص مؤقت: يطبع وحدات الإنجليزي ودروسها، ووحدات عبد المعبود ودروسها — مرة واحدة بس. */
function diagUnitsOnce() {
  if (getSetting('diag_units_v1') === '1') return;
  try {
    const en = db.prepare("SELECT id FROM subjects WHERE slug = 'english'").get();
    if (en) {
      db.prepare('SELECT u.id, u.name_ar, t.name_ar AS term FROM units u JOIN terms t ON t.id = u.term_id WHERE t.subject_id = ? ORDER BY t.sort, u.sort, u.id').all(en.id).forEach((u) => {
        const ls = db.prepare('SELECT id, name_ar, sort FROM lessons WHERE unit_id = ? ORDER BY sort, id').all(u.id);
        const fs2 = Number(db.prepare('SELECT COUNT(*) AS c FROM files f JOIN lessons l ON l.id = f.lesson_id WHERE l.unit_id = ?').get(u.id).c || 0);
        console.log('[diag] EN unit ' + u.id + ' | ' + u.term + ' | ' + u.name_ar + ' | files ' + fs2 + ' | lessons: '
          + ls.map((l) => l.id + ':' + String(l.name_ar).slice(0, 28) + '@' + l.sort).join(' ; '));
      });
    }
    const ph = db.prepare("SELECT id FROM subjects WHERE slug = 'physics'").get();
    if (ph) {
      db.prepare("SELECT u.id, u.name_ar, t.name_ar AS term FROM units u JOIN terms t ON t.id = u.term_id WHERE t.subject_id = ? AND (u.name_ar LIKE '%عبد المعبود%' OR u.name_ar LIKE '%مذكرات%') ORDER BY t.sort, u.sort").all(ph.id).forEach((u) => {
        const ls = db.prepare('SELECT id, name_ar, sort FROM lessons WHERE unit_id = ? ORDER BY sort, id').all(u.id);
        const lc = Number(db.prepare('SELECT COUNT(*) AS c FROM lectures WHERE chapter_id = ?').get(u.id).c || 0);
        console.log('[diag] PH unit ' + u.id + ' | ' + u.term + ' | ' + u.name_ar + ' | lectures ' + lc + ' | lessons: '
          + ls.map((l) => l.id + ':' + String(l.name_ar).slice(0, 30) + '@' + l.sort).join(' ; '));
      });
    }
  } catch (e) { console.log('[diag] failed ' + (e && e.message)); }
  setSetting('diag_units_v1', '1');
}

/* الملف المدموج بتاع الإنجليزي f/130 نزل غلط في «مذكرات المنصة» بتاعة الفيزياء (درس 114).
   بننقله لوحدة «مذكرات المنصة» بتاعة الإنجليزي اللي فيها ملازم الوحدات (English-01..05)،
   وبعدين نشيل الدرس الفاضي 114 من الفيزياء. الملف نفسه مش بيتلمس. */
function placeEnglishMergedFile() {
  if (getSetting('english_merged_file_v1') === '1') return;
  const FILE_ID = 130;
  const file = db.prepare('SELECT id, lesson_id, subject_id, title_ar FROM files WHERE id = ?').get(FILE_ID);
  if (!file) { console.log('[cleanup] english merged file: file ' + FILE_ID + ' missing'); setSetting('english_merged_file_v1', '1'); return; }
  const english = db.prepare("SELECT id FROM subjects WHERE slug = 'english'").get();
  if (!english) return;
  /* الوحدة الصح: «مذكرات المنصة» في الإنجليزي اللي فيها دروس English-0x */
  const terms = db.prepare('SELECT id FROM terms WHERE subject_id = ? ORDER BY sort, id').all(english.id);
  let target = null, targetCount = 0;
  terms.forEach((t) => {
    db.prepare('SELECT id FROM units WHERE term_id = ? AND TRIM(name_ar) = ?').all(t.id, 'مذكرات المنصة').forEach((u) => {
      const n = Number(db.prepare("SELECT COUNT(*) AS c FROM lessons WHERE unit_id = ? AND name_ar LIKE 'English-0%'").get(u.id).c || 0);
      if (n > targetCount) { target = u.id; targetCount = n; }
    });
  });
  if (!target) {
    /* لو مفيش وحدة فيها English-0x، ناخد أول «مذكرات المنصة» في الإنجليزي */
    for (const t of terms) {
      const u = db.prepare('SELECT id FROM units WHERE term_id = ? AND TRIM(name_ar) = ? ORDER BY sort, id LIMIT 1').get(t.id, 'مذكرات المنصة');
      if (u) { target = u.id; break; }
    }
  }
  if (!target) { console.log('[cleanup] english merged file: no English «مذكرات المنصة» unit'); return; }
  const LESSON = 'English — Units 1–5 (٩٦ صفحة)';
  let lesson = db.prepare('SELECT id FROM lessons WHERE unit_id = ? AND TRIM(name_ar) = ? LIMIT 1').get(target, LESSON);
  if (!lesson) {
    const n = Number(db.prepare('SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM lessons WHERE unit_id = ?').get(target).n || 1);
    const r = db.prepare('INSERT INTO lessons(unit_id, name_ar, name_en, description, sort) VALUES(?,?,?,?,?)')
      .run(target, LESSON, 'English — Units 1–5', '', n);
    lesson = { id: Number(r.lastInsertRowid) };
  }
  const oldLesson = file.lesson_id;
  db.prepare('UPDATE files SET lesson_id = ?, subject_id = ? WHERE id = ?').run(lesson.id, english.id, FILE_ID);
  /* الدرس القديم 114 في الفيزياء بيتشال لو بقى فاضي */
  let removed = false, keptReason = '';
  if (oldLesson) {
    const ol = db.prepare('SELECT unit_id FROM lessons WHERE id = ?').get(oldLesson);
    const unitRow = ol ? db.prepare('SELECT u.name_ar, s.slug FROM units u JOIN terms t ON t.id = u.term_id JOIN subjects s ON s.id = t.subject_id WHERE u.id = ?').get(ol.unit_id) : null;
    const leftFiles = Number(db.prepare('SELECT COUNT(*) AS c FROM files WHERE lesson_id = ?').get(oldLesson).c || 0);
    const leftLecs = Number(db.prepare('SELECT COUNT(*) AS c FROM lectures WHERE lesson_id = ?').get(oldLesson).c || 0);
    const inPhysics = unitRow && unitRow.slug === 'physics';
    if (inPhysics && leftFiles === 0 && leftLecs === 0) {
      db.prepare('DELETE FROM lessons WHERE id = ?').run(oldLesson);
      removed = true;
    } else {
      keptReason = ' (kept: physics=' + Boolean(inPhysics) + ', files ' + leftFiles + ', lectures ' + leftLecs + ')';
    }
  }
  const fileNow = db.prepare('SELECT lesson_id, subject_id FROM files WHERE id = ?').get(FILE_ID);
  const unitLessons = Number(db.prepare('SELECT COUNT(*) AS c FROM lessons WHERE unit_id = ?').get(target).c || 0);
  console.log('[cleanup] english merged file: unit ' + target + ' (English-0x lessons ' + targetCount + '), lesson ' + lesson.id
    + ', file lesson_id=' + (fileNow && fileNow.lesson_id) + ', subject_id=' + (fileNow && fileNow.subject_id)
    + ', old lesson ' + oldLesson + ' removed=' + removed + keptReason + ', unit lessons=' + unitLessons);
  if (removed || !oldLesson) setSetting('english_merged_file_v1', '1');
}

/* الملف المدموج f/129 لازم يبقى في وحدة «مراجعة عبد المعبود — الفصل الثاني» في الترم الثاني،
   في درس مستقل بترتيب 0. أي وحدة بنفس الاسم في الترم الأول بتتشال بعد ما ننقل الملف منها
   (ومبنمسحش أي ملف، ومبنمسحش وحدة فيها ملفات تانية). */
function placeMaaboudMergedFile() {
  if (getSetting('maaboud_merged_file_v1') === '1') return;
  const NAME = 'مراجعة عبد المعبود — الفصل الثاني';
  const LESSON = 'المراجعة الكاملة — الدروس ٦–١١ (٧٥ صفحة)';
  const FILE_ID = 129;
  const subject = db.prepare("SELECT id FROM subjects WHERE slug = 'physics'").get();
  if (!subject) return;
  const terms = db.prepare('SELECT id, sort FROM terms WHERE subject_id = ? ORDER BY sort, id').all(subject.id);
  const t1 = (terms.find((t) => t.sort === 0) || terms[0] || {}).id;
  const t2 = (terms.find((t) => t.sort === 1) || terms[1] || {}).id;
  if (!t1 || !t2) return;
  const twin = db.prepare('SELECT id FROM units WHERE term_id = ? AND TRIM(name_ar) = ? ORDER BY id LIMIT 1').get(t2, NAME);
  if (!twin) { console.log('[cleanup] merged file: no term-2 unit, nothing done'); return; }
  const file = db.prepare('SELECT id, lesson_id FROM files WHERE id = ?').get(FILE_ID);
  if (!file) { console.log('[cleanup] merged file: file ' + FILE_ID + ' missing'); return; }
  /* درس مستقل بترتيب 0 في أول الوحدة */
  let lesson = db.prepare('SELECT id FROM lessons WHERE unit_id = ? AND TRIM(name_ar) = ? LIMIT 1').get(twin.id, LESSON);
  if (!lesson) {
    const r = db.prepare('INSERT INTO lessons(unit_id, name_ar, name_en, description, sort) VALUES(?,?,?,?,?)')
      .run(twin.id, LESSON, 'Full review — lessons 6-11', '', 0);
    lesson = { id: Number(r.lastInsertRowid) };
  }
  db.prepare('UPDATE lessons SET sort = 0 WHERE id = ?').run(lesson.id);
  db.prepare('UPDATE files SET lesson_id = ? WHERE id = ?').run(lesson.id, FILE_ID);
  /* أي درس فاضي اتساب من محاولة تنضيف قديمة («ملازم ومراجعات») بيتشال لو مش عليه حاجة */
  let stray = 0;
  db.prepare('SELECT id FROM lessons WHERE unit_id = ? AND TRIM(name_ar) = ?').all(twin.id, 'ملازم ومراجعات').forEach((row) => {
    if (Number(row.id) === Number(lesson.id)) return;
    const fs2 = Number(db.prepare('SELECT COUNT(*) AS c FROM files WHERE lesson_id = ?').get(row.id).c || 0);
    const lc2 = Number(db.prepare('SELECT COUNT(*) AS c FROM lectures WHERE lesson_id = ?').get(row.id).c || 0);
    if (fs2 || lc2) return;
    db.prepare('DELETE FROM lessons WHERE id = ?').run(row.id);
    stray += 1;
  });
  /* شيل أي نسخة من الوحدة في الترم الأول — بشرط إنها مفيهاش ملفات غير f/129 */
  const dupes = db.prepare('SELECT id FROM units WHERE term_id = ? AND TRIM(name_ar) = ?').all(t1, NAME);
  let removed = 0, skipped = 0;
  dupes.forEach((u) => {
    const others = Number(db.prepare(`SELECT COUNT(*) AS c FROM files f JOIN lessons l ON l.id = f.lesson_id
      WHERE l.unit_id = ? AND f.id <> ?`).get(u.id, FILE_ID).c || 0);
    if (others) { skipped += 1; console.log('[cleanup] merged file: term-1 unit ' + u.id + ' kept, has ' + others + ' other file(s)'); return; }
    db.prepare('DELETE FROM units WHERE id = ?').run(u.id);
    removed += 1;
  });
  const left = Number(db.prepare('SELECT COUNT(*) AS c FROM units WHERE term_id = ? AND TRIM(name_ar) = ?').get(t1, NAME).c || 0);
  const twinLessons = Number(db.prepare('SELECT COUNT(*) AS c FROM lessons WHERE unit_id = ?').get(twin.id).c || 0);
  const twinLectures = Number(db.prepare('SELECT COUNT(*) AS c FROM lectures WHERE chapter_id = ?').get(twin.id).c || 0);
  const fileNow = db.prepare('SELECT lesson_id FROM files WHERE id = ?').get(FILE_ID);
  console.log('[cleanup] merged file: lesson ' + lesson.id + ', stray empty lessons removed=' + stray + ', file lesson_id=' + (fileNow && fileNow.lesson_id)
    + ', term-1 units removed=' + removed + ' (skipped ' + skipped + ', left ' + left + ')'
    + ', twin lessons=' + twinLessons + ', twin lectures=' + twinLectures);
  if (!left) setSetting('maaboud_merged_file_v1', '1');
}

/* تأكيد تاني للدرس الفاضي 103 (لو التنضيف الأول ما اشتغلش لسبب): بيتشيك تاني مرة،
   وبيمسح بس لو لسه فاضي تمامًا. لو بقى عليه حاجة بيسيبه ويكتب حالته. */
function recheckEmptyLesson103() {
  if (getSetting('empty_lesson_103_recheck_v1') === '1') return;
  const row = db.prepare('SELECT id, name_ar FROM lessons WHERE id = 103').get();
  if (!row) { console.log('[cleanup] lesson 103: already gone'); setSetting('empty_lesson_103_recheck_v1', '1'); return; }
  const files = Number(db.prepare('SELECT COUNT(*) AS c FROM files WHERE lesson_id = 103').get().c || 0);
  const lecs = Number(db.prepare('SELECT COUNT(*) AS c FROM lectures WHERE lesson_id = 103').get().c || 0);
  if (files === 0 && lecs === 0) {
    db.prepare('DELETE FROM lessons WHERE id = 103').run();
    console.log('[cleanup] lesson 103: removed now (was still empty)');
  } else {
    console.log('[cleanup] lesson 103: kept, files ' + files + ', lectures ' + lecs);
  }
  setSetting('empty_lesson_103_recheck_v1', '1');
}

/* درس زيادة من مسار الرفع: صف فاضي بلا أي ملف ولا محاضرة في وحدة «أساسيات اللغة».
   بيتشال مرة واحدة، وبشرط إنه فاضي فعلًا، وبعد ما نتأكد إن الدرس اللي بعده والملفات سليمة. */
function dropEmptyUploadLesson() {
  if (getSetting('empty_upload_lesson_cleanup_v1') === '1') return;
  const row = db.prepare('SELECT id, unit_id, name_ar FROM lessons WHERE id = 103').get();
  if (!row) { setSetting('empty_upload_lesson_cleanup_v1', '1'); return; }
  const files = Number(db.prepare('SELECT COUNT(*) AS c FROM files WHERE lesson_id = 103').get().c || 0);
  const lecs = Number(db.prepare('SELECT COUNT(*) AS c FROM lectures WHERE lesson_id = 103').get().c || 0);
  const nameOk = /أساسيات اللغة/.test(String(row.name_ar || ''));
  if (files || lecs || !nameOk) {
    console.log('[cleanup] lesson 103 kept (files ' + files + ', lectures ' + lecs + ', nameOk ' + nameOk + ')');
    return;
  }
  db.prepare('DELETE FROM lessons WHERE id = 103').run();
  const still = db.prepare('SELECT COUNT(*) AS c FROM lessons WHERE id = 103').get().c;
  const next = db.prepare('SELECT id, name_ar FROM lessons WHERE id = 104').get();
  const f122 = db.prepare('SELECT id FROM files WHERE id = 122').get();
  console.log('[cleanup] lesson 103 removed=' + (still === 0) + ', lesson 104 present=' + Boolean(next) + ', file 122 present=' + Boolean(f122));
  if (still === 0) setSetting('empty_upload_lesson_cleanup_v1', '1');
}

/* محاولات امتحان عملها الوكيل وقت الفحص على الموقع الحقيقي — بتتشال مرة واحدة
   بالمعرّف بالظبط، ومش بتلمس أي محاولة طالب. */
function dropCheckAttempts() {
  if (getSetting('lex_check_attempts_cleanup_v1') === '1') return;
  const has = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='lecture_exam_attempts'").get();
  if (!has) return;
  const ids = ['a_2ca40e270f3b7176e2', 'a_3ad9e3700c39e4a1a0'];
  let removed = 0;
  ids.forEach((id) => {
    try { removed += Number(db.prepare('DELETE FROM lecture_exam_attempts WHERE id = ?').run(id).changes || 0); } catch (e) {}
  });
  setSetting('lex_check_attempts_cleanup_v1', '1');
  if (removed) console.log('[cleanup] removed ' + removed + ' check attempt(s)');
}

/* حساب الفحص اللي بيتعمل من الوكيل للاختبار (ai.check.*@example.com) بيتشال تلقائيًا،
   مرة واحدة، وبشرط إنه مش مشرف. مش بيمس أي حساب طالب حقيقي. */
function dropCheckAccounts() {
  if (getSetting('ai_check_cleanup_v1') === '1') return;
  let removed = 0;
  try {
    const rows = db.prepare("SELECT id, email, role FROM users WHERE lower(email) LIKE 'ai.check.%@example.com'").all();
    rows.forEach((u) => {
      if (u.role === 'admin') return;
      try {
        const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map((t) => t.name);
        tables.forEach((t) => {
          if (t === 'users') return;
          const cols = db.prepare('PRAGMA table_info(' + t + ')').all().map((c) => c.name);
          if (cols.indexOf('user_id') === -1) return;
          try { db.prepare('DELETE FROM ' + t + ' WHERE user_id = ?').run(u.id); } catch (e) {}
        });
        db.prepare('DELETE FROM users WHERE id = ?').run(u.id);
        removed += 1;
      } catch (e) { console.error('[cleanup] check account', e && e.message); }
    });
  } catch (e) { console.error('[cleanup] check accounts', e && e.message); }
  setSetting('ai_check_cleanup_v1', '1');
  if (removed) console.log('[cleanup] removed ' + removed + ' check account(s)');
}

/* محاضرات جديدة من قنوات المدرسين، كل واحدة في خانتها الصح.
   بتشتغل كل مرة الموقع يقوم: لو الفيديو مش موجود بتضيفه، ولو موجود في خانة عامة
   («دروس جديدة» / «المراجعات» / «تقييمات الوزارة») بتنقله لخانته الصح.
   مفيش أي مسح لأي محاضرة. */
/* دمج الخانات المكررة: نفس الاسم في نفس الترم بيبقى خانة واحدة.
   بننقل المحاضرات والدروس من النسخ المكررة للنسخة الأقدم، وبعدين نمسح النسخة
   بس لو طلعت فاضية فعلاً (صفر دروس + صفر محاضرات). مفيش أي فيديو أو ملف بيتشال. */
function ensureUnitDedup() {
  const SLUGS = ['history', 'arabic', 'english', 'physics'];
  /* توحيد إملاء أسماء الوحدات: «التانية/الثانية» و«التالتة/الثالثة» خانة واحدة */
  const CANON = {
    'الوحدة الاولى': 'الوحدة الأولى', 'الوحدة الاولي': 'الوحدة الأولى', 'الوحدة الأولى': 'الوحدة الأولى',
    'الوحدة التانية': 'الوحدة الثانية', 'الوحدة الثانية': 'الوحدة الثانية',
    'الوحدة التالتة': 'الوحدة الثالثة', 'الوحدة الثالثة': 'الوحدة الثالثة',
    'الوحدة الرابعة': 'الوحدة الرابعة',
  };
  const canonUnit = (name) => {
    const t = String(name || '').trim().replace(/\s+/g, ' ');
    return CANON[t] || t;
  };
  const done = new Set(String(getSetting('unit_dedup_v2') || '').split(',').map((x) => x.trim()).filter(Boolean));
  let moved = 0, removed = 0;
  SLUGS.forEach((slug) => {
    if (done.has(slug)) return;
    const subject = db.prepare('SELECT id FROM subjects WHERE slug = ?').get(slug);
    if (!subject) return;
    db.prepare('SELECT id FROM terms WHERE subject_id = ? ORDER BY sort, id').all(subject.id).forEach((t) => {
      const groups = new Map();
      db.prepare('SELECT id, name_ar FROM units WHERE term_id = ? ORDER BY id').all(t.id).forEach((u) => {
        const key = canonUnit(u.name_ar);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(u);
      });
      groups.forEach((list) => {
        if (list.length < 2) return;
        const keep = list[0];
        const wantName = canonUnit(keep.name_ar);
        if (wantName !== String(keep.name_ar || '').trim()) db.prepare('UPDATE units SET name_ar = ? WHERE id = ?').run(wantName, keep.id);
        list.slice(1).forEach((dup) => {
          const mv = db.prepare('UPDATE lectures SET chapter_id = ? WHERE chapter_id = ?').run(keep.id, dup.id);
          moved += Number(mv.changes) || 0;
          db.prepare('UPDATE lessons SET unit_id = ? WHERE unit_id = ?').run(keep.id, dup.id);
          const left = db.prepare(`SELECT (SELECT COUNT(*) FROM lessons WHERE unit_id = ?) AS l,
            (SELECT COUNT(*) FROM lectures WHERE chapter_id = ?) AS lec`).get(dup.id, dup.id);
          if (Number(left.l) === 0 && Number(left.lec) === 0) {
            db.prepare('DELETE FROM units WHERE id = ?').run(dup.id);
            removed += 1;
          }
        });
      });
    });
    done.add(slug);
  });
  setSetting('unit_dedup_v2', Array.from(done).join(','));
  if (moved || removed) console.log('[cleanup] units deduped: moved ' + moved + ' lecture(s), removed ' + removed + ' empty unit(s)');
}

function ensureFreshLectures() {
  const FRESH = [
    /* فيزياء — محمد عبد المعبود */
    { teacher: 'محمد عبد المعبود', term: 0, unit: 'الفصل الثاني', unitSort: 1, items: [
      ['الحركة التوافقية البسيطة | قانون هوك وتبادل الطاقة | فيزياء 2 بكالوريا — المحاضرة 13', 'vB16Zn6QHRE'],
      ['البندول الزنبركي | محاضرة 14 | 2 بكالوريا | أ/ محمد عبد المعبود', 'SIlbtv57UC8'],
      ['البندول البسيط | المحاضرة 15 | 2 بكالوريا 2027 | أ/ محمد عبد المعبود', 'YoRCfQ7RXo0'],
    ] },
    { teacher: 'محمد عبد المعبود', term: 0, unit: 'مراجعات وورش', unitSort: 0, items: [
      ['الورشة الرابعة فيزياء (شرح وحل) 2 بكالوريا — الدروس 10 - 11 - 12 | أ/ محمد عبد المعبود', 'exjOVI4GVgM'],
    ] },
    /* تاريخ — أحمد غنيم */
    { teacher: 'أحمد غنيم', term: 0, unit: 'المراجعات', unitSort: 3, items: [
      ['اول 33 درجة من امتحان التاريخ بقوا في جيبك | لطلاب تانية بكالوريا — مراجعة ربع مشكل', 'VKngFo7P1DE'],
    ] },
    { teacher: 'أحمد غنيم', term: 0, unit: 'اكسب مع غنيم', unitSort: 8, items: [
      ['اكسب مع غنيم | تحدي تاريخ تانية بكالوريا على 1000 جنيه | الحلقة 2', 'xxrhO0J5uHw'],
      ['اكسب مع غنيم | تحدي تاريخ تانية بكالوريا على 1000 جنيه | الحلقة 3', 'N-x1Ig_Fmzk'],
      ['اكسب مع غنيم | تحدي تاريخ تانية بكالوريا على 1000 جنيه | الحلقة 4', 'I2G4NmiWs5M'],
    ] },
    /* تاريخ — جمعة السيد */
    { teacher: 'جمعة السيد', term: 0, unit: 'دروس متنوعة', unitSort: 2, items: [
      ['موقع مصر الجيوسياسي | ليه مصر مميزة عن أي دولة عربية إسلامية تانية ايه السر؟ | تاريخ 2 بكالوريا', 'HJzcqkG5xYM'],
    ] },
    /* تاريخ — أحمد الدهبي */
    { teacher: 'أحمد الدهبي', term: 0, unit: 'الوحدة الأولى', unitSort: 0, items: [
      ['اهم تريكات بناء الدولة المصرية الحديثة | تاريخ تانية بكالوريا 2027', 'ygBfuei9YVA'],
    ] },
    { teacher: 'أحمد الدهبي', term: 0, unit: 'الوحدة التانية', unitSort: 1, items: [
      ['سياسات الاحتلال في العصر الحديث | تاريخ تانية بكالوريا 2027 — الوحدة التانية', 'LwM8CzG0HuU'],
    ] },
    { teacher: 'أحمد الدهبي', term: 0, unit: 'الوحدة التالتة', unitSort: 2, items: [
      ['درس مرتكزات الدور المصرى اقليميا | تاريخ تانية بكالوريا 2027', '6GPzi3gF2-Q'],
      ['درس دور مصر في دعم حركات التحرر الوطني | تاريخ تانية بكالوريا 2027', 'SYtL7goxGmU'],
    ] },
    /* تاريخ — أحمد عادل */
    { teacher: 'أحمد عادل', term: 0, unit: 'الوحدة الرابعة', unitSort: 3, items: [
      ['إزاي ثورة في فرنسا تقلّب أوروبا؟ | بداية الوحدة الرابعة — تانية بكالوريا 2027', '6IARuG9X-W4'],
    ] },
    { teacher: 'أحمد عادل', term: 0, unit: 'المراجعات', unitSort: 3, items: [
      ['مراجعة الوحدة التالتة كاملة | تاريخ تانية بكالوريا 2027 | المؤرخ أحمد عادل', 'qoyQHSaswQw'],
    ] },
    /* تاريخ — جمعة السيد */
    { teacher: 'جمعة السيد', term: 0, unit: 'المراجعات', unitSort: 3, items: [
      ['مراجعة الترم الأول كامل | تاريخ وطني تانية بكالوريا 2027', 'wL5cCA6DSJs'],
    ] },
    { teacher: 'جمعة السيد', term: 0, unit: 'الوحدة التانية', unitSort: 1, items: [
      ['ليه بريطانيا أجبرت الملك فاروق على تعيين مصطفى النحاس في ٤ فبراير ١٩٤٢ | تاريخ تانية بكالوريا', 'iP61IpNW9Rc'],
    ] },
    { teacher: 'أحمد عادل', term: 0, unit: 'دروس متنوعة', unitSort: 2, items: [
      ['إيه العلاقة بين الهكسوس وماتش الأرجنتين؟ | التاريخ الوطنى — تانية بكالوريا 2027', 'nyyhTKdyNLU'],
    ] },
    /* إنجليزي — مستر انجلش */
    { teacher: 'مستر انجلش', term: 0, unit: 'Unit 6', unitSort: 10, items: [
      ['شرح جرامر Unit 6 Reported Speech | إنجليزي تانية بكالوريا الترم الثاني 2027', 'goeZyvhuyI8'],
      ['شرح جرامر Unit 6 Lesson 2 | إنجليزي تانية بكالوريا الترم الثاني 2027', 'LXioci7YBWc'],
    ] },
    /* إنجليزي — عبقري لغة */
    { teacher: 'عبقري لغة', term: 0, unit: 'المراجعات', unitSort: 6, items: [
      ['حكاية القصة شابتر 2&3 | قصة 2 بكالوريا — مراجعة نوفمبر | عبقري لغة 2027', 'jC0ybQpEyJ4'],
      ['حكاية كلمات Unit2+3 | مراجعة نوفمبر تانية بكالوريا | عبقري لغة ٢٠٢٧', 'yoR3KL8jzQ4'],
    ] },
    /* إنجليزي — انجلشاوي: نفس سلسلة ملخص الوحدة الأولى اللي على المنصة، الوحدة الثانية */
    { teacher: 'انجلشاوي', term: 0, unit: 'ملخصات', unitSort: 5, items: [
      ['ملخص الوحدة الثانية — عيلة الافاضل (حفظ Unit 2 من أول السطر)', 'tbFIqAzHJXA'],
    ] },
    /* تاريخ — حسن رضوان */
    { teacher: 'حسن رضوان', term: 0, unit: 'المراجعات', unitSort: 3, items: [
      ['المحاضرة الثالثة — الفصل الثالث: مراجعة نص المنهج | تاريخ وطني بكالوريا', 'k6jut-QDTYI'],
    ] },
    /* عربي — رضا الفاروق (force: المحاضرة كانت متسجلة قبل كده في خانة تانية) */
    { teacher: 'رضا الفاروق', term: 0, unit: 'تأسيس', unitSort: 6, force: true, items: [
      ['أساسيات النحو كاملة في محاضرة واحدة | تأسيس نحو للبكالوريا والثانوية 2027', 'vcENgInooHU'],
    ] },
  ];
  const GENERIC = new Set(['دروس جديدة', 'المراجعات', 'تقييمات الوزارة']);
  let added = 0, moved = 0;
  FRESH.forEach((spec) => {
    const teacher = db.prepare('SELECT id, subject_id FROM teachers WHERE TRIM(name) = ? LIMIT 1').get(spec.teacher);
    if (!teacher || !teacher.subject_id) return;
    const termRow = db.prepare('SELECT id FROM terms WHERE subject_id = ? ORDER BY sort, id').all(teacher.subject_id)[spec.term];
    if (!termRow) return;
    let unit = db.prepare('SELECT id FROM units WHERE term_id = ? AND TRIM(name_ar) = ? LIMIT 1').get(termRow.id, spec.unit);
    if (!unit) {
      const r = db.prepare('INSERT INTO units(term_id, name_ar, name_en, sort) VALUES(?,?,?,?)')
        .run(termRow.id, spec.unit, spec.unit, spec.unitSort);
      unit = { id: Number(r.lastInsertRowid) };
    }
    spec.items.forEach(([title, yt]) => {
      if (!yt) return;
      const row = db.prepare(`SELECT le.id, le.chapter_id, u.name_ar AS chapter
        FROM lectures le LEFT JOIN units u ON u.id = le.chapter_id WHERE le.youtube_id = ? LIMIT 1`).get(yt);
      if (row) {
        /* موجود بالفعل: ننقله لخانته الصح بس لو كان في خانة عامة */
        if (Number(row.chapter_id) !== Number(unit.id) && (spec.force || !row.chapter_id || GENERIC.has(String(row.chapter || '').trim()))) {
          db.prepare('UPDATE lectures SET chapter_id = ?, published = 1 WHERE id = ?').run(unit.id, row.id);
          moved += 1;
        }
        return;
      }
      const sortRow = db.prepare('SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM lectures WHERE chapter_id = ?').get(unit.id);
      db.prepare(`INSERT INTO lectures(teacher_id, subject_id, chapter_id, title, description, youtube_id, external_url, duration_sec, sort, published, term, created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(teacher.id, teacher.subject_id, unit.id, title, '', yt, null, 0, sortRow.n, 1, spec.term === 1 ? 'term2' : 'term1', now());
      added += 1;
    });
  });
  if (added || moved) console.log('[seed] fresh lectures: +' + added + ', moved ' + moved);
}


/* ── دفعة محاضرات يوتيوب (تانية بكالوريا 2027) ───────────────────────
   فيزياء/تاريخ/إنجليزي، لكل فيديو خانته الصح. idempotent على youtube_id،
   محمية بفلاج، ومبتلمسش أي محاضرة أو مدرس موجود. */
function ensureBatchLectures() {
  if (getSetting('batch_lectures_v1') === '1') return;
  const BATCH = [
    /* فيزياء — باب ١ و٢ */
    { subject: 'physics', teacher: 'أشرف حسام', unit: 'المراجعات', items: [
      ['مراجعة الوحدة الأولى فيزياء تانية بكالوريا 2027 | م. أشرف حسام', 'RynSuoxlUUA'],
      ['ورشة حل تقييمات الوزارة — مراجعة امتحان شهر أكتوبر | فيزياء تانية بكالوريا 2027', '9I5TJyskt_c'],
    ] },
    { subject: 'physics', teacher: 'دكتور كيرلس', unit: 'الفصل الأول', items: [
      ['معسكر البكالوريا — الفصل الأول كاملًا: شرح وقوانين وحل | د. كيرلس', '0O_-IoA8yJs'],
    ] },
    { subject: 'physics', teacher: 'محمود مجدي', unit: 'الفصل الثاني', items: [
      ['ورشة النص الأول من الفصل الثاني | فيزياء تانية بكالوريا', '1eWsyR3w_XA'],
    ] },
    { subject: 'physics', teacher: 'وائل عبد المولى', unit: 'الفصل الثاني', items: [
      ['مراجعة الفصل الثاني وحل نص الفصل الثاني | فيزياء تانية بكالوريا 2027', 'VvYiIMee7gE'],
    ] },

    /* تاريخ */
    { subject: 'history', teacher: 'مهاب سلامة', unit: 'المراجعات', items: [
      ['أفضل مراجعة تاريخ تانية بكالوريا — شرح المنهج كامل', 'mXpAYZGzXT4'],
    ] },
    { subject: 'history', teacher: 'نادر جورج', unit: 'الوحدة الأولى', items: [
      ['مراجعة الوحدة الأولى (تقفيل الوحدة) | تاريخ وطني تانية بكالوريا 2027', 'uk6TLXE5qxM'],
    ] },
    { subject: 'history', teacher: 'نادر جورج', unit: 'الوحدة التانية', items: [
      ['مراجعة الوحدة التانية | تاريخ وطني تانية بكالوريا', 'D8qPFAJrLHI'],
    ] },
    { subject: 'history', teacher: 'نادر جورج', unit: 'حل التقييمات', items: [
      ['مراجعة 90 سؤالًا من تقييمات الوزارة | تاريخ تانية بكالوريا 2027', 'TG312weHc1o'],
    ] },
    { subject: 'history', teacher: 'إبراهيم بحيري', unit: 'الوحدة التالتة', items: [
      ['مراجعة الوحدة الثالثة | تاريخ وطني تانية بكالوريا 2027', '3LxOnFZtGGU'],
    ] },

    /* إنجليزي */
    { subject: 'english', teacher: 'محمود عبد العزيز', unit: 'المراجعات', items: [
      ['مراجعة Unit 1 و2 و3 (كلمات + جرامر + قطعة فهم + J.R.E) | إنجليزي تانية بكالوريا 2027', 'j9gZjdJz9UY'],
    ] },
    { subject: 'english', teacher: 'عمرو رجب', unit: 'Unit 4', items: [
      ['مراجعة الوحدة الرابعة — التقفيلة (كلمات + جرامر + حل أسئلة الوزارة) | إنجليزي تانية بكالوريا 2027', 'D15y_LcBq2M'],
    ] },
    { subject: 'english', teacher: 'محمود عبدالله', unit: 'Unit 5', items: [
      ['فرم Unit 5 كامل — آخر يونت في المنهج | إنجليزي تانية بكالوريا 2027', '_VeBq-ZKhxk'],
    ] },
    { subject: 'english', teacher: 'أحمد رمضان', unit: 'المراجعات', items: [
      ['ورشة مراجعة ربع المنهج (Units 1-3 جرامر وكلمات واسكلز ومقالي) | إنجليزي تانية بكالوريا 2027', 'TamqGTjfSx8'],
    ] },
    { subject: 'english', teacher: 'حسام سامح', unit: 'قصة The Lost World', items: [
      ['مراجعة القصة Chapter 1,2 — The Lost World | إنجليزي تانية بكالوريا 2027', 'd2Xt7QTJhxA'],
    ] },
    { subject: 'english', teacher: 'مستر انجلش', unit: 'قصة The Lost World', items: [
      ['شرح وحل Chapter 3 — قصة The Lost World | إنجليزي تانية بكالوريا الترم الأول 2027', 'eZ5Qrh9xFG4'],
    ] },
    { subject: 'english', teacher: 'مستر شاكر', unit: 'قصة The Lost World', items: [
      ['The Lost World — شابتر 4 كامل | تانية بكالوريا 2027', 'bafOA1NeYgo'],
    ] },
    { subject: 'english', teacher: 'محمد أيمن', unit: 'قصة The Lost World', items: [
      ['The Lost World — الفصل الخامس | قصة تانية بكالوريا', 'es4FhFPV9zk'],
    ] },
  ];

  let added = 0, skipped = 0, newTeachers = 0, newUnits = 0;
  BATCH.forEach((spec) => {
    const subject = db.prepare('SELECT * FROM subjects WHERE slug = ?').get(spec.subject);
    if (!subject) return;
    const term = db.prepare('SELECT id FROM terms WHERE subject_id = ? ORDER BY sort, id').get(subject.id);
    if (!term) return;

    let teacher = db.prepare('SELECT id FROM teachers WHERE TRIM(name) = ? LIMIT 1').get(spec.teacher);
    if (!teacher) teacher = db.prepare('SELECT id FROM teachers WHERE name LIKE ? LIMIT 1').get('%' + spec.teacher + '%');
    if (!teacher) {
      const r = db.prepare('INSERT INTO teachers(name, subject_id, channel_url, site_url, grade, term, tier, created_at) VALUES(?,?,?,?,?,?,?,?)')
        .run(spec.teacher, subject.id, '', '', '2 Bac', 'term1', '', now());
      teacher = { id: Number(r.lastInsertRowid) };
      newTeachers += 1;
    }

    let unit = db.prepare('SELECT id FROM units WHERE term_id = ? AND TRIM(name_ar) = ? LIMIT 1').get(term.id, spec.unit);
    if (!unit) {
      const sortRow = db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM units WHERE term_id = ?').get(term.id);
      const r = db.prepare('INSERT INTO units(term_id, name_ar, name_en, sort) VALUES(?,?,?,?)')
        .run(term.id, spec.unit, spec.unit, sortRow.n);
      unit = { id: Number(r.lastInsertRowid) };
      newUnits += 1;
    }

    spec.items.forEach(([title, yt]) => {
      if (!yt) return;
      const found = db.prepare('SELECT id FROM lectures WHERE youtube_id = ? LIMIT 1').get(yt);
      if (found) { skipped += 1; return; }
      const sortRow = db.prepare('SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM lectures WHERE chapter_id = ?').get(unit.id);
      db.prepare(`INSERT INTO lectures(teacher_id, subject_id, chapter_id, title, description, youtube_id, external_url, duration_sec, sort, published, term, created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(teacher.id, subject.id, unit.id, title, '', yt, null, 0, sortRow.n, 1, 'term1', now());
      added += 1;
    });
  });
  setSetting('batch_lectures_v1', '1');
  console.log('[batch] lectures: +' + added + ', skipped ' + skipped + ', teachers +' + newTeachers + ', units +' + newUnits);
}


/* ── توسيع المدرسين (دفعة ٢): مدرسين جداد لكل المواد الأربعة ─────────
   كل فيديو متأكد إنه لتانية بكالوريا 2027 من عنوانه. idempotent على youtube_id. */
function ensureTeacherExpansion() {
  if (getSetting('teachers_expansion_v1') === '1') return;
  const sec = (h) => { const p = String(h || '').split(':').map(Number); return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p.length === 2 ? p[0] * 60 + p[1] : 0; };
  const T = [
    /* ── فيزياء ── */
    { subject: 'physics', teacher: 'علي مصطفى', groups: [
      { unit: 'الفصل الأول', items: [
        ['الدرس الأول: السرعة النسبية | فيزياء تانية بكالوريا 2027', 'vgfsON25Ors', '1:44:00'],
        ['حركة المقذوفات بزاوية — المحاضرة الثالثة | فيزياء تانية بكالوريا 2027', 'gs20vdbWZ7c', '1:50:09'],
        ['اتزان القوى — المحاضرة الخامسة | فيزياء تانية بكالوريا 2027', 'vS-5hi7YaA0', '1:34:38'],
      ] },
      { unit: 'الفصل الثاني', items: [
        ['انكسار الضوء والانعكاس الكلي الداخلي — المحاضرة التاسعة | فيزياء تانية بكالوريا 2027', 'wga1zFk8-zE', '1:23:51'],
        ['تداخل موجات الصوت — المحاضرة السابعة من الفصل الثاني | فيزياء تانية بكالوريا 2027', '0wi8kbV_1jo', '1:14:00'],
      ] },
    ] },
    { subject: 'physics', teacher: 'عمرو سامي', groups: [
      { unit: 'الفصل الأول', items: [
        ['حركة المقذوفات بزاوية — المحاضرة الثالثة | فيزياء تانية بكالوريا 2027', 'WIMdSNCUI4o', '54:04'],
        ['الكفاءة والقدرة — المحاضرة السادسة | فيزياء تانية بكالوريا 2027', 'FUhTGkn_4eI', '32:47'],
        ['كمية التحرك والدفع — المحاضرة السابعة | فيزياء تانية بكالوريا 2027', '0Pf7gqaHSAA', '27:36'],
      ] },
      { unit: 'الفصل الثاني', items: [
        ['البندول الزنبركي — المحاضرة الثانية من الفصل الثاني | فيزياء تانية بكالوريا 2027', 'RC9Q7D8_F50', '27:13'],
        ['الحركة الدائرية والقوة المركزية — المحاضرة العاشرة | فيزياء تانية بكالوريا 2027', 'Ektk6WximWI', '35:16'],
        ['الحركة الدائرية الأفقية والرأسية — المحاضرة الحادية عشر | فيزياء تانية بكالوريا 2027', 'x_0-qvptjFs', '53:04'],
      ] },
    ] },

    /* ── عربي ── */
    { subject: 'arabic', teacher: 'بنسهّلهالك — محمد أبو العيون', groups: [
      { unit: 'البلاغة', items: [
        ['الأسلوب الخبري والإنشائي — شرح البلاغة الدرس الأول | تانية بكالوريا 2027', 'OlIc2Vdnxng', '19:21'],
      ] },
      { unit: 'النحو', items: [
        ['مراجعة منهج النحو كامل | تانية بكالوريا 2027', 'NlSm6AC4LXA', '1:31:51'],
        ['الهمزات: همزة القطع وألف الوصل والمتوسطة والمتطرفة — النطق والإملاء | تانية بكالوريا 2027', 'qUEfT6I9SEw', '45:18'],
      ] },
      { unit: 'المراجعات', items: [
        ['مراجعة منهج التعبير الكتابي كامل | تانية بكالوريا 2027', 'dtPVIEzP_gc', '58:50'],
        ['كتابة فقرة حجاجية — التعبير | تانية بكالوريا 2027', 'wcQ-7O55d7o', '11:05'],
        ['مراجعة توقعات شهر نوفمبر لغة عربية | تانية بكالوريا 2027', 'K9p_tuF1_qo', '1:07:12'],
      ] },
    ] },
    { subject: 'arabic', teacher: 'أحمد عيد', groups: [
      { unit: 'النحو', items: [
        ['شرح درس البدل | تانية بكالوريا 2027', 'sl4mum75wiw', '17:46'],
        ['شرح همزة القطع وألف الوصل — إملاء | تانية بكالوريا 2027', 'EEPTT1BkCbY', '18:30'],
      ] },
      { unit: 'النصوص', items: [
        ['شرح نص أثر الكلمة وحفظ اللسان | تانية بكالوريا 2027', 'Rpx7sntpg2E', '15:56'],
        ['شرح أنواع الخطاب في النص المعلوماتي | تانية بكالوريا 2027', 'SvaCDCVck7g', '21:02'],
        ['شرح الدرس الأول: العلم بين القانون والضمير | تانية بكالوريا 2027', '5agMX43mEns', '27:22'],
      ] },
      { unit: 'روائع الأدب', items: [
        ['شرح القصة الأولى: حكايات الغريب — روائع الأدب العربي | تانية بكالوريا 2027', 'fHplQskYyKg', '29:59'],
      ] },
    ] },
    { subject: 'arabic', teacher: 'محمد ماهر', groups: [
      { unit: 'النصوص', items: [
        ['شرح درس عبقرية عمر | تانية بكالوريا 2027', 'AIrz5AsTa6c', '45:18'],
        ['حل تدريبات «وا إسلاماه» — كتاب الامتحان | تانية بكالوريا 2027', 'PpLBm1MEG2g', '17:41'],
      ] },
      { unit: 'روائع الأدب', items: [
        ['شرح رواية الأرض | تانية بكالوريا 2027', 'L7i0dD6Jfkg', '37:05'],
        ['شرح رواية حكايات الغريب | تانية بكالوريا 2027', 'eodWCnmlNNQ', '1:42:47'],
        ['شرح رواية عودة الروح | تانية بكالوريا 2027', 'l7d_6V4pFac', '1:01:53'],
      ] },
    ] },

    /* ── إنجليزي ── */
    { subject: 'english', teacher: 'عبدالله الشافعي', groups: [
      { unit: 'Unit 1', items: [
        ['شرح Unit 1 كاملة من الصفر (كلمات وجرامر وحل أهم الأسئلة) | إنجليزي تانية بكالوريا 2027', 'K-zSNEyTrjE', '1:33:56'],
        ['شرح الروابط Who - Whom - Which - That | إنجليزي تانية بكالوريا 2027', 'QlEOm1vBGhY', '37:59'],
        ['شرح قاعدة If وبدايلها | إنجليزي تانية بكالوريا 2027', '5kzd7s12hlg', '31:31'],
      ] },
      { unit: 'Unit 2', items: [
        ['حل أهم 100 سؤال جرامر Unit 2 (Verbs + to / ing) | إنجليزي تانية بكالوريا 2027', 'VMkZViwmC2k', '23:15'],
        ['مراجعة شهر نوفمبر — Unit 2 كاملة شرح وحل | إنجليزي تانية بكالوريا 2027', 'tGVCHNqINXk', '53:03'],
      ] },
      { unit: 'حل التقييمات', items: [
        ['حل أهم 100 سؤال جرامر Unit 1 | إنجليزي تانية بكالوريا 2027', '54D-iCAsfJ8', '30:43'],
      ] },
    ] },
    { subject: 'english', teacher: 'محمد كمال — Mr Balance', groups: [
      { unit: 'Unit 1', items: [
        ['شرح Unit 1 — Relative Clauses | إنجليزي تانية بكالوريا 2027', 'XYmc75QfR6g', '2:30:36'],
        ['شرح Unit 1 Lesson 3 | إنجليزي تانية بكالوريا 2027', 'YimZ270ZJBk', '1:21:05'],
        ['شرح Unit 1 Part 2 — participles | إنجليزي تانية بكالوريا 2027', 'Y_nmaTdrG3E', '2:07:00'],
      ] },
      { unit: 'المراجعات', items: [
        ['مراجعة Unit 1 كاملة في ساعتين | إنجليزي تانية بكالوريا 2027', 'CvReD-rqt14', '2:06:06'],
      ] },
      { unit: 'قصة The Lost World', items: [
        ['شرح قصة The Lost World — Chapter 1,2,3 | إنجليزي تانية بكالوريا 2027', 'FMCxVrEY_5s', '1:19:01'],
        ['ملخص ومراجعة Chapter 1,2,3 — The Lost World | إنجليزي تانية بكالوريا 2027', 'h6AwC_m39g4', '17:51'],
      ] },
    ] },
    { subject: 'english', teacher: 'شيماء فرغلي', groups: [
      { unit: 'Unit 2', items: [
        ['شرح Unit 2 Lesson 1 — Reading & Vocabulary | إنجليزي تانية بكالوريا 2027', 'BZz9SLwEDE0', '2:18:17'],
      ] },
      { unit: 'قصة The Lost World', items: [
        ['قصة The Lost World — إزاي تضمن أسئلة القصة | إنجليزي تانية بكالوريا 2027', 'hkG5MQsY_Gs', '1:00:41'],
      ] },
    ] },

    /* ── تاريخ ── */
    { subject: 'history', teacher: 'محمد سعد — الباشا', groups: [
      { unit: 'الوحدة الأولى', items: [
        ['التحولات الكبرى في مصر العصر الوسيط — الدرس الثالث | تاريخ تانية بكالوريا 2027', '52C8j_AI_2A', '2:01:44'],
      ] },
      { unit: 'الوحدة التانية', items: [
        ['سياسات الاحتلال بمصر في العصر الحديث — الدرس الأول وحدة 2 | تاريخ تانية بكالوريا 2027', 'ivup2-eq-DU', '1:17:45'],
      ] },
      { unit: 'الوحدة التالتة', items: [
        ['حركات التحرر ضد الاحتلال الفرنسي والإيطالي — الدرس الأول وحدة 3 ج1 | تاريخ تانية بكالوريا 2027', 'o5eKeJ1pO1k', '1:15:44'],
        ['حركات التحرر ضد الاحتلال الفرنسي والإيطالي — ج2 | تاريخ تانية بكالوريا 2027', 'CvuVNTBY6Rs', '1:07:21'],
        ['حركات التحرر ضد الاحتلال البريطاني والإسباني — الدرس الثاني وحدة 3 | تاريخ تانية بكالوريا 2027', 'gCbqcAl1jRg', '1:41:02'],
      ] },
    ] },
    { subject: 'history', teacher: 'محمد السعيد — كاتب التاريخ', groups: [
      { unit: 'الوحدة الأولى', items: [
        ['شرح الدرس الأول: بناء الدولة المصرية | تاريخ تانية بكالوريا 2027', 'rind09jD_BM', '47:53'],
      ] },
      { unit: 'الوحدة التالتة', items: [
        ['مرتكزات الدور المصري إقليميًا ودوليًا — الدرس الثالث وحدة 3 | تاريخ تانية بكالوريا 2027', 'FMBaGQzu41g', '45:36'],
      ] },
      { unit: 'المراجعات', items: [
        ['مراجعة الوحدة الأولى كاملة في 10 دقايق | تاريخ تانية بكالوريا 2027', 'oYmkcUgDsk4', '10:39'],
        ['مراجعة الوحدة الثانية كاملة في 10 دقايق | تاريخ تانية بكالوريا 2027', '-eTAs_sY_gE', '9:25'],
        ['مراجعة الوحدة الثالثة كاملة في 10 دقايق | تاريخ تانية بكالوريا 2027', 'RSHEbh9qHSk', '9:14'],
      ] },
      { unit: 'حل التقييمات', items: [
        ['مراجعة الوحدة الأولى وحل بنك أسئلة كتاب الامتحان | تاريخ تانية بكالوريا 2027', 'MhWI8LDxarY', '2:08:41'],
      ] },
    ] },
    { subject: 'history', teacher: 'مروان حسن', groups: [
      { unit: 'الوحدة الأولى', items: [
        ['المحاضرة الأولى في التاريخ — الصف الثاني الثانوي بكالوريا 2027', 'Q1O1ujnZiJY', '50:06'],
      ] },
      { unit: 'المراجعات', items: [
        ['مراجعة وشرح الوحدة الأولى | تاريخ تانية بكالوريا 2027', 'hwN89ieaD_s', '2:30:15'],
        ['مراجعة الوحدة الأولى والثانية بالكامل (تلت المنهج) | تاريخ تانية بكالوريا 2027', 'lr0pxKCGusc', '2:17:11'],
      ] },
      { unit: 'حل التقييمات', items: [
        ['حل أسئلة درس مرتكزات الدور المصري إقليميًا ودوليًا | تاريخ تانية بكالوريا 2027', 'DV7BJKKv9rg', '31:31'],
      ] },
    ] },
    { subject: 'history', teacher: 'مارينا عاطف', groups: [
      { unit: 'الوحدة الأولى', items: [
        ['الدرس الأول: بناء الدولة المصرية | تاريخ تانية بكالوريا 2027', '9zPtc1SWQFU', '1:28:50'],
        ['مراجعة الدرس الثاني من الوحدة الأولى | تاريخ تانية بكالوريا 2027', 'xVtKGmNIGYo', '58:51'],
        ['مراجعة الدرس الثالث: التحولات الكبرى لمصر في العصور الوسطى | تاريخ تانية بكالوريا 2027', 'eEVx6VaImEw', '29:02'],
      ] },
      { unit: 'المراجعات', items: [
        ['مراجعة شاملة على الدرس الأول — أهم الأسئلة | تاريخ تانية بكالوريا 2027', '5E8A-42DiNo', '49:30'],
      ] },
      { unit: 'حل التقييمات', items: [
        ['حل تدريبات التحولات الكبرى في مصر في العصر الحديث | تاريخ تانية بكالوريا 2027', 'WzRraYRDuMo', '1:07:18'],
      ] },
    ] },
  ];

  let added = 0, skipped = 0, newTeachers = 0, newUnits = 0;
  T.forEach((spec) => {
    const subject = db.prepare('SELECT * FROM subjects WHERE slug = ?').get(spec.subject);
    if (!subject) return;
    const term = db.prepare('SELECT id FROM terms WHERE subject_id = ? ORDER BY sort, id').get(subject.id);
    if (!term) return;
    let teacher = db.prepare('SELECT id FROM teachers WHERE TRIM(name) = ? LIMIT 1').get(spec.teacher);
    if (!teacher) {
      const r = db.prepare('INSERT INTO teachers(name, subject_id, channel_url, site_url, grade, term, tier, created_at) VALUES(?,?,?,?,?,?,?,?)')
        .run(spec.teacher, subject.id, '', '', '2 Bac', 'term1', '', now());
      teacher = { id: Number(r.lastInsertRowid) };
      newTeachers += 1;
    }
    spec.groups.forEach((g) => {
      let unit = db.prepare('SELECT id FROM units WHERE term_id = ? AND TRIM(name_ar) = ? LIMIT 1').get(term.id, g.unit);
      if (!unit) {
        const sortRow = db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM units WHERE term_id = ?').get(term.id);
        const r = db.prepare('INSERT INTO units(term_id, name_ar, name_en, sort) VALUES(?,?,?,?)').run(term.id, g.unit, g.unit, sortRow.n);
        unit = { id: Number(r.lastInsertRowid) };
        newUnits += 1;
      }
      g.items.forEach(([title, yt, len]) => {
        if (!yt) return;
        if (db.prepare('SELECT id FROM lectures WHERE youtube_id = ? LIMIT 1').get(yt)) { skipped += 1; return; }
        const sortRow = db.prepare('SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM lectures WHERE chapter_id = ?').get(unit.id);
        db.prepare(`INSERT INTO lectures(teacher_id, subject_id, chapter_id, title, description, youtube_id, external_url, duration_sec, sort, published, term, created_at)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
          .run(teacher.id, subject.id, unit.id, title, '', yt, null, sec(len), sortRow.n, 1, 'term1', now());
        added += 1;
      });
    });
  });
  setSetting('teachers_expansion_v1', '1');
  console.log('[expand] teachers: +' + newTeachers + ', lectures: +' + added + ', skipped ' + skipped + ', units +' + newUnits);
}


/* ── المصدر إيهاب أنور: قناته + باقي محاضراته المنشورة ─────────────── */
function ensureEhabAnwar() {
  if (getSetting('ehab_anwar_v1') === '1') return;
  const subject = db.prepare("SELECT * FROM subjects WHERE slug = 'history'").get();
  if (!subject) return;
  const term = db.prepare('SELECT id FROM terms WHERE subject_id = ? ORDER BY sort, id').get(subject.id);
  if (!term) return;
  let teacher = db.prepare("SELECT id FROM teachers WHERE TRIM(name) = 'إيهاب أنور' LIMIT 1").get()
    || db.prepare("SELECT id FROM teachers WHERE name LIKE '%إيهاب%' LIMIT 1").get();
  if (!teacher) {
    const r = db.prepare('INSERT INTO teachers(name, subject_id, channel_url, site_url, grade, term, tier, created_at) VALUES(?,?,?,?,?,?,?,?)')
      .run('المصدر إيهاب أنور', subject.id, 'https://www.youtube.com/@almasdarehabanwar', 'https://t.me/mr_ehab_anwar', '2 Bac', 'term1', '', now());
    teacher = { id: Number(r.lastInsertRowid) };
  }
  db.prepare("UPDATE teachers SET channel_url = 'https://www.youtube.com/@almasdarehabanwar', site_url = 'https://t.me/mr_ehab_anwar', name = 'المصدر إيهاب أنور' WHERE id = ?").run(teacher.id);

  const sec = (h) => { const p = String(h || '').split(':').map(Number); return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p.length === 2 ? p[0] * 60 + p[1] : 0; };
  const GROUPS = [
    { unit: 'المراجعات', items: [
      ['أهم مراجعة لن يخرج عنها الامتحان — الوحدة الأولى | تاريخ تانية بكالوريا 2027', 'Qk2-4vsW-2k', '1:42:28'],
      ['مراجعة الوحدة الثانية كاملة | تاريخ تانية بكالوريا 2027', 'EUJL-d3MpYg', '4:25:53'],
      ['أهم الوثائق والمقولات في الوحدة الأولى | تاريخ تانية بكالوريا 2027', 'uSTlLWyEiTE', '29:21'],
      ['النموذج التجريبي الأول — تجربة حقيقية | تاريخ تانية بكالوريا 2027', 'ZS4E4DPMNg4', '33:28'],
      ['كتاب المصدر لأول مرة على يوتيوب | تاريخ وطني تانية بكالوريا 2027', 'dTldFPAY42o', '33:37'],
    ] },
    { unit: 'الوحدة الأولى', items: [
      ['مراجعة الدرس الثاني: الدولة المصرية القديمة ومقاومة الاحتلال | تاريخ تانية بكالوريا 2027', 'n24h9l0ndQ8', '1:35:07'],
    ] },
    { unit: 'حل التقييمات', items: [
      ['أقوى ورشة حل على الوحدة الأولى كاملة — حل كتاب المصدر | تاريخ تانية بكالوريا 2027', 'aRUaPJS7RbU', '1:29:45'],
      ['حل تقييمات الوحدة الأولى كاملة — امتحان الشهر الأول | تاريخ تانية بكالوريا 2027', 'ElYcmoSmIuM', '1:27:43'],
      ['ورشة حل على الوحدة الثانية كاملة — حل كتاب المصدر | تاريخ تانية بكالوريا 2027', 'jlucXM9SQbs', '49:29'],
      ['ورشة حل على الوحدة الثالثة كاملة | تاريخ تانية بكالوريا 2027', 'qJa68hM6l-Y', '1:18:32'],
      ['حل الدرس الأول من كتاب المصدر | تاريخ وطني تانية بكالوريا 2027', '8Fuz37qkw_w', '48:26'],
      ['حل الامتحان الشامل على بناء الدولة المصرية — كتاب المصدر | تانية بكالوريا 2027', '4XacULuumXo', '18:25'],
    ] },
  ];
  let added = 0, skipped = 0, newUnits = 0;
  GROUPS.forEach((g) => {
    let unit = db.prepare('SELECT id FROM units WHERE term_id = ? AND TRIM(name_ar) = ? LIMIT 1').get(term.id, g.unit);
    if (!unit) {
      const sortRow = db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM units WHERE term_id = ?').get(term.id);
      const r = db.prepare('INSERT INTO units(term_id, name_ar, name_en, sort) VALUES(?,?,?,?)').run(term.id, g.unit, g.unit, sortRow.n);
      unit = { id: Number(r.lastInsertRowid) }; newUnits += 1;
    }
    g.items.forEach(([title, yt, len]) => {
      if (db.prepare('SELECT id FROM lectures WHERE youtube_id = ? LIMIT 1').get(yt)) { skipped += 1; return; }
      const sortRow = db.prepare('SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM lectures WHERE chapter_id = ?').get(unit.id);
      db.prepare(`INSERT INTO lectures(teacher_id, subject_id, chapter_id, title, description, youtube_id, external_url, duration_sec, sort, published, term, created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(teacher.id, subject.id, unit.id, title, '', yt, null, sec(len), sortRow.n, 1, 'term1', now());
      added += 1;
    });
  });
  setSetting('ehab_anwar_v1', '1');
  console.log('[ehab] lectures: +' + added + ', skipped ' + skipped + ', units +' + newUnits);
}


/* محمد السعيد — كاتب التاريخ: تكميل باقي محاضراته من قناته الرسمية (idempotent، مفيش حذف). */
function ensureMohamedElsaeed() {
  if (getSetting('msaeed_ka2eb_v1') === '1') return;
  const subject = db.prepare("SELECT * FROM subjects WHERE slug = 'history'").get();
  if (!subject) return;
  const term = db.prepare('SELECT id FROM terms WHERE subject_id = ? ORDER BY sort, id').get(subject.id);
  if (!term) return;
  let teacher = db.prepare("SELECT id FROM teachers WHERE TRIM(name) = 'محمد السعيد — كاتب التاريخ' LIMIT 1").get()
    || db.prepare("SELECT id FROM teachers WHERE name LIKE '%محمد السعيد%' LIMIT 1").get();
  if (!teacher) {
    const r = db.prepare('INSERT INTO teachers(name, subject_id, channel_url, site_url, grade, term, tier, created_at) VALUES(?,?,?,?,?,?,?,?)')
      .run('محمد السعيد — كاتب التاريخ', subject.id, 'https://www.youtube.com/@MohamedElsaeed-2026', '', '2 Bac', 'term1', '', now());
    teacher = { id: Number(r.lastInsertRowid) };
  }
  db.prepare("UPDATE teachers SET channel_url = 'https://www.youtube.com/@MohamedElsaeed-2026', name = 'محمد السعيد — كاتب التاريخ' WHERE id = ?").run(teacher.id);

  const sec = (h) => { const p = String(h || '').split(':').map(Number); return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p.length === 2 ? p[0] * 60 + p[1] : 0; };
  const GROUPS = [
    { unit: 'الوحدة الأولى', items: [
    ] },
    { unit: 'الوحدة التانية', items: [
      ['شرح الدرس الأول | الوحدة الثانية | سياسات الاحتلال بمصر في العصر الحديث| تاريخ تانية بكالوريا', 'IJiMzMQRUqU', '1:10:14'],
      ['شرح الدرس الثاني | الوحدة الثانية |  تاريخ تانية بكالوريا 2027 | صمود الشعب المصري ومقاومة الاحتلال', '6m2ixpRLsnw', '1:13:38'],
      ['ثورة 23 يوليو 1952والتحولات الكبرى في مصر | الدرس الثالث - الوحدة الثانية| تاريخ وطني تانية بكالوريا', '4ec5CUiDAFQ', '1:12:41'],
      ['الهوية الوطنية في مواجهة الاستعمار الجديد | الدرس الرابع الوحدة الثانية | تاريخ تانية بكالوريا 2027', '2QFZwcDPWek', '48:05'],
    ] },
    { unit: 'الوحدة التالتة', items: [
      ['حركات التحرر ضد الاحتلال الفرنسي والإيطالي | الدرس الأول الوحدة الثالثة | تاريخ تانية بكالوريا 2027', '8wMWElsmVqU', '1:05:20'],
      ['حركات التحرر ضد الاحتلال البريطاني والإسباني | الدرس الثاني الوحدة الثالثة|تاريخ تانية بكالوريا 2027', 'ckw3YIDH7fY', '1:12:18'],
      ['دور مصر في دعم حركات التحرر الوطني | الدرس الرابع الوحدة الثالثة | تاريخ تانية بكالوريا 2027', 'jCJaW6jq9-c', '43:05'],
    ] },
    { unit: 'المراجعات', items: [
      ['مراجعة الوحدة الثانية كاملة في فيديو واحد | الشرح + حل بنك الأسئلة | تاريخ تانية بكالوريا 2027', 'daNOM6Q5yPM', '5:17:00'],
      ['مراجعة الوحدة الثالثة كاملة | الشرح + حل بنك أسئلة كتاب الامتحان | تاريخ تانية بكالوريا 2027', 'sMCvO30yyL4', '3:40:28'],
      ['مراجعة الترم الأول كله في 10 دقائق | تاريخ تانية بكالوريا 2027 | مراجعة ليلة الامتحان', 'Yw4Vbkw-zkQ', '12:39'],
      ['كل الدول في الترم الأول في فيديو واحد | تاريخ تانية بكالوريا 2027 | مراجعة ليلة الامتحان', 'GFa2bGhwkS0', '7:27'],
      ['كل مصطلحات الترم الأول في 7 دقائق | تاريخ تانية بكالوريا 2027 | مراجعة ليلة الامتحان', '9kTv9aka4QI', '7:07'],
      ['كل شخصيات الترم الأول في فيديو واحد | تاريخ تانية بكالوريا 2027 | مراجعة ليلة الامتحان', 'B3qlBcXi8no', '11:24'],
      ['كل تواريخ الترم الأول في فيديو واحد | تاريخ تانية بكالوريا 2027 | مراجعة ليلة الامتحان', 'VTPieM0vn5Y', '24:30'],
    ] },
    { unit: 'حل التقييمات', items: [
      ['حل أسئلة كتاب الامتحان | الدرس الأول الوحدة الثانية | تاريخ تانية بكالوريا 2027|سياسات الاحتلال بمصر', 'AfbDUSr58NE', '1:26:18'],
      ['حل أسئلة كتاب الامتحان الدرس الثاني | الوحدة الثانية | تاريخ تانية بكالوريا 2027', 'uv5ehbMUTRc', '1:25:04'],
      ['حل أسئلة ثورة 23 يوليو 1952 والتحولات الكبرى في مصر | كتاب الامتحان تاريخ تانية بكالوريا 2027', '3XFsSJeiNsg', '1:21:19'],
      ['حل أسئلة الهوية الوطنية في مواجهة الاستعمار الجديد | كتاب الامتحان تاريخ تانية بكالوريا 2027', 'jNVxtbX5Fus', '58:51'],
      ['حل أسئلة كتاب الامتحان | حركات التحرر ضد الاحتلال الفرنسي والإيطالي | تاريخ تانية بكالوريا 2027', 'QNyXSRL4iFs', '1:24:04'],
      ['حل أسئلة درس حركات التحرر ضد الاحتلال البريطاني والأسباني | كتاب الامتحان تاريخ تانية بكالوريا 2027', 'FEZtfpAD9kI', '1:05:00'],
      ['حل أسئلة درس مرتكزات الدور المصري إقليميا ودوليا | كتاب الامتحان تاريخ تانية بكالوريا 2027', 'sZ1KjLedUW0', '1:08:17'],
      ['حل أسئلة درس دور مصر في دعم حركات التحرر الوطني | كتاب الامتحان تاريخ تانية بكالوريا 2027', 'VdtcKpNNdro', '1:32:40'],
      ['حل بنك أسئلة كتاب الامتحان على الوحدة الثانية كاملة | تاريخ تانية بكالوريا 2027', '00GWXKd5-gA', '1:57:09'],
      ['حل أسئلة كتاب الامتحان الدرس الرابع | تاريخ تانية بكالوريا 2027 |التحولات الكبرى في مصر العصر الحديث', 'rI1ULMfmlw4', '1:55:17'],
    ] },
  ];
  let added = 0, skipped = 0, newUnits = 0;
  GROUPS.forEach((g) => {
    let unit = db.prepare('SELECT id FROM units WHERE term_id = ? AND TRIM(name_ar) = ? LIMIT 1').get(term.id, g.unit);
    if (!unit) {
      const sortRow = db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM units WHERE term_id = ?').get(term.id);
      const r = db.prepare('INSERT INTO units(term_id, name_ar, name_en, sort) VALUES(?,?,?,?)').run(term.id, g.unit, g.unit, sortRow.n);
      unit = { id: Number(r.lastInsertRowid) }; newUnits += 1;
    }
    g.items.forEach(([title, yt, len]) => {
      if (db.prepare('SELECT id FROM lectures WHERE youtube_id = ? LIMIT 1').get(yt)) { skipped += 1; return; }
      const sortRow = db.prepare('SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM lectures WHERE chapter_id = ?').get(unit.id);
      db.prepare(`INSERT INTO lectures(teacher_id, subject_id, chapter_id, title, description, youtube_id, external_url, duration_sec, sort, published, term, created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(teacher.id, subject.id, unit.id, title, '', yt, null, sec(len), sortRow.n, 1, 'term1', now());
      added += 1;
    });
  });
  setSetting('msaeed_ka2eb_v1', '1');
  console.log('[msaeed] lectures: +' + added + ', skipped ' + skipped + ', units +' + newUnits);
}


/* تكميل محاضرات المدرسين الموجودين من قنواتهم الرسمية (idempotent، بدون أي حذف أو تكرار). */
const TEACHER_CHANNEL_DATA = [
{
"teacher": "محمد سعد — الباشا",
"subject": "history",
"channel": "https://www.youtube.com/channel/UCashqvfwYDIB8kx3wzXb1DA",
"items": [
[
"الوحدة التالتة",
"حركات التحرر ضد الاحتلال البريطاني والإسباني | الدرس الثاني وحدة 3 | تاريخ تانية بكالوريا 2027",
"599uGHU0NEk",
"1:41:02"
],
[
"الوحدة التالتة",
"حركات التحرر ضد الاحتلال الفرنسي والإيطالي | الدرس الأول وحدة 3 ج1 | تاريخ تانية بكالوريا 2027",
"M0hy-IHPtSA",
"1:15:44"
],
[
"المراجعات",
"مراجعة الوحدة الثانية كاملة تاريخ تانية بكالوريا 2027 | الأربع دروس | محمد سعد الباشا",
"-c2nuL4CQmg",
"2:53:07"
],
[
"الوحدة التانية",
"الهوية الوطنية في مواجهة الاستعمار الجديد | الدرس الرابع وحدة 2 | تاريخ تانية بكالوريا 2027 | الباشا",
"pPo9WS-luRI",
"1:18:16"
],
[
"الوحدة التانية",
"ثورة 23 يوليو والتحولات الكبرى في مصر | الدرس الثالث وحدة 2 | تاريخ تانية بكالوريا 2027 | الباشا",
"Vi-dSd0xr3A",
"1:31:14"
],
[
"الوحدة التانية",
"صمود الشعب المصري ومقاومة الاحتلال | الدرس الثاني وحدة 2 | تاريخ تانية بكالوريا 2027 | الباشا",
"aYQtc5Sry4I",
"1:10:07"
],
[
"الوحدة التانية",
"سياسات الاحتلال بمصر في العصر الحديث | الدرس الأول وحدة 2 | تاريخ تانية بكالوريا 2027 | الباشا",
"Q_vjnErpSho",
"1:17:45"
],
[
"المراجعات",
"مراجعة الوحدة الأولى كاملة تاريخ تانية بكالوريا 2027 | الأربع دروس | محمد سعد الباشا",
"LuZPCLH1nr0",
"2:28:51"
],
[
"الوحدة الأولى",
"التحولات الكبرى في مصر العصر الحديث | شرح الدرس الرابع | تاريخ تانية بكالوريا 2027 | محمد سعد الباشا",
"9d4lG_qRKOs",
"1:51:19"
],
[
"الوحدة الأولى",
"التحولات الكبرى في مصر العصر الوسيط | شرح الدرس الثالث | تاريخ تانية بكالوريا 2027 | محمد سعد الباشا",
"cEeKHScoi4s",
"2:01:44"
],
[
"الوحدة الأولى",
"الدولة المصرية القديمة ومقاومة الاحتلال | شرح الدرس الثاني | تاريخ تانية بكالوريا 2027 | الباشا",
"rihuj9XJNBg",
"49:13"
],
[
"الوحدة الأولى",
"تانية بكالوريا تاريخ - إعلان باكيدج الكتب - دفعة 2027 - محمد سعد الباشا",
"_-ZbhusgC9Y",
"9:17"
],
[
"حل التقييمات",
"حل كتاب الامتحان الدرس الأول | بناء الدولة المصرية | تاريخ تانية بكالوريا 2027 | محمد سعد الباشا",
"5arkWnKi08s",
"1:11:54"
],
[
"الوحدة الأولى",
"بناء الدولة المصرية واستمرارها عبر التاريخ | شرح الدرس الأول ج2 | تاريخ تانية بكالوريا 2027 | الباشا",
"0_TMgpIleXI",
"1:43:49"
]
]
},
{
"teacher": "مارينا عاطف",
"subject": "history",
"channel": "https://www.youtube.com/channel/UCEC5GTLxeehhb-JCDawS43w",
"items": [
[
"المراجعات",
"مراجعة الدرس الثالث تاريخ تانية بكالوريا 2027 | التحولات الكبرى التي حدثت لمصر في العصور الوسطى",
"Fk8vvSTl0qs",
"29:02"
],
[
"حل التقييمات",
"حل التحولات الكبرى في مصر في العصر الحديث | تاريخ تانية بكالوريا 2027",
"q7fKIGDGCL8",
"1:07:18"
],
[
"حل التقييمات",
"مراجعة الدرس الثاني من الوحدة الأولى | تاريخ تانية ثانوي بكالوريا 2027 | أهم الأفكار والأسئلة",
"kOKzuoC-J5U",
"58:51"
],
[
"المراجعات",
"مراجعة شاملة على الجزء الأول من درس بناء محمد علي لمصر الحديثة | تاريخ تانية ثانوي بكالوريا 2027 🔥",
"MAqYwPsdVM8",
"17:49"
],
[
"حل التقييمات",
"مراجعة شاملة على الدرس الأول تاريخ تانية ثانوي بكالوريا 2027 | أهم الأفكار والأسئلة",
"mo3SaFJLDJU",
"1:02:00"
],
[
"حل التقييمات",
"تاريخ تانية بكالوريا 2027 | مراجعة شاملة على الدرس الأول | أهم الأسئلة",
"3C9JnaYBMrE",
"49:30"
]
]
},
{
"teacher": "مروان حسن",
"subject": "history",
"channel": "https://www.youtube.com/channel/UCJqSCcNDCxe4b259TXPZbcw",
"items": [
[
"حل التقييمات",
"حل اسئلة درس دور مصر في حركات التحرر | تاريخ وطني تانية بكالوريا 2027",
"cPu-Pb5m1vk",
"27:54"
],
[
"حل التقييمات",
"حل اسئلة درس مرتكزات الدور المصري اقليميا ودوليا | تاريخ وطني تانية بكالوريا 2027",
"vWXccA1G6XI",
"31:31"
],
[
"المراجعات",
"مراجعة شرح الوحدة الاولي والثانية بالكامل ( تلت المنهج ) | تاريخ وطني تانية بكالوريا 2027",
"HxydpLvWW_E",
"2:17:11"
],
[
"حل التقييمات",
"حركات التحرر ضد الاستعمار البريطانى والاسبانى | حل اهم 100 سؤال 🔥| الدرس الثانى تاريخ تانية بكالوريا",
"B3P2KZra1NI",
"42:11"
],
[
"المراجعات",
"ثورة 23 يوليو 1952 تاريخ تانية بكالوريا 🔥| مين هما الضباط الاحرار؟ | حدوتة تاريخية مع مروان حسن",
"_tpWO1Sb_8M",
"11:52"
]
]
},
{
"teacher": "نادر جورج",
"subject": "history",
"channel": "https://www.youtube.com/channel/UCO6k7bAvJB0_HV9Gbi-argw",
"items": [
[
"حل التقييمات",
"مراجعة 90 سؤالًا من تقييمات الوزارة | تاريخ تانية بكالوريا 2027 | حل تقييمات الوزارة | نادر جورج",
"txJbrViZ_9A",
"1:20:09"
],
[
"المراجعات",
"مراجعة الوحدة التانية جزء الثاني|تاريخ وطنى تانية بكالوريا|نادر جورج|تقفيل ٤٠درجة |مراجعة شهر نوفمبر",
"SITSxV15YH0",
"2:10:44"
],
[
"المراجعات",
"مراجعة الوحدة التانية | تاريخ وطنى تانية بكالوريا | نادر جورج | تقفيل ٤٠درجة | مراجعة شهر نوفمبر",
"-O4ZOLKVfBc",
"3:17:54"
],
[
"المراجعات",
"مراجعة شهر أكتوبر | شرح تاريخ تانية بكالوريا 2027 | تقفيل الوحدة الأولى تاريخ وطني | نادر جورج",
"t65KhzklBNg",
"3:42:00"
],
[
"الوحدة الأولى",
"اركان الدولة | تاريخ تانية بكالوريا",
"hHotwuyYcmU",
"5:17"
],
[
"الوحدة الأولى",
"العلاقة بين السلطات مع واضعى الكتاب المدرسى | تاريخ وطنى تانية بكالوريا",
"CuNGUcE6Sr8",
"5:27"
],
[
"الوحدة الأولى",
"المحاضرة صفر تاريخ تانية بكالوريا - تاريخ تانية بكالوريا المنهج الجديد 2027 - نادر جورج",
"HJnO6j1mzYk",
"53:39"
],
[
"الوحدة الأولى",
"مراجعه ليله الامتحان تاريخ تانية ثانوي الترم الثاني l مراجعه تاريخ تانية ثانوي الترم الثاني 2026",
"oDfu-ii8qcY",
"1:30:47"
]
]
},
{
"teacher": "إبراهيم بحيري",
"subject": "history",
"channel": "https://www.youtube.com/channel/UCCV7HKPAc7F19M2W6nbdxjg",
"items": [
[
"الوحدة التالتة",
"تانية بكالوريا | شرح الدرس التاني | الوحدة التالتة |الخديوي ابراهيم بحيري 2027",
"A5MerYx6wa8",
"17:30"
],
[
"الوحدة التالتة",
"تانية بكالوريا | شرح الدرس الاول | الوحدة التالتة |الخديوي ابراهيم بحيري 2027",
"FpdY9mPJJPQ",
"30:50"
],
[
"الوحدة الأولى",
"تانية بكالوريا |شرح الدرس الثالث | ثورة 23 يوليو والتحولات الكبرى في مصر| الخديوي ابراهيم بحيري 2027",
"NF78VbACHfQ",
"31:31"
],
[
"الوحدة الأولى",
"تانية بكالوريا |شرح الدرس الثاني | صمود الشعب المصري ومقاومة الاحتلال | الخديوي ابراهيم بحيري 2027",
"N4cw2aESEPI",
"20:53"
],
[
"حل التقييمات",
"حل تقيمات الدرس الاول والتاني في الوحده التانية | تاريخ وطني | تانية بكالوريا | ابراهيم بحيري 2027",
"GszgMVXbdfs",
"56:26"
],
[
"حل التقييمات",
"حل تقيمات الدرس التالت والرابع الوحدة الاولي | وامتحان شهر اكتوبر| تانية بكالوريا ابراهيم بحيري 2027",
"Wekoz06eV24",
"1:02:37"
],
[
"الوحدة الأولى",
"تانية بكالوريا |شرح الدرس الاول | سياسات الاحتلال بمصر  | الخديوي ابراهيم بحيري 2027",
"sIvzAUYXwSg",
"19:48"
],
[
"الوحدة الأولى",
"شرح الدرس التالت | دعائم بناء الدولة الإسلامية | تانية ثانوي ازهر وعام 2027",
"fa6O-q_hBow",
"54:46"
],
[
"حل التقييمات",
"ورشة حل على الوحدة الاولى| تاريخ وطني 2027 تانية بكالوريا| امتحان شهر اكتوبر |الخديوي ابراهيم بحيري",
"K8dIyN480Jg",
"1:01:22"
],
[
"المراجعات",
"مراجعة شهر اكتوبر تاريخ تانية بكالوريا 2027 | الوحدة الاولي كاملة في ساعتين | ابراهيم بحيرى",
"AJ71Q7WtWII",
"2:25:09"
],
[
"الوحدة الأولى",
"شرح الدرس التاني | ظهور الإسلام | تانية ثانوي ازهر وعام 2027 ",
"pTZe4SpAgZk",
"1:25:21"
],
[
"الوحدة الأولى",
"شرح الدرس الأول | حضارات شبه الجزيرة العربية قبل ظهور الإسلام | تانية ثانوي ازهر 2027 ",
"IeNa4y7SpdI",
"1:50:58"
]
]
},
{
"teacher": "عمرو سامي",
"subject": "physics",
"channel": "https://www.youtube.com/channel/UC1HY0UeoA68bif3IflwQcPA",
"items": [
[
"المراجعات",
"مراجعة ليلة الامتحان فيزياء تانية ثانوي عام وأزهر 2027 المنهج بالكامل ترم اول لن يخرج عنها الامتحان ",
"-qeu2L3XZtc",
"6:19:34"
],
[
"حل التقييمات",
"شرح وحل البندول البسيط الدرس التالت الفصل التاني فيزياء تانية بكالوريا 2027 المحاضرة التالتة ",
"3bADHkZl0Cw",
"27:55"
],
[
"الفصل الثاني",
"شرح البندول الزنبركى الدرس التاني الفصل التاني فيزياء تانية بكالوريا 2027 المحاضرة التانية ",
"5LUackPPPMI",
"27:13"
],
[
"الفصل الثاني",
"الحركة التوافقية البسيطة الفصل التاني الدرس الاول فيزياء تانية بكالوريا 2027 ll المحاضرة الاولي ",
"qMCQKmUhzYU",
"40:10"
],
[
"المراجعات",
"مراجعة شهر نوفمبر فيزياء تانية ثانوي عام وأزهر 2027 لو يخرج عنها الامتحان ",
"LFEEtUKK5hM",
"2:08:03"
],
[
"حل التقييمات",
"شرح وحل الحركة الدائرية الافقية والرأسية الدرس الحادى عشر فيزياء تانية بكالوريا 2027 محاضرة 11",
"EZC4NaFiOSs",
"53:04"
],
[
"حل التقييمات",
"شرح وحل الحركة الدائرية والقوة المركزية الدرس العاشر فيزياء تانية بكالوريا 2027 المحاضرة 10",
"UODOVdmGIV4",
"35:16"
],
[
"الفصل الأول",
"شرح الدرس التاسع كمية التحرك والطاقة الميكانيكية فيزياء تانية ثانوي بكالوريا 2027 محاضرة 9",
"WLNZmeWP8KY",
"50:58"
],
[
"حل التقييمات",
"شرح وحل الدرس الثامن حفظ كمية التحرك فيزياء تانية بكالوريا 2027 المحاضرة 8",
"rmr51VFGoOQ",
"56:31"
]
]
},
{
"teacher": "علي مصطفى",
"subject": "physics",
"channel": "https://www.youtube.com/channel/UCAtCpa-cZoD0VmoPGLMJ4Fw",
"items": [
[
"الفصل الثاني",
"شرح تجربة الشق المزدوج ليونج فيزياء تانية بكالوريا 2027 | المحاضرة الـ11 من الفصل الثاني",
"fZE1i8Gcm00",
"54:51"
],
[
"الفصل الثاني",
"شرح العدسات والصور فيزياء تانية بكالوريا 2027 | المحاضرة العاشرة من الفصل الثاني",
"di2hw1dnKqg",
"1:12:45"
],
[
"الفصل الثاني",
"انكسار الضوء والانعكاس الكلي الداخلي فيزياء تانية بكالوريا 2027 | المحاضرة التاسعة من الفصل الثاني",
"yTsgf-2Zjnw",
"1:23:51"
],
[
"الفصل الثاني",
"شرح تداخل موجات الصوت فيزياء تانية بكالوريا 2027 | المحاضرة السابعة من الفصل الثاني مع الحريف",
"OCAHVDrWZak",
"1:14:00"
],
[
"الفصل الثاني",
"شرح تداخل الموجات والموجات الموقوفة فيزياء تانية بكالوريا 2027 | المحاضرة الـ5 من الفصل الثاني",
"tibE1eOYGfw",
"1:17:27"
],
[
"الفصل الثاني",
"شرح الموجات الجيبية فيزياء تانية بكالوريا 2027 | المحاضرة الرابعة من الفصل الثاني مع الحريف",
"A8xxh9PiQ2Q",
"1:04:54"
],
[
"الفصل الثاني",
"شرح البندول البسيط فيزياء تانية بكالوريا 2027 | المحاضرة الثالثة من الفصل الثاني مع الحريف",
"B7XSQyv1EM4",
"38:05"
],
[
"الفصل الثاني",
"شرح البندول الزنبركي فيزياء تانية بكالوريا 2027 | المحاضرة الثانية من الفصل الثاني مع الحريف",
"YOjSD_d2nLs",
"50:40"
],
[
"الفصل الثاني",
"شرح الحركة التوافقية البسيطة فيزياء تانية بكالوريا 2027 | المحاضرة الأولى من الفصل الثاني مع الحريف",
"VLPE5ID2DWo",
"1:06:33"
],
[
"حل التقييمات",
"محاضرة حل كل مشاكل النسب | فيزياء تانية بكالوريا 2027 مع م/ علي مصطفى",
"zsAEhIe7VLw",
"45:45"
],
[
"حل التقييمات",
"حل تقييمات الوزارة على الفصل الأول | فيزياء تانية بكالوريا 2027 مع م/ علي مصطفى",
"gSB8mRh8LlI",
"5:17:07"
],
[
"حل التقييمات",
"مراجعة الفصل الأول بالكامل من منهج الفيزياء لتانية بكالوريا 2027 | شرح وحل مع م/ علي مصطفى",
"t7H7-7lHXmI",
"6:24:37"
],
[
"الفصل الأول",
"شرح قوانين كبلر والجاذبية الكونية | المحاضرة الـ12 فيزياء تانية بكالوريا 2027 مع الحريف",
"0DzgI3XPZ6U",
"1:35:29"
],
[
"الفصل الأول",
"شرح الحركة الدائرية الأفقية والرأسية | المحاضرة الـ11 فيزياء تانية بكالوريا 2027 مع الحريف",
"2pz4btX3Pgs",
"1:21:51"
],
[
"الفصل الأول",
"شرح الحركة الدائرية المنتظمة والقوة المركزية | المحاضرة العاشرة فيزياء تانية بكالوريا 2027 مع الحريف",
"g0uwJrNGcqA",
"1:21:28"
]
]
},
{
"teacher": "أشرف حسام",
"subject": "physics",
"channel": "https://www.youtube.com/channel/UCyW17NZf7bVW1w6sZ4BDbbQ",
"items": [
[
"الفصل الأول",
"شرح درس انكسار الموجات بالكامل | فيزياء تانية بكالوريا 2027 | مستر اشرف حسام",
"poreU2EWRY8",
"1:06:49"
],
[
"الفصل الأول",
"شرح درس تداخل الموجات والموجات الموقوفة | فيزياء تانية بكالوريا 2027",
"cXNLbk88JrI",
"46:13"
],
[
"الفصل الأول",
"شرح درس الموجات الجيبية | فيزياء تانية بكالوريا 2027",
"3ZICWmN0plQ",
"1:04:15"
],
[
"الفصل الأول",
"شرح درس البندول البسيط بالكامل | فيزياء تانية بكالوريا 2027 | مستر اشرف حسام",
"w_c8zZd3yws",
"34:55"
],
[
"الفصل الأول",
"اقوى شرح لدرس البندول الزنبركي بالكامل | فيزياء تانية بكالوريا 2027",
"YXE-oAx45dY",
"41:49"
],
[
"الفصل الأول",
"شرح درس الحركة التوافقية البسيطة | فيزياء تانية بكالوريا 2027",
"kyLldsZ37lI",
"59:07"
],
[
"الفصل الأول",
"شرح درس قوانين كبلر والجاذبية الكونية | فيزياء تانية بكالوريا 2027",
"qpFDc3fQLH0",
"59:43"
],
[
"الفصل الأول",
"شرح درس الحركة الدائرية الرأسية والافقية | فيزياء تانية بكالوريا 2027",
"N4pcH3Z6V28",
"1:09:13"
],
[
"الفصل الأول",
"شرح درس الحركة الدائرية المنتظمة والقوة المركزية | فيزياء تانية بكالوريا 2027",
"gkj7Kh5Y7aY",
"1:03:53"
],
[
"حل التقييمات",
"شرح وحل درس كمية التحرك والطاقة الميكانيكية بالكامل | فيزياء تانية بكالوريا 2027",
"PDp1cdkxNp0",
"1:14:33"
],
[
"الفصل الأول",
"شرح درس حفظ كمية التحرك - المحاضرة الثامنة الفصل الاول | فيزياء تانية بكالوريا 2027",
"KxBbl18Dn-4",
"55:21"
],
[
"حل التقييمات",
" مراجعة امتحان شهر اكتوبر ورشة حل تقييمات الوزارة | فيزياء تانية بكالوريا 2027",
"ICyz_HVXKKU",
"2:38:04"
]
]
},
{
"teacher": "دكتور كيرلس",
"subject": "physics",
"channel": "https://www.youtube.com/channel/UCwbUIqOxivtwVkSA8Cm87jA",
"items": [
[
"حل التقييمات",
"معسكر نصف الكهربية ل3ث واخبار هامة🔔 ل2 بكالوريا❤️⛺كل اللي بتحلم بيه وزيادة 💭❤️",
"332p9SuJVtM",
"3:30"
]
]
},
{
"teacher": "محمود مجدي",
"subject": "physics",
"channel": "https://www.youtube.com/channel/UCJVp97ImKXvNpfcFYHHMwDQ",
"items": [
[
"المراجعات",
"أقوي ملخص للموجات الجيبية| Study with 7oda | تانية بكالوريا | دفعة2027 | فيزياء | م.محمود مجدي💪🏻❤️",
"WmsiHvjP3NA",
"26:41"
],
[
"المراجعات",
"أقوي ملخص لالحركة الأهتزازية | Study with 7oda | تانية بكالوريا  دفعة2027 | فيزياء | م.محمود مجدي💪🏻",
"Oyo5o_GrNvE",
"24:16"
],
[
"حل التقييمات",
"ورشة النص الاول من الفصل الثاني | تانية بكالوريا | م.محمود مجدي 💪🏼♥️",
"GoFcrmY0lyk",
"2:25:40"
]
]
},
{
"teacher": "وائل عبد المولى",
"subject": "physics",
"channel": "https://www.youtube.com/channel/UCl_19Sku9zNTPlG8-mVcHbQ",
"items": [
[
"الفصل الثاني",
"درس انكسار الموجات بالكامل 🔥| الدرس السادس الفصل التاني فيزياء تانية بكالوريا 2027 | وائل عبدالمولي",
"m73z7j-Pca4",
"1:06:16"
],
[
"حل التقييمات",
"مراجعة الفصل التاني فيزياء تانية بكالوريا 2027 🔥 | اقوي ورشة حل علي نص الفصل الثاني | وائل عبدالمولي",
"lSOjgk0v0BU",
"2:17:43"
],
[
"الفصل الثاني",
"درس الموجات الجيبية بالكامل 🔥| الدرس الرابع الفصل التاني فيزياء تانية بكالوريا 2027 | وائل عبدالمولي",
"jXW9JFyh_p8",
"1:40:24"
],
[
"الفصل الأول",
"درس الزنبرك الرأسي والبندول البسيط بالكامل🔥|فيزياء تانية بكالوريا المنهج الجديد 2027| وائل عبدالمولي",
"ZYvWWL_bn98",
"1:31:21"
],
[
"الفصل الأول",
"درس الحركة التوافقية البسيطة بالكامل 🔥| الدرس الاول فيزياء تانية بكالوريا 2027| وائل عبدالمولي",
"v1uAejxEW8U",
"1:35:37"
],
[
"حل التقييمات",
"التقييم الثاني عشر بالكامل فيزياء تانية بكالوريا 2027 | حل اهم اسئلة الوزارة 🔥| وائل عبدالمولي",
"u9UU4jhvFcs",
"48:20"
],
[
"الفصل الأول",
"التقييم الحادي عشر فيزياء تانية بكالوريا 2027 | تقييم وزارة التربية والتعليم🔥 | وائل عبدالمولي",
"Y2YO4aBJDpY",
"1:27:45"
],
[
"الفصل الأول",
"تقييم الاسبوع التاسع والعاشر فيزياء تانية بكالوريا المنهج الجديد2027 | اهم أسئلة الوزارة | عبدالمولي",
"rDmBfomBVJA",
"1:07:03"
],
[
"الفصل الأول",
"قوانين كبلر والجاذبية الكونية بالكامل🔥 |  فيزياء تانية بكالوريا المنهج الجديد2027 | وائل عبدالمولي",
"Ps0gCaCQdac",
"1:37:40"
],
[
"حل التقييمات",
"حل التقييم التامن فيزياء تانية بكالوريا 2027 | تقييم الأسبوع التامن فيزياء🔥 | وائل عبدالمولي",
"s6gQWEsBppE",
"59:37"
],
[
"الفصل الأول",
"الحركة الدائرية الأفقية والرأسية فيزياء تانية بكالوريا 2027 | تقفيل أفكار الدرس بالكامل🔥| عبدالمولي",
"cdt-MMeDEiM",
"1:37:23"
],
[
"حل التقييمات",
"حل التقييم السادس والسابع فيزياء تانية بكالوريا 2027 🔥 | تقييم وزارة التربية والتعليم | عبدالمولي",
"MWBNXHoJdcU",
"32:25"
],
[
"الفصل الأول",
"الحركة الدائرية المنتظمة والقوة المركزية بالكامل |فيزياء تانية بكالوريا المنهج الجديد2027| عبدالمولي",
"hIQCL4whlOU",
"1:14:25"
],
[
"حل التقييمات",
"حل التقييم الأسبوعي الخامس فيزياء🔥| التقييم الخامس فيزياء تانية بكالوريا2027 | وائل عبدالمولي",
"qF76fqpyfC4",
"58:52"
],
[
"حل التقييمات",
"مراجعة شهر أكتوبر | فيزياء تانية ثانوي عام وازهر 2027 | شرح وحل أهم الأفكار🔥 | وائل عبدالمولي",
"VkqcyMoInb4",
"4:24:16"
],
[
"حل التقييمات",
"مراجعة شهر أكتوبر فيزياء تانية بكالوريا 2027 | حل تقييمات الوزارة🔥 | مستر وائل عبدالمولي",
"vppxTcdPwWw",
"39:03"
],
[
"الفصل الأول",
"كميه التحرك والطاقة الميكانيكية بالكامل | فيزياء تانية بكالوريا المنهج الجديد 2027🔥 | وائل عبدالمولي",
"t_sQOAy9Sd4",
"1:24:01"
],
[
"حل التقييمات",
"التقييم الأسبوعي الرابع فيزياء تانية بكالوريا 2027 | حل أهم أسئلة الوزارة🔥 | مستر وائل عبدالمولي",
"Y2p7SPfsvqc",
"25:48"
],
[
"حل التقييمات",
"حل تقييم الأسبوع التالت تانية بكالوريا2027 | حل تقييمات الوزارة الأسبوع التالت🔥| مستر وائل عبدالمولي",
"A2nupMQMHeg",
"1:19:13"
]
]
},
{
"teacher": "محمد كمال — Mr Balance",
"subject": "english",
"channel": "https://www.youtube.com/channel/UCOR21M2mPOrYHZjr_18lVcg",
"items": [
[
"المراجعات",
"ورشة Unit 2 و Unit 3 انجليزي تانية بكالوريا | كلمات وجرامر ومقالي وJRE",
"SbreV052ULM",
"3:05:31"
],
[
"The Lost World",
"قصة The Lost World تانية بكالوريا 2027 🔥 ملخص ومراجعة Chapter 1, 2, 3 | انجليزي مستر محمد كمال",
"IZXil-WOOAo",
"17:51"
],
[
"حل التقييمات",
"مراجعة إنجليزي تانية بكالوريا 2027🔥Unit 2 كاملة في 4 ساعات | Grammar \\u0026 Vocabulary وحل أسئلة الوزارة",
"hObyHbLlwOI",
"3:48:34"
],
[
"دروس متنوعة",
"إزاي اعرف الكلمة Noun ولا Verb ولا Adjectiveb - مشتقات الكلمة Derivatives تانية بكالوريا \\u0026  ث.ع 2027",
"p4XtfZUHib0",
"1:25:07"
],
[
"The Lost World",
"شرح قصة تانية بكالوريا 2027 Chapter 1,2,3 العالم المفقود -The Lost World  مستر محمد كمال Mr Balance",
"bZYcU4kVMSk",
"1:19:01"
],
[
"Unit 1",
"🔥شرح  unit 1 lesson 3 تانية بكالوريا إنجليزى 2027  منهج البكالوريا الجديد مستر محمد كمال Mr Balance",
"VyQhPWkdt7g",
"1:21:05"
],
[
"Unit 1",
"🔥شرح unit 1 تانية بكالوريا إنجليزى 2027  Relative Clauses منهج البكالوريا مستر محمد كمال Mr Balance",
"1bC4ld5bh-I",
"2:30:36"
]
]
},
{
"teacher": "شيماء فرغلي",
"subject": "english",
"channel": "https://www.youtube.com/channel/UCYcPFUfz75xsLJeLrsg7htw",
"items": [
[
"المراجعات",
"المراجعة النهائية انجليزي تانية ثانوي ازهر ترم اول 2027 🔥 | جرامر المنهج بالكامل | شيماء فرغلي",
"QqHmBAu366s",
"5:22:26"
],
[
"المراجعات",
"مراجعة كلمات منهج الانجليزي تانية ثانوي عام وازهر ترم اول 2027 🔥| مراجعة اهم الكلمات | شيماء فرغلي",
"6tV7NWTTV-s",
"2:32:39"
],
[
"المراجعات",
"المراجعة النهائية اسلاميك تانية ثانوي ازهر بالكامل ترم اول 2027🔥|هتقفل المنهج في ساعتين| شيماء فرغلي",
"wEH3k72Q5no",
"2:18:23"
],
[
"دروس متنوعة",
"شرح جرامر unit 6 انجليزي تانية ثانوي 2027🔥| شرح Relative Clauses تانية ثانوي عام وازهر | شيماء فرغلي",
"Okq_T6xfTmo",
"1:27:24"
],
[
"Unit 5",
"شرح جرامر unit 5 انجليزي تانية ثانوي 2027 🔥 | شرح question tag تانية ثانوي عام وازهر | شيماء فرغلي",
"-x-1WRrKm0c",
"53:32"
],
[
"المراجعات",
"مراجعة شهر نوفمبر انجليزي تانية ثانوي عام وازهر2027 🔥 | هتضمن امتحان شهر نوفمبر | شيماء فرغلي",
"SIeeCPoXIxM",
"1:54:19"
],
[
"Unit 3",
"شرح جرامر unit 3 بالكامل انجليزي تانية بكالوريا 🔥 | شرح Perpositional Phrases | شيماء فرغلي",
"5iHfKlgLoZc",
"42:03"
],
[
"المراجعات",
"مراجعة Vocabulary Unit 2 انجليزي تانية بكالوريا | هتضمن كلمات 2 unit في عشر دقايق 🔥 | شيماء فرغلي",
"BAx1cH2WYtQ",
"9:10"
],
[
"Unit 3",
"شرح جرامر Adjectives \\u0026 Adverbs unit 3 sec 2 🔥| انجليزي تانية ثانوي الترم الاول 2027 | شيماء فرغلي",
"aCf6z0s4Wk0",
"45:11"
],
[
"المراجعات",
"مراجعة شهر نوفمبر انجليزي تانية بكالوريا 2027|اقوي مراجعة علي unit 2هتضمن تقفل الامتحان| شيماء فرغلي",
"QMPqWweB_44",
"4:35:10"
],
[
"دروس متنوعة",
"فرم مهارات الكتابة بالكامل في اقل من ساعة 🔥| Writing Skills تانية ثانوي 2027 | شيماء فرغلي",
"d4Pqq9xARu8",
"1:45:16"
],
[
"حل التقييمات",
"شرح To + inf \\u0026 V-ing جرامر أولي وتانية بكالوريا 2027🔥| افهم القاعدة وهتضمن تحل أي سؤال | شيماء فرغلي",
"OwksUXlbSLI",
"49:46"
],
[
"Unit 2",
"شرح Unit 2 lesson 1 انجليزي تانية بكالوريا  2027🔥 |Reading \\u0026 vocabulary تانية بكالوريا المنهج الجديد",
"9hsj8fHRSgQ",
"2:18:17"
],
[
"حل التقييمات",
"مراجعة شهر أكتوبر انجليزي تانية ثانوي عام وأزهر 🔥| حل أهم أسئلة الوزارة عام وأزهر 2027 | شيماء فرغلي",
"dnA5Duh9bac",
"2:50:44"
]
]
},
{
"teacher": "محمود عبد العزيز",
"subject": "english",
"channel": "https://www.youtube.com/channel/UCJVfujlAhpvC9tbRAHGth7Q",
"items": [
[
"Unit 5",
"مراجعه يونت 5 تانية بكالوريا كامل 🔥 كلمات وجرامر وفهم قطع الفهم + هدية مذكرة مجانا ✅",
"GvUuOWiXmww",
"46:44"
],
[
"حل التقييمات",
"مراجعة Unit 4 تانية بكالوريا 2027 كاملة 🔥 Fronting و Present Perfect وحل وكلمات وقطع ",
"dRLwJQjHLVU",
"56:40"
],
[
"المراجعات",
"ملخص جرامر Unit 1 تانية بكالوريا في 14 دقيقة بس 🔥 | أقوى مراجعة مع المايسترو",
"AsieL-B-ONw",
"15:11"
],
[
"المراجعات",
"🚨 مراجعة أكتوبر إنجليزي تانية بكالوريا 2026 🔥 | Unit 1 كلمات + جرامر 💯",
"ZxCP_LuEq0Q",
"37:46"
],
[
"Unit 1",
"أقوى 100 جملة على Unit 1 تانية بكالوريا 🔥 | أفكار الامتحان كلها في فيديو واحد! ⚠️ ",
"A6rFXlrkTFw",
"1:05:06"
]
]
},
{
"teacher": "محمود عبدالله",
"subject": "english",
"channel": "https://www.youtube.com/channel/UCSc_L3gPh17XKGg8cFFRFLg",
"items": [
[
"Unit 5",
"فرم Unit 5 بالكامل 🔥 | إنجليزي تانية ثانوي عام وأزهر ترم أول 2027 | المنهج الجديد",
"U4uS8OzSMUc",
"28:45"
],
[
"Unit 4",
"شرح Unit 4 بالكامل انجليزي تانية بكالوريا | المنهج الجديد | انجليزي تانيه ثانوي بكالوريا 2027",
"iptjg0QvgmQ",
"1:13:48"
],
[
"Unit 4",
"شرح Unit 4 انجليزي تانية ثانوي عام و أزهر بالكامل | يونت 4 انجليزي تانيه ثانوي 2027",
"Kh_T4X86VhM",
"45:06"
],
[
"Unit 3",
"أقوى شرح Unit 3 تانية ثانوي عام و أزهر 2027 | إنجليزي شرح يونت 3 بالكامل | محمود عبداللاه",
"ZQBHlT7TqKU",
"39:18"
],
[
"Unit 3",
"شرح يونت 3 بالكامل إنجليزي تانية بكالوريا 2027 | إنجليزي المنهج الجديد | Unit 3 تانية ثانوي بكالوريا",
"qL56Q3cVK8c",
"48:40"
],
[
"Unit 2",
"🔥 شرح Unit 2 بالكامل | إنجليزي تانية ثانوي عام وأزهر 2027 | الترم الأول",
"GYMCBDGJ_Ec",
"51:35"
]
]
},
{
"teacher": "أحمد رمضان",
"subject": "english",
"channel": "https://www.youtube.com/channel/UCsc1JZbcHeJ-EFPTI3iNawg",
"items": [
[
"المراجعات",
"ورشة مراجعة ربع المنهج انجليزى تانية بكالوريا 2027 | شرح Units1, 2, 3 جرامر وكلمات واسكلز ومقالى",
"_EClzB8xbj4",
"6:29:18"
],
[
"Unit 4",
"شرح جرامر الوحدة الرابعة Unit 4 انجليزي تانية بكالوريا 2027 | Part 1 | التقديم Fronting",
"DwNXcKerl-E",
"1:14:02"
],
[
"حل التقييمات",
"معسكر مراجعة الوحدة التالتة (Unit 3) كلمات وجرامر وحل التقييمات انجليزى تانية بكالوريا 2027",
"tc4kwMh2BK0",
"4:36:21"
],
[
"Unit 3",
"شرح جرامر الوحدة التالتة (Unit 3) انجليزى تانية بكالوريا 2027  الجزء الثانى | شرح عبارات الاستدراك",
"bstjh_W15OY",
"1:05:51"
],
[
"Unit 3",
"شرح جرامر الوحدة التالتة (Unit 3) تانية بكالوريا 2027 | حروف جر المكان والزمان | شرح in / on /at",
"zQVbhC78Tek",
"1:13:10"
],
[
"حل التقييمات",
"شرح سؤال JRE تانية بكالوريا 2027 | حل عقدة سؤال JRE | التعامل مع مقالى تانية بكالوريا",
"WiqGMxvldTM",
"55:21"
]
]
},
{
"teacher": "حسام سامح",
"subject": "english",
"channel": "https://www.youtube.com/channel/UCdHd54bRSPlYjoH-U_zv4Ow",
"items": [
[
"حل التقييمات",
"Solving Vocabulary-2nd secondary (Revision 1-2-3)",
"llHLx3tBSkE",
"1:27:11"
],
[
"حل التقييمات",
"Solving Grammar-2nd secondary(Revision 1-2-3)",
"33iZJ_G6-Hs",
"56:31"
],
[
"المراجعات",
"مراجعة انجليزي تانية بكالوريا|شرح Skills للصف الثاني بكالوريا| انجليزي تانية بكالوريا 2027 (هام جدا)",
"9FFP90h4Fh0",
"1:05:35"
],
[
"The Lost World",
"مراجعه انجليزي تانيه بكالوريا|انجليزي تانية بكالوريا 2027| Revision Chapter 1,2 Novel the lost world",
"C-qGQP6-gBE",
"1:05:21"
],
[
"حل التقييمات",
"مراجعه يونت 1 انجليزي تانية بكالوريا 2027|حل جميع التقييمات|انجليزي تانيه بكالوريا 2027 (شرح وحل)",
"Z7JxsW45ons",
"4:59:59"
]
]
},
{
"teacher": "مستر شاكر",
"subject": "english",
"channel": "https://www.youtube.com/channel/UCe-PklOlJtuBtGvLsdhlqXw",
"items": [
[
"The Lost World",
"The Lost World شابتر 4 كامل 🔥 خيانة Gomez وفخ الهضبة | تانية بكالوريا 2027 | مستر شاكر",
"jLxN4weiGI8",
"6:48"
],
[
"المراجعات",
"جرامر Unit 2 و Unit 3 في مراجعة واحدة 🔥 | تانية بكالوريا 2027 | مستر شاكر",
"RVhUfpI6vU0",
"30:18"
],
[
"The Lost World",
"🔥 Chapter 3 | The Lost World 🌍 تانية بكالوريا 2027 | شرح وحل يخليك تقفل القصة 💯",
"QqSe5YF7le8",
"9:34"
]
]
},
{
"teacher": "محمد أيمن",
"subject": "english",
"channel": "https://www.youtube.com/channel/UCyYe6z3NslpSUnP17b6L1Gg",
"items": [
[
"The Lost World",
"عشرة فصول في فيديو واحد — ملخص The Lost World وحيلة الامتحان | قصة تانية بكالوريا",
"6BM8QuWh3zI",
"15:35"
]
]
},
{
"teacher": "بنسهّلهالك — محمد أبو العيون",
"subject": "arabic",
"channel": "https://www.youtube.com/channel/UCHHYxs1SQimeAw-oKnaLgaA",
"items": [
[
"دروس متنوعة",
"مراجعة منهج التعبير الكتابي كامل 🔥 | تانية بكالوريا 2027 | مستر محمد أبو العيون",
"9ru2_xiC27s",
"58:50"
],
[
"دروس متنوعة",
"مراجعة منهج النحو كامل 🔥 | تانية بكالوريا 2027 | مستر محمد أبو العيون",
"fz98f7i4PYY",
"1:31:51"
],
[
"دروس متنوعة",
"الإيجاز والإطناب والقيمة الحجاجية 🔥 | شرح البلاغة تانية بكالوريا 2027 | مستر محمد أبو العيون ",
"_de79dODDgY",
"25:25"
],
[
"دروس متنوعة",
"الهمزات 🔥| همزة القطع وألف الوصل والهمزة المتوسطة والمتطرفة | النطق والإملاء تانية بكالوريا 2027 ",
"8cs-sr6pS8A",
"45:18"
],
[
"دروس متنوعة",
"التقنية وصناعة الرأي 🔥| شرح درس القراءة والنص المعلوماتي تانية بكالوريا 2027 | مستر محمد أبو العيون",
"HsePDZ5_Xk0",
"31:19"
],
[
"دروس متنوعة",
"قصة عودة الروح توفيق الحكيم 🔥| روائع الأدب العربي تانية بكالوريا 2027 | مستر محمد أبو العيون",
"LhnNVuxiWn0",
"5:17"
],
[
"دروس متنوعة",
"مراجعة توقعات شهر أكتوبر لغة عربية🔥 | تانية بكالوريا 2027 | مستر محمد أبو العيون",
"3KMDY0Y27qs",
"1:42:57"
],
[
"دروس متنوعة",
"الممنوع من الصرف🔥| شرح النحو تانية بكالوريا 2027 | مستر محمد أبو العيون",
"sj71zBIEsg4",
"19:27"
],
[
"دروس متنوعة",
"كتابة فقرة حجاجية | التعبير تانية بكالوريا 2027 | شرح فرع التعبير بطريقة سهلة | مستر محمد أبو العيون",
"F3jribFEIvk",
"11:05"
]
]
},
{
"teacher": "أحمد عيد",
"subject": "arabic",
"channel": "https://www.youtube.com/channel/UCSLDqRez1wI0pd-vw-Hhu8Q",
"items": [
[
"دروس متنوعة",
"شرح درس البدل | تانية بكالوريا 2027",
"jWV_APKP8Xo",
"17:46"
]
]
},
{
"teacher": "محمد ماهر",
"subject": "arabic",
"channel": "https://www.youtube.com/channel/UC9ATr24vJ6YiwzSTjsNP8Pg",
"items": [
[
"دروس متنوعة",
"شرح منهج تانية بكالوريا 2027 - درس عبقرية عمر",
"woXHNXmEiZw",
"45:18"
],
[
"دروس متنوعة",
"حل تدريبات وا إسلاماه - تانية بكالوريا كتاب الامتحان 2027",
"OZlTIMUbjig",
"17:41"
],
[
"دروس متنوعة",
"حل تدريبات كفاح طيبة - تانية بكالوريا كتاب الامتحان 2027",
"U6VQJLYtbRA",
"18:59"
],
[
"دروس متنوعة",
"حل تدريبات عودة الروح - تانية بكالوريا كتاب الامتحان 2027",
"aOsEkQ5H-GQ",
"26:08"
],
[
"دروس متنوعة",
"حل تدريبات حكايات الغريب - تانية بكالوريا كتاب الامتحان 2027",
"A7W1uhsjazM",
"22:43"
]
]
}
];

function ensureTeacherChannels() {
  if (getSetting('teacher_channels_v1') === '1') return;
  const sec = (h) => { const p = String(h || '').split(':').map(Number); return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p.length === 2 ? p[0] * 60 + p[1] : 0; };
  let added = 0, skipped = 0, newUnits = 0, teachersDone = 0;
  TEACHER_CHANNEL_DATA.forEach((t) => {
    const subject = db.prepare('SELECT * FROM subjects WHERE slug = ?').get(t.subject);
    if (!subject) return;
    const term = db.prepare('SELECT id FROM terms WHERE subject_id = ? ORDER BY sort, id').get(subject.id);
    if (!term) return;
    const teacher = db.prepare('SELECT id FROM teachers WHERE TRIM(name) = ? LIMIT 1').get(t.teacher);
    if (!teacher) return;
    db.prepare('UPDATE teachers SET channel_url = ? WHERE id = ? AND (channel_url IS NULL OR TRIM(channel_url) = \'\')').run(t.channel, teacher.id);
    teachersDone += 1;
    t.items.forEach(([unitName, title, yt, len]) => {
      if (!yt) return;
      if (db.prepare('SELECT id FROM lectures WHERE youtube_id = ? LIMIT 1').get(yt)) { skipped += 1; return; }
      let unit = db.prepare('SELECT id FROM units WHERE term_id = ? AND TRIM(name_ar) = ? LIMIT 1').get(term.id, unitName);
      if (!unit) {
        const sortRow = db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM units WHERE term_id = ?').get(term.id);
        const r = db.prepare('INSERT INTO units(term_id, name_ar, name_en, sort) VALUES(?,?,?,?)').run(term.id, unitName, unitName, sortRow.n);
        unit = { id: Number(r.lastInsertRowid) }; newUnits += 1;
      }
      const sortRow = db.prepare('SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM lectures WHERE chapter_id = ?').get(unit.id);
      db.prepare(`INSERT INTO lectures(teacher_id, subject_id, chapter_id, title, description, youtube_id, external_url, duration_sec, sort, published, term, created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(teacher.id, subject.id, unit.id, title, '', yt, null, sec(len), sortRow.n, 1, 'term1', now());
      added += 1;
    });
  });
  setSetting('teacher_channels_v1', '1');
  console.log('[channels] lectures: +' + added + ', skipped ' + skipped + ', teachers ' + teachersDone + ', units +' + newUnits);
}


/* مدرسين جداد لكل مادة من قنوات رسمية فيها محاضرات تانية بكالوريا 2027 (idempotent، بدون حذف). */
const NEW_TEACHERS_DATA = [
{
"teacher": "أحمد قاسم — تاريخ",
"subject": "history",
"channel": "https://www.youtube.com/@mrahmed3473",
"items": [
[
"المراجعات",
"مراجعة ليلة الامتحان تاريخ تانية ثانوي 2027 | المنهج كامل في أقوى مراجعة مع مستر أحمد قاسم",
"YiLYiAzsvKM",
"1:34:45"
],
[
"المراجعات",
"مراجعة ليلة الامتحان تاريخ تانية ثانوي الترم الأول 2027 | مراجعة المنهج كامل",
"zH8LXpzID70",
"1:15:51"
],
[
"المراجعات",
"مراجعة الوحدة الثالثة تاريخ تانية بكالوريا 2027 | الاستعمار وحركات التحرر الوطني ودور مصر",
"KmRlArV785I",
"1:28:55"
],
[
"المراجعات",
"المراجعة النهائية تاريخ تانية ثانوي الترم الأول 2027 | عام و أزهر  ",
"3qhamX5WBpU",
"1:53:14"
],
[
"الوحدة الأولى",
"دور مصر في دعم حركات التحرر الوطني – تاريخ تانية بكالوريا 2027",
"BJxRDZtYQAo",
"59:28"
],
[
"الوحدة الأولى",
"مرتكزات الدور المصري إقليميا ودوليا | تاريخ تانية بكالوريا 2027",
"1sz7mhu1b40",
"1:08:55"
],
[
"الوحدة الأولى",
"حركات التحرر الوطني ضد الاحتلال البريطاني و الإسباني | تاريخ وطني 2027 – تاريخ تانية بكالوريا",
"LTkEle8SwpA",
"51:10"
],
[
"حل التقييمات",
"مراجعة الوحدة الثانية | حل أسئلة كتاب الامتحان | تاريخ تانية بكالوريا | مراجعة شهر نوفمبر ",
"sisdQAlgOtw",
"1:56:38"
],
[
"المراجعات",
"مراجعه شاملة للوحده الثانية | مراجعة شهر نوفمبر | تاريخ تانية بكالوريا 2027 ",
"VHmXE4FrUjI",
"1:40:19"
],
[
"الوحدة الأولى",
"تدريبات ثورة 23 يوليو 1952 | تاريخ تانية بكالوريا 2027 ",
"hhNZITUraxY",
"57:23"
],
[
"الوحدة التانية",
"ثورة 23 يوليو 1952 | تاريخ تانية بكالوريا 2027 الدرس الثالث الوحدة الثانية",
"20jOl18vLMQ",
"1:10:00"
],
[
"الوحدة الأولى",
"تدريبات صمود الشعب المصري ومقاومة المحتل | تاريخ تانية بكالوريا 2027",
"Oc75f3_I5Nk",
"58:58"
]
]
},
{
"teacher": "مستر أحمد صقر — فيزياء",
"subject": "physics",
"channel": "https://www.youtube.com/@ahmedsakr573",
"items": [
[
"حل التقييمات",
"مراجعة شهر نوفمبر فيزياء تانية بكالوريا 2027  | شرح المنهج وحل أهم أفكار الامتحان | مستر أحمد صقر",
"JGmKnC7j6Ew",
"1:01:17"
],
[
"الفصل الثاني",
"شرح البندول الزنبركي من الصفر للاحتراف | فيزياء تانية بكالوريا 2027 | الفصل الثاني | مستر أحمد صقر",
"enYqAHCWCQw",
"1:08:05"
],
[
"الفصل الثاني",
" الحركة التوافقية البسيطة  | المحاضرة الأولى الفصل الثاني | فيزياء تانية بكالوريا 2027",
"ceyZ6cZTlbc",
"1:11:13"
],
[
"حل التقييمات",
"شرح قوانين كبلر والجاذبية الكونية وحل أسئلة كتاب المدرسة| فيزياء تانية بكالوريا 2027 | المحاضرة 12",
"WflOPDgfDs4",
"1:21:15"
],
[
"الفصل الأول",
"الحركة الدائرية الأفقية والرأسية | شرح المحاضرة 11 كاملة | فيزياء تانية بكالوريا 2027",
"sJPW_xTxGHs",
"1:25:20"
],
[
"حل التقييمات",
"حل تقييم الدرس العاشر كامل | الحركة الدائرية المنتظمة والقوة المركزية | فيزياء تانية بكالوريا 2027",
"oIYjMm0tRac",
"16:51"
],
[
"الفصل الأول",
"الحركة الدائرية المنتظمة والقوة المركزية | المحاضرة 10 فيزياء تانية بكالوريا 2027 ",
"tW_U3PdL9XE",
"1:18:33"
],
[
"الفصل الأول",
"كمية التحرك والطاقة الميكانيكية | المحاضرة 9 فيزياء تانية بكالوريا 2027 | مستر أحمد صقر",
"LmbpefU6N04",
"58:48"
],
[
"الفصل الأول",
"شرح قانون حفظ كمية التحرك بالكامل | المحاضرة الثامنة | فيزياء تانية بكالوريا 2027",
"uFKkmjMIODI",
"1:09:52"
],
[
"حل التقييمات",
"حل تقييم الدرس التاسع | كمية التحرك والطاقة الميكانيكية | فيزياء تانية بكالوريا 2027",
"30b1lMQ3ZEk",
"14:39"
],
[
"حل التقييمات",
"حل تقييم الأسبوع السابع والثامن فيزياء تانية بكالوريا 2027 | كمية التحرك والدفع وحفظ كمية التحرك",
"KiX6hpwVY4Q",
"50:44"
],
[
"الفصل الأول",
"شرح الدرس السابع كامل كمية التحرك والدفع | فيزياء تانية بكالوريا 2027 | مستر أحمد صقر",
"-KCFF87kB80",
"1:13:28"
],
[
"حل التقييمات",
"مراجعة شهر أكتوبر فيزياء تانية بكالوريا 2027 الجزء الثاني | حل التقييمات وأهم أسئلة امتحان الشهر ",
"fi_En23kFBM",
"1:18:25"
],
[
"حل التقييمات",
"مراجعة شهر أكتوبر فيزياء تانية بكالوريا 2027 | شرح شامل + حل التقييمات والاختبارات | مستر أحمد صقر",
"jW4HmtUivic",
"1:48:40"
],
[
"الفصل الأول",
"شرح الدرس السادس | القدرة والكفاءة | فيزياء تانية بكالوريا 2027 | مستر أحمد صقر",
"AG45tJ-sRMU",
"1:23:30"
],
[
"الفصل الأول",
"القدرة والكفاءة هتفهمهم بطريقة مختلفة| برومو المحاضرة السادسة | فيزياء تانية بكالوريا 2027",
"qAsZHYOSejw",
"0:58"
],
[
"حل التقييمات",
"حل تقييم الأسبوع الرابع فيزياء تانية بكالوريا 2027 | عزم القوة | حل شامل بالتفصيل مع مستر أحمد صقر",
"Z8E72OeoI2w",
"19:52"
],
[
"حل التقييمات",
"حل تقييم الأسبوع الثالث | المقذوفات بزاوية | فيزياء تانية بكالوريا 2027",
"LbO8_I5Ol_U",
"36:32"
],
[
"الفصل الأول",
"شرح الدرس الخامس | اتزان القوى | فيزياء تانية ثانوي بكالوريا 2027 | مستر أحمد صقر",
"RNZYSJ09J6g",
"1:16:52"
],
[
"حل التقييمات",
"حل التقييم الأسبوعي الثاني فيزياء تانية بكالوريا 2027 | المقذوفات الأفقية",
"y8Is7iJ_fpg",
"23:49"
],
[
"الفصل الأول",
"عزم القوة | شرح الدرس الرابع فيزياء تانية ثانوي بكالوريا 2027 | مستر أحمد صقر",
"ZqjBm_xwrD0",
"57:05"
]
]
},
{
"teacher": "يسرا حسن — إنجليزي",
"subject": "english",
"channel": "https://www.youtube.com/@YousraHassanOfficial",
"items": [
[
"حل التقييمات",
"حل كتاب المعاصر Lessons 1\\u00262 unit 3 | انجليزي تانية بكالوريا 2027",
"IdMGWDFuhwk",
"1:30:29"
],
[
"دروس متنوعة",
"شرح مقالي تانية بكالوريا 2027 | Persuasive \\u0026 Analytical Essay من الصفر | SKILLS #1",
"3-MPBvv9ChM",
"1:07:00"
],
[
"المراجعات",
"مراجعة unit 1 انجليزي تانية بكالوريا | انجليزي تانية بكالوريا 2027",
"2Zmf25fMaC8",
"6:33:00"
],
[
"Unit 1",
"شرح يونت 1  انجليزي تانية بكالوريا | SOCIAL MEDIA AND SELF-IMAGE | الترم الاول 2027",
"DJRiUz2Rxhk",
"2:00:13"
]
]
},
{
"teacher": "نيروز محمد — عربي",
"subject": "arabic",
"channel": "https://www.youtube.com/@Nayrouzmohamed1",
"items": [
[
"المراجعات",
"أقوى مراجعة نهائية نحو الترم الأول بالكامل في ساعة🔥|حل اهم اسئلة نحو تانية بكالوريا 2027 | ميس نيروز",
"LNjoHkz20Y8",
"43:38"
],
[
"حل التقييمات",
"شرح العطف نحو تانية بكالوريا منهج جديد 2027🔥|شرح وحل أهم تريكات العطف بالكامل في ساعة|ميس نيروز محمد",
"d-eopDzA85w",
"49:08"
],
[
"المراجعات",
"أقوى مراجعة نص منهج العربي بالكامل تانية بكالوريا منهج جديد 2027🔥| أهم التريكات والأفكار| نيروز محمد",
"JOa-gdeJfpA",
"1:53:48"
],
[
"المراجعات",
"أقوى مراجعة ربع منهج العربي بالكامل تانية بكالوريا 2027🔥 | هتلم كل المتراكم وأهم التريكات| ميس نيروز",
"a4I2Sz_HX8w",
"1:48:39"
],
[
"حل التقييمات",
"شرح البدل نحو تانية بكالوريا منهج جديد 2027🔥|شرح وحل أهم انواع البدل بالكامل في فيديو واحد|ميس نيروز",
"ycl9g96b5Iw",
"1:09:05"
],
[
"حل التقييمات",
"شرح الإيجاز بالكامل في ساعة | شرح وحل بلاغة تانية بكالوريا منهج جديد 2027 | ميس نيروز محمد",
"YpgbTBFcGtY",
"1:02:26"
],
[
"حل التقييمات",
"شرح الاطناب وانواعه بلاغة تانية بكالوريا منهج جديد 2027|شرح وحل الاطناب بالكامل في نص ساعة|ميس نيروز",
"ZZ-IJdkAiGA",
"26:37"
],
[
"حل التقييمات",
"شرح النعت وأنواعه نحو تانية بكالوريا منهج جديد 2027🔥| شرح وحل اهم افكارالنعت بالكامل | ميس نيروزمحمد",
"B3RZB7nIm8o",
"1:22:11"
],
[
"حل التقييمات",
"ورشة حل علي نص العلم نور🔥|حل أهم اسئلة كتاب الامتحان نصوص تانية ثانوي بكالوريا منهج جديد 2027 |نيروز",
"U4eu5OWDqQ8",
"15:33"
],
[
"دروس متنوعة",
"إزاي تعمل حوار تانية ثانوي بكالوريا منهج جديد 2027🔥| هتضمن سؤال إجراء الحوار في تلت ساعة | ميس نيروز",
"g2ghukFEIJk",
"22:39"
],
[
"دروس متنوعة",
"الممنوع من الصرف نحو تانية بكالوريا منهج جديد 2027🔥| هتلم كل التريكات في فيديو واحد | ميس نيروزمحمد",
"7ewR7Mbm8VI",
"47:38"
]
]
}
];

function ensureNewTeachers() {
  if (getSetting('new_teachers_v1') === '1') return;
  const sec = (h) => { const p = String(h || '').split(':').map(Number); return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p.length === 2 ? p[0] * 60 + p[1] : 0; };
  let added = 0, skipped = 0, newTeachers = 0, newUnits = 0;
  NEW_TEACHERS_DATA.forEach((t) => {
    const subject = db.prepare('SELECT * FROM subjects WHERE slug = ?').get(t.subject);
    if (!subject) return;
    const term = db.prepare('SELECT id FROM terms WHERE subject_id = ? ORDER BY sort, id').get(subject.id);
    if (!term) return;
    let teacher = db.prepare('SELECT id FROM teachers WHERE TRIM(name) = ? LIMIT 1').get(t.teacher);
    if (!teacher) {
      const r = db.prepare('INSERT INTO teachers(name, subject_id, channel_url, site_url, grade, term, tier, created_at) VALUES(?,?,?,?,?,?,?,?)')
        .run(t.teacher, subject.id, t.channel, '', '2 Bac', 'term1', '', now());
      teacher = { id: Number(r.lastInsertRowid) }; newTeachers += 1;
    }
    t.items.forEach(([unitName, title, yt, len]) => {
      if (!yt) return;
      if (db.prepare('SELECT id FROM lectures WHERE youtube_id = ? LIMIT 1').get(yt)) { skipped += 1; return; }
      let unit = db.prepare('SELECT id FROM units WHERE term_id = ? AND TRIM(name_ar) = ? LIMIT 1').get(term.id, unitName);
      if (!unit) {
        const sortRow = db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM units WHERE term_id = ?').get(term.id);
        const r = db.prepare('INSERT INTO units(term_id, name_ar, name_en, sort) VALUES(?,?,?,?)').run(term.id, unitName, unitName, sortRow.n);
        unit = { id: Number(r.lastInsertRowid) }; newUnits += 1;
      }
      const sortRow = db.prepare('SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM lectures WHERE chapter_id = ?').get(unit.id);
      db.prepare(`INSERT INTO lectures(teacher_id, subject_id, chapter_id, title, description, youtube_id, external_url, duration_sec, sort, published, term, created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(teacher.id, subject.id, unit.id, title, '', yt, null, sec(len), sortRow.n, 1, 'term1', now());
      added += 1;
    });
  });
  setSetting('new_teachers_v1', '1');
  console.log('[newteachers] teachers +' + newTeachers + ', lectures +' + added + ', skipped ' + skipped + ', units +' + newUnits);
}


/* دفعة تانية: فيديوهات تانية بكالوريا اللي كانت مكتوبة «تانيه/تانيه ثانوي» (idempotent، بدون حذف). */
const TEACHER_CHANNEL_DATA_V2 = [
{
"teacher": "مارينا عاطف",
"subject": "history",
"items": [
[
"الوحدة الأولى",
"مراجعه تاريخ تانيه بكالوريا 2027 | مراجعه الوحده الاولي تاريخ تانيه بكالوريا",
"_DoL0sVg2dg",
"1:14:06"
]
]
},
{
"teacher": "مهاب سلامة",
"subject": "history",
"items": [
[
"المراجعات",
"أفضل مراجعة تاريخ تانيه بكالوريا شرح التاريخ في ساعتين ✅👌 هتفرم المنهج 🔥",
"8QbnjqbJyLU",
"2:16:29"
],
[
"الوحدة الأولى",
"شرح بناء الدوله المصريه تانيه ثانوي بكالوريا 🔥✅ افضل شرح في مصر 📌🚨",
"0lVGXARqxfs",
"1:01:50"
]
]
},
{
"teacher": "أشرف حسام",
"subject": "physics",
"items": [
[
"الفصل الأول",
"فيزياء تانيه بكالوريا 2027 | شرح الدرس السابع فيزياء تانيه بكالوريا | كميه التحرك والدفع",
"j83v_FC2y6Y",
"42:58"
],
[
"الفصل الأول",
"مراجعه فيزياء تانيه بكالوريا 2027 | مراجعه الوحده الاولي فيزياء تانيه بكالوريا 2027",
"89CEkm1tG6w",
"2:31:30"
]
]
},
{
"teacher": "محمود مجدي",
"subject": "physics",
"items": [
[
"المراجعات",
"اقوي ملخص للانكسار الموجات والانعكاس الكلي | study with 7oda | تانيه بكالوريا | دفعه ٢٠٢٧ | فيزياء ",
"nxarc2Tzg-Q",
"34:31"
]
]
},
{
"teacher": "وائل عبد المولى",
"subject": "physics",
"items": [
[
"المراجعات",
"اقوي مراجعة علي الوحدة الأولي فيزياء تانيه بكالوريا2027|هتقفل افكار الوحدة الأولي بالكامل🔥|عبدالمولي",
"dru9WhPL6RA",
"5:18:25"
]
]
},
{
"teacher": "محمود عبد العزيز",
"subject": "english",
"items": [
[
"Unit 1",
"مراجعه انجليزي تانيه بكالوريا 2027 | مراجعه unit 1 و 2 و 3 كلمات + جرامر + قطعة فهم + J.R.E 🔥",
"8V04sDAlavY",
"1:16:35"
],
[
"حل التقييمات",
"تانيه بكالوريا ✅ |حل وشرح التقيم الاسبوعي الاول 🚨| الدرس الأول |  المايستروا مستر محمود عبد العزيز ",
"JDHWlPqhwFA",
"17:40"
],
[
"دروس متنوعة",
"تانيه بكالوريا -🔥 مستحيل تغلط في حالات If بعد الفيديو ده! | كل الـ Conditionals والبدائل في درس واحد",
"uR261Gy6R3o",
"36:02"
]
]
},
{
"teacher": "محمود عبدالله",
"subject": "english",
"items": [
[
"Unit 5",
"فرم Unit 5 انجليزي تانيه بكالوريا بالكامل | اخر يونت في المنهج | يونت 5 تانيه بكالوريا 2027",
"RSvgmI3Exjs",
"59:16"
]
]
}
];

function ensureTeacherChannels2() {
  if (getSetting('teacher_channels_v2') === '1') return;
  const sec = (h) => { const p = String(h || '').split(':').map(Number); return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p.length === 2 ? p[0] * 60 + p[1] : 0; };
  let added = 0, skipped = 0, newUnits = 0;
  TEACHER_CHANNEL_DATA_V2.forEach((t) => {
    const subject = db.prepare('SELECT * FROM subjects WHERE slug = ?').get(t.subject);
    if (!subject) return;
    const term = db.prepare('SELECT id FROM terms WHERE subject_id = ? ORDER BY sort, id').get(subject.id);
    if (!term) return;
    const teacher = db.prepare('SELECT id FROM teachers WHERE TRIM(name) = ? LIMIT 1').get(t.teacher);
    if (!teacher) return;
    t.items.forEach(([unitName, title, yt, len]) => {
      if (!yt) return;
      if (db.prepare('SELECT id FROM lectures WHERE youtube_id = ? LIMIT 1').get(yt)) { skipped += 1; return; }
      let unit = db.prepare('SELECT id FROM units WHERE term_id = ? AND TRIM(name_ar) = ? LIMIT 1').get(term.id, unitName);
      if (!unit) {
        const sortRow = db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM units WHERE term_id = ?').get(term.id);
        const r = db.prepare('INSERT INTO units(term_id, name_ar, name_en, sort) VALUES(?,?,?,?)').run(term.id, unitName, unitName, sortRow.n);
        unit = { id: Number(r.lastInsertRowid) }; newUnits += 1;
      }
      const sortRow = db.prepare('SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM lectures WHERE chapter_id = ?').get(unit.id);
      db.prepare(`INSERT INTO lectures(teacher_id, subject_id, chapter_id, title, description, youtube_id, external_url, duration_sec, sort, published, term, created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(teacher.id, subject.id, unit.id, title, '', yt, null, sec(len), sortRow.n, 1, 'term1', now());
      added += 1;
    });
  });
  setSetting('teacher_channels_v2', '1');
  console.log('[channels2] lectures: +' + added + ', skipped ' + skipped + ', units +' + newUnits);
}

/* تنضيف مساحة آمن: كاش صور صفحات الـPDF (بيتعاد توليده) وفيديوهات مش مربوطة بمحاضرة. */
function spaceCleanup() {
  if (getSetting('space_cleanup_v1') === '1') return;
  const dirSize = (dir) => {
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
  };
  const mb = (n) => Math.round(n / 1048576);
  const report = { before: {}, after: {}, deleted: [] };
  const pdfPages = path.join(config.dataDir, 'pdfpages');
  const videosDir = path.join(config.dataDir, 'videos');
  report.before.data = mb(dirSize(config.dataDir));
  report.before.pdfpages = mb(dirSize(pdfPages));
  report.before.videos = mb(dirSize(videosDir));
  try { fs.rmSync(pdfPages, { recursive: true, force: true }); fs.mkdirSync(pdfPages, { recursive: true }); report.deleted.push('pdfpages'); } catch (e) { report.pdfErr = String(e).slice(0, 80); }
  let kept = 0, removed = 0;
  try {
    const used = new Set(db.prepare("SELECT video_path FROM lectures WHERE video_path IS NOT NULL AND video_path <> ''").all()
      .map((r) => path.basename(String(r.video_path))));
    fs.readdirSync(videosDir).forEach((name) => {
      const full = path.join(videosDir, name);
      let st; try { st = fs.statSync(full); } catch (e) { return; }
      if (!st.isFile()) return;
      if (used.has(name)) { kept += 1; return; }
      try { fs.unlinkSync(full); removed += 1; } catch (e) {}
    });
    report.deleted.push('videos_unlinked:' + removed);
    report.videos_kept = kept;
  } catch (e) { report.videoErr = String(e).slice(0, 80); }
  report.after.data = mb(dirSize(config.dataDir));
  report.after.pdfpages = mb(dirSize(pdfPages));
  report.after.videos = mb(dirSize(videosDir));
  setSetting('space_cleanup_report', JSON.stringify(report));
  setSetting('space_cleanup_v1', '1');
  console.log('[cleanup] ' + JSON.stringify(report));
}

/* وحدة ملازم الفيزياء للترم الثاني: مكان فاضي بتستقبل ملازم الفصل الثاني.
   بتتعمل بعد كل خطوات التنضيف اللي بتشيل الوحدات اللي مفيهاش محاضرات. */
function ensureTerm2BookletUnit() {
  const subject = db.prepare("SELECT id FROM subjects WHERE slug = 'physics'").get();
  if (!subject) return;
  const term1 = db.prepare('SELECT id FROM terms WHERE subject_id = ? ORDER BY sort, id LIMIT 1').get(subject.id);
  const term2 = db.prepare('SELECT id FROM terms WHERE subject_id = ? ORDER BY sort DESC, id DESC LIMIT 1').get(subject.id);
  if (!term2) return;

  /* الترم الثاني: وحدة ملازم الفيزياء بس */
  const T2_NAME = 'ملازم الفيزياء — الترم الثاني';
  if (!db.prepare('SELECT id FROM units WHERE term_id = ? AND TRIM(name_ar) = ? LIMIT 1').get(term2.id, T2_NAME)) {
    const sortRow = db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM units WHERE term_id = ?').get(term2.id);
    db.prepare('INSERT INTO units(term_id, name_ar, name_en, sort) VALUES(?,?,?,?)')
      .run(term2.id, T2_NAME, 'Physics booklets — term 2', sortRow.n);
    console.log('[seed] added term-2 unit: ' + T2_NAME);
  }

  /* مراجعة عبد المعبود — الفصل الثاني تبع الترم الأول (الفصل الثاني بيتدرّس في الترم الأول).
     لو الوحدة موجودة في الترم التاني بننقلها زي ما هي — من غير وحدة جديدة ومن غير نسخ. */
  const REV_NAME = 'مراجعة عبد المعبود — الفصل الثاني';
  if (!term1) return;
  const sortAfterAnchor = () => {
    const anchor = db.prepare('SELECT sort FROM units WHERE term_id = ? AND TRIM(name_ar) = ? LIMIT 1').get(term1.id, 'ملازم الفيزياء');
    const n = anchor
      ? Number(anchor.sort) + 1
      : Number(db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM units WHERE term_id = ?').get(term1.id).n);
    db.prepare('UPDATE units SET sort = sort + 1 WHERE term_id = ? AND sort >= ?').run(term1.id, n);
    return n;
  };
  let rev = db.prepare('SELECT id, term_id, sort FROM units WHERE term_id = ? AND TRIM(name_ar) = ? ORDER BY id LIMIT 1')
    .get(term1.id, REV_NAME);
  const others = db.prepare(`SELECT u.id, u.term_id FROM units u JOIN terms t ON t.id = u.term_id
    WHERE t.subject_id = ? AND TRIM(u.name_ar) = ? AND u.term_id <> ? ORDER BY u.id`).all(subject.id, REV_NAME, term1.id);
  if (!rev && others.length) {
    /* مفيش نسخة في الترم الأول: بننقل الوحدة الموجودة زي ما هي (دروسها وملفاتها ومحاضراتها) */
    const src = others.shift();
    const targetSort = sortAfterAnchor();
    db.prepare('UPDATE units SET term_id = ?, sort = ? WHERE id = ?').run(term1.id, targetSort, src.id);
    const moved = Number(db.prepare("UPDATE lectures SET term = 'term1' WHERE chapter_id = ?").run(src.id).changes) || 0;
    rev = { id: src.id, term_id: term1.id, sort: targetSort };
    console.log('[cleanup] moved Abdel Maaboud review unit ' + src.id + ' from term ' + src.term_id + ' to term 1, sort '
      + targetSort + ' (after «ملازم الفيزياء»), lectures updated ' + moved);
  }
  if (!rev) {
    const targetSort = sortAfterAnchor();
    const res = db.prepare('INSERT INTO units(term_id, name_ar, name_en, sort) VALUES(?,?,?,?)')
      .run(term1.id, REV_NAME, 'Abdel Maaboud review — chapter 2', targetSort);
    rev = { id: Number(res.lastInsertRowid), term_id: term1.id, sort: targetSort };
    console.log('[seed] added term-1 unit: ' + REV_NAME + ' (sort ' + targetSort + ')');
  }
  /* أي نسخة زيادة بنفس الاسم في ترم تاني بتتدمج في وحدة الترم الأول وتتشال */
  others.forEach((dup) => {
    const lesMoved = Number(db.prepare('UPDATE lessons SET unit_id = ? WHERE unit_id = ?').run(rev.id, dup.id).changes) || 0;
    const lecsMoved = Number(db.prepare("UPDATE lectures SET chapter_id = ?, term = 'term1' WHERE chapter_id = ?").run(rev.id, dup.id).changes) || 0;
    db.prepare('DELETE FROM units WHERE id = ?').run(dup.id);
    console.log('[cleanup] merged duplicate review unit ' + dup.id + ' (term ' + dup.term_id + ') into ' + rev.id
      + ' — lessons moved ' + lesMoved + ', lectures moved ' + lecsMoved);
  });
  /* بعد الدمج ممكن يبقى نفس المحاضرة مرتين في نفس الخانة — بنسيب واحدة بس */
  const dupLectures = db.prepare(`SELECT youtube_id, COUNT(*) AS c, MIN(id) AS keep FROM lectures
    WHERE chapter_id = ? AND youtube_id IS NOT NULL AND youtube_id <> ''
    GROUP BY youtube_id HAVING COUNT(*) > 1`).all(rev.id);
  dupLectures.forEach((d) => {
    const gone = Number(db.prepare('DELETE FROM lectures WHERE chapter_id = ? AND youtube_id = ? AND id <> ?')
      .run(rev.id, d.youtube_id, d.keep).changes) || 0;
    if (gone) console.log('[cleanup] dropped ' + gone + ' duplicate lecture(s) for ' + d.youtube_id + ' in unit ' + rev.id);
  });

  /* محاضرة مراجعة الفصل الثاني جوه خانتها — بتتضاف مرة واحدة بس. */
  const yt = 'HZQ1tmKHU9g';
  const title = 'مراجعة الفصل الثاني كاملا هدية | شرح وحل وتطبيق | فيزياء 2 بكالوريا | أ/ محمد عبد المعبود';
  if (!db.prepare('SELECT id FROM lectures WHERE youtube_id = ? AND chapter_id = ? LIMIT 1').get(yt, rev.id)) {
    const teacher = db.prepare("SELECT id FROM teachers WHERE name LIKE '%عبد المعبود%' ORDER BY id LIMIT 1").get();
    const sortRow = db.prepare('SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM lectures WHERE chapter_id = ?').get(rev.id);
    db.prepare(`INSERT INTO lectures(teacher_id, subject_id, chapter_id, title, description, youtube_id, external_url, duration_sec, sort, published, term, created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(teacher ? teacher.id : null, subject.id, rev.id, title, '', yt, '', 0, sortRow.n, 1, 'term1', now());
    console.log('[seed] added Abdel Maaboud chapter-2 review lecture');
  }
}

/* One-off: the order of the lectures inside each chapter follows the order in the
   seed files, so a chapter like «حل التقييمات» runs week 1 → week 15 even for the
   lectures that were already in the database. */
function applySeedOrder() {
  if (getSetting('seed_order_v1') === '1') return;
  const upd = db.prepare('UPDATE lectures SET title = ?, sort = ? WHERE youtube_id = ? AND (title <> ? OR sort <> ?)');
  let fixed = 0;
  ['./lectures-seed', './arabic-seed', './history-seed', './masdar-seed', './english-seed'].forEach((m) => {
    let mod;
    try { mod = require(m); } catch (e) { return; }
    (mod.TEACHERS || []).forEach((t) => t.chapters.forEach((ch) => {
      ch.items.forEach((item, i) => { fixed += Number(upd.run(item[0], i + 1, item[2], item[0], i + 1).changes) || 0; });
    }));
  });
  if (fixed) console.log(`[seed] seed order applied to ${fixed} lecture(s)`);
  setSetting('seed_order_v1', '1');
}

/* One-off: every teacher's recurring extra content gets its own خانة inside his
   section (المراجعات، حل التقييمات، حل كتاب الوافي، اختبر نفسك، بنك أسئلة), so the
   lessons keep their own order. New lectures are seeded straight into these
   chapters; this moves the ones that were already in the database. */
function applyTeacherContentChapters() {
  if (getSetting('teacher_content_chapters_v1') === '1') return;
  const moves = [
    ['physics', 'المراجعات', ['oz1evXv_h9g', 'M0hPjGlSZRE']],
    ['physics', 'حل التقييمات', ['lFvsF9eIUYo', 'TTwEnljv5FA', 'v0yE9dm8l6s']],
    ['physics', 'حل كتاب الوافي', ['7IMYZtneCFU', 'k5WnDQRA8Ps', 'WinCFmGdvfw', 'hasCeSDglFo', 'wI9kQ01xLpE', 'YcPzHJb81bY']],
    ['history', 'المراجعات', ['PdnntmcaRRM', 'g4k5Fu8H0KQ']],
    ['history', 'حل التقييمات', ['AkovgXA321I', 'bs9emO2Kt7Q', 'gTzc0RvSVjo']],
    ['history', 'اختبر نفسك', ['znnsI60D90w', 'iGBuv79w3Q4', '8iAStOacoD4', 'R14CbgFqXuo', '7OcYc3pDzPQ',
      'k-LMP0MuW-Y', 'PNWuEXOXGVA', 'p8yh7IQ6Mnw', 'sCNfFhcr3Qo']],
    ['history', 'بنك أسئلة', ['0G0iUaEmFBw', 'bHh3kXr7Pic', 'dfZryu_UK9c']],
  ];
  let moved = 0;
  moves.forEach(([slug, chapterName, ids]) => {
    const subject = db.prepare('SELECT id FROM subjects WHERE slug = ?').get(slug);
    if (!subject) return;
    const term = db.prepare('SELECT id FROM terms WHERE subject_id = ? ORDER BY sort, id LIMIT 1').get(subject.id);
    if (!term) return;
    const chapter = db.prepare('SELECT id FROM units WHERE term_id = ? AND TRIM(name_ar) = ? LIMIT 1').get(term.id, chapterName);
    if (!chapter) return;
    const upd = db.prepare('UPDATE lectures SET chapter_id = ?, sort = ? WHERE youtube_id = ?');
    ids.forEach((yt, i) => { moved += Number(upd.run(chapter.id, i + 1, yt).changes) || 0; });
  });
  console.log(`[seed] content chapters: ${moved} lecture(s) moved`);
  setSetting('teacher_content_chapters_v1', '1');
}

/* One-off: النصوص informations, prose and بلاغة became one «النصوص» chapter. */
function applyArabicTextsMerge() {
  if (getSetting('arabic_texts_merged_v1') === '1') return;
  const subject = db.prepare("SELECT id FROM subjects WHERE slug = 'arabic'").get();
  if (!subject) return;
  const term = db.prepare('SELECT id FROM terms WHERE subject_id = ? ORDER BY sort, id LIMIT 1').get(subject.id);
  if (!term) return;
  const chapterFor = (name, sort) => {
    const found = db.prepare('SELECT id FROM units WHERE term_id = ? AND TRIM(name_ar) = ? LIMIT 1').get(term.id, name);
    if (found) { db.prepare('UPDATE units SET sort = ? WHERE id = ?').run(sort, found.id); return Number(found.id); }
    const res = db.prepare('INSERT INTO units(term_id, name_ar, name_en, sort) VALUES(?,?,?,?)').run(term.id, name, name === 'النصوص' ? 'Texts' : name, sort);
    return Number(res.lastInsertRowid);
  };
  const nahw = chapterFor('النحو', 0);
  const texts = chapterFor('النصوص', 1);
  const reviews = chapterFor('المراجعات', 2);
  db.prepare('UPDATE units SET sort = ? WHERE id = ?').run(2, reviews);
  const textIds = ['XR6EtqJI_zg', 'QiHIkAjtJ58', '0s1i-Y84yiE', '1AUBTSYFgl8', '6sHZlbB4xSQ', 'mp6Weg-Ljr0',
    'qXPLwtJmr74', 'MDdiD-YC2bY', 'Rj0yr9TOO-8', 'ozXE5UdUpuM'];
  const move = db.prepare('UPDATE lectures SET chapter_id = ?, sort = ? WHERE youtube_id = ?');
  textIds.forEach((yt, i) => move.run(texts, i + 1, yt));
  db.prepare("DELETE FROM units WHERE term_id = ? AND TRIM(name_ar) IN ('نصوص معلوماتية', 'نصوص نثرية', 'بلاغة')").run(term.id);
  console.log('[seed] Arabic texts merged into one chapter');
  setSetting('arabic_texts_merged_v1', '1');
}

/* One-off: pull the six physics booklets (rows, links and the copied PDFs) but keep the
   seed, the viewer and the files section in place for the next upload. */
function removeSeededBooklets() {
  if (getSetting('booklets_removed_v1') === '1') return;
  if (getSetting('booklets_revived_v1') === '1') return;
  const fs = require('fs');
  const names = ['01-motejahat-alsoraa.pdf', '02-maqzoofat-ofoqiya.pdf', '03-motejahat-fares.pdf',
    '04-maqzoofat-fares.pdf', '05-maqzoofat-bzawya.pdf', '06-maqzoofat-bzawya-fares.pdf'];
  const rows = db.prepare(`SELECT id, stored_path FROM files WHERE original_name IN (${names.map(() => '?').join(',')})`).all(...names);
  rows.forEach((r) => {
    db.prepare('DELETE FROM lecture_files WHERE file_id = ?').run(r.id);
    try { db.prepare('DELETE FROM file_opens WHERE file_id = ?').run(r.id); } catch (e) {}
    db.prepare('DELETE FROM files WHERE id = ?').run(r.id);
    try { fs.unlinkSync(path.join(config.dataDir, r.stored_path)); } catch (e) {}
  });
  setSetting('booklets_off', '1');
  setSetting('booklets_removed_v1', '1');
  if (rows.length) console.log(`[seed] removed ${rows.length} booklet(s)`);
}

/* One-off: the Arabic reviews were collected into their own chapter. */
function applyArabicReviews() {
  if (getSetting('arabic_reviews_chapter_v1') === '1') return;
  const subject = db.prepare("SELECT id FROM subjects WHERE slug = 'arabic'").get();
  if (!subject) return;
  const term = db.prepare('SELECT id FROM terms WHERE subject_id = ? ORDER BY sort, id LIMIT 1').get(subject.id);
  if (!term) return;
  let chapter = db.prepare("SELECT id FROM units WHERE term_id = ? AND TRIM(name_ar) = 'المراجعات' LIMIT 1").get(term.id);
  if (!chapter) {
    const sortRow = db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM units WHERE term_id = ?').get(term.id);
    const res = db.prepare('INSERT INTO units(term_id, name_ar, name_en, sort) VALUES(?,?,?,?)').run(term.id, 'المراجعات', 'Reviews', sortRow.n);
    chapter = { id: Number(res.lastInsertRowid) };
  }
  const reviews = ['q14Bz6MjrjU', '5FKHt0c8Wno', 'VY5sjX7YgmM', 'kLBvrPhrVz0', 'sk3P_zL7qEg', 'BPs57uOhSco',
    't41qtgNF8qU', 'Kv9uJ0utSG8', 'T02NJ_ubkb8', 'I3OJHQ7JejE', 'zryyPT8QS3Q'];
  const upd = db.prepare('UPDATE lectures SET chapter_id = ? WHERE youtube_id = ?');
  let moved = 0;
  reviews.forEach((yt, i) => { const r = upd.run(chapter.id, yt); moved += Number(r.changes) || 0; });
  const sortUpd = db.prepare('UPDATE lectures SET sort = ? WHERE youtube_id = ?');
  reviews.forEach((yt, i) => sortUpd.run(i + 1, yt));
  console.log(`[seed] reviews chapter: ${moved} lecture(s) moved`);
  setSetting('arabic_reviews_chapter_v1', '1');
}

/* Fill the audio library once, so nothing disappears when it becomes editable. */
function seedAudio() {
  const { SEED_RECITERS, SEED_ANTHEMS } = require('./audio-seed');
  if (db.prepare('SELECT COUNT(*) AS c FROM reciters').get().c === 0) {
    const ins = db.prepare('INSERT INTO reciters(slug, name_ar, name_en, style_ar, style_en, base_url, missing, sort, created_at) VALUES(?,?,?,?,?,?,?,?,?)');
    SEED_RECITERS.forEach((r, i) => ins.run(r.slug, r.nameAr, r.nameEn, r.styleAr, r.styleEn, r.server, r.missing || '', i, now()));
  }
  if (db.prepare('SELECT COUNT(*) AS c FROM anthems').get().c === 0) {
    const ins = db.prepare('INSERT INTO anthems(title_ar, title_en, artist_ar, artist_en, youtube_id, sort, created_at) VALUES(?,?,?,?,?,?,?)');
    SEED_ANTHEMS.forEach((a, i) => ins.run(a.titleAr, a.titleEn, a.artistAr, a.artistEn, a.yt, i, now()));
  }
}
seedAudio();

/* One-off: the nasheed «يا نفس توبي» (عبدالله سعيد وعلي قدورة) — plays from the artists'
   own YouTube upload, nothing stored here. */
function addNasheedNafsTubi() {
  if (getSetting('nasheed_nafs_tubi_v1') === '1') return;
  const yt = '1L52_YUXAjs';
  const exists = db.prepare('SELECT id FROM anthems WHERE youtube_id = ?').get(yt);
  if (!exists) {
    const sort = (db.prepare('SELECT COALESCE(MAX(sort), 0) AS s FROM anthems').get().s || 0) + 1;
    db.prepare(`INSERT INTO anthems(title_ar, title_en, artist_ar, artist_en, youtube_id, sort, created_at)
      VALUES(?,?,?,?,?,?,?)`)
      .run('يا نفس توبي', 'Ya Nafs Tubi', 'عبدالله سعيد وعلي قدورة', 'Abdullah Saed & Ali Qaddoura', yt, sort, now());
    console.log('[seed] added the nasheed «يا نفس توبي»');
  }
  setSetting('nasheed_nafs_tubi_v1', '1');
}
addNasheedNafsTubi();

seed();
/* the booklets are back (new style) — the seed runs again from here on */
if (getSetting('booklets_revived_v1') !== '1') {
  setSetting('booklets_off', '0');
  setSetting('booklets_revived_v1', '1');
}
seedLectures();
seedMotivations();
fixChapterTerms();
repairLectureChapters();
ensureOwnerAdmin();

/* The baccalaureate physics terms: term 1 is chapters 1 and 2, term 2 starts at chapter 3.
   One-time repair for chapters that were filed under the wrong term. */
/* Every lecture's chapter must belong to the lecture's own subject. A repair pass
   that ran once moved some history chapters into the physics terms; this puts any
   lecture that ended up in another subject's chapter back into the right chapter,
   without touching chapters that are already correct. Runs on every boot. */
function repairLectureChapters() {
  const rows = db.prepare(`
    SELECT le.id, le.subject_id, le.chapter_id, u.name_ar AS chapter_name, u.name_en AS chapter_en,
           s2.id AS chapter_subject
    FROM lectures le
    JOIN units u ON u.id = le.chapter_id
    JOIN terms t ON t.id = u.term_id
    JOIN subjects s2 ON s2.id = t.subject_id
    WHERE le.chapter_id IS NOT NULL AND s2.id <> le.subject_id`).all();
  if (!rows.length) return;
  let fixed = 0;
  rows.forEach((r) => {
    /* an existing chapter of the same name in the lecture's own subject wins,
       term 1 first; only when there is none do we make one */
    const existing = db.prepare(`SELECT u.id, t.sort AS tsort FROM units u JOIN terms t ON t.id = u.term_id
      WHERE t.subject_id = ? AND TRIM(u.name_ar) = ? ORDER BY t.sort, u.id`).all(r.subject_id, r.chapter_name);
    let chapter = existing.find((e) => Number(e.tsort) === 0) || existing[0];
    let termSort = chapter ? Number(chapter.tsort) : 0;
    if (!chapter) {
      const term = db.prepare('SELECT id, sort FROM terms WHERE subject_id = ? ORDER BY sort, id LIMIT 1').get(r.subject_id);
      if (!term) return;
      termSort = Number(term.sort);
      const sortRow = db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM units WHERE term_id = ?').get(term.id);
      const res = db.prepare('INSERT INTO units(term_id, name_ar, name_en, sort) VALUES(?,?,?,?)')
        .run(term.id, r.chapter_name, r.chapter_en || r.chapter_name, sortRow.n);
      chapter = { id: Number(res.lastInsertRowid) };
    }
    db.prepare('UPDATE lectures SET chapter_id = ?, term = ? WHERE id = ?')
      .run(chapter.id, termSort === 1 ? 'term2' : 'term1', r.id);
    fixed += 1;
  });
  /* a lecture's term follows its chapter's term */
  const wrongTerm = db.prepare(`
    SELECT le.id, t.sort AS tsort FROM lectures le
    JOIN units u ON u.id = le.chapter_id
    JOIN terms t ON t.id = u.term_id
    WHERE le.chapter_id IS NOT NULL
      AND ((t.sort = 1 AND le.term <> 'term2') OR (t.sort <> 1 AND le.term <> 'term1'))`).all();
  wrongTerm.forEach((r) => {
    db.prepare('UPDATE lectures SET term = ? WHERE id = ?').run(Number(r.tsort) === 1 ? 'term2' : 'term1', r.id);
    fixed += 1;
  });
  if (fixed) console.log(`[seed] repaired ${fixed} lecture chapter/term row(s)`);
}

function fixChapterTerms() {
  if (getSetting('terms_chapters_fixed') === '1') return;
  const termRows = db.prepare('SELECT t.id, t.sort FROM terms t JOIN subjects s ON s.id = t.subject_id WHERE s.slug = ? ORDER BY t.sort, t.id').all('physics');
  if (!termRows.length) return;
  const term1 = (termRows.find((t) => t.sort === 0) || termRows[0]).id;
  const term2 = (termRows.find((t) => t.sort === 1) || termRows[0]).id;
  /* physics chapters only: the units table also holds every other subject's
     chapters, and this repair must never drag them into a physics term */
  const physicsId = db.prepare('SELECT id FROM subjects WHERE slug = ?').get('physics').id;
  const chapters = db.prepare('SELECT u.id, u.name_ar, u.term_id FROM units u JOIN terms t ON t.id = u.term_id WHERE t.subject_id = ?').all(physicsId);
  chapters.forEach((c) => {
    const name = String(c.name_ar || '');
    /* وحدات الملازم بتفضل في تر منها مهما كان اسمها */
    if (/ملازم|مراجعة عبد المعبود/.test(name)) return;
    const isEarly = /الأول|الاول|الثاني|التاني/.test(name);
    const isLate = /الثالث|الرابع|الخامس|السادس/.test(name);
    if (!isEarly && !isLate) return;
    const want = isEarly ? term1 : term2;
    if (c.term_id !== want) db.prepare('UPDATE units SET term_id = ? WHERE id = ?').run(want, c.id);
    db.prepare('UPDATE lectures SET term = ? WHERE chapter_id = ?').run(isEarly ? 'term1' : 'term2', c.id);
  });
  setSetting('terms_chapters_fixed', '1');
}

/* The site owner is the admin. Runs on every boot, idempotent, and never
   promotes the test account. */
function ensureOwnerAdmin() {
  const OWNER_EMAIL = 'aalabasy29@gmail.com';
  const OWNER_NAME = 'أحمد العباسي';
  const promote = (row) => {
    if (!row || row.role === 'admin') return row;
    db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(row.id);
    console.log(`[seed] owner is now admin: ${row.email || row.id}`);
    return row;
  };
  let owner = db.prepare('SELECT * FROM users WHERE lower(email) = ? LIMIT 1').get(OWNER_EMAIL)
    || db.prepare('SELECT * FROM users WHERE TRIM(name) = ? ORDER BY id LIMIT 1').get(OWNER_NAME);
  if (!owner) {
    const real = db.prepare("SELECT * FROM users WHERE lower(email) NOT LIKE '%@example.com' ORDER BY id").all();
    if (real.length === 1) owner = real[0];
  }
  promote(owner);
  db.prepare("UPDATE users SET role = 'student' WHERE lower(email) = 'audio.check@example.com'").run();
}

/* A temporary PDF used to check the in-site viewer on the live domain.
   It exists only while SEED_TEST_PDF=1 and deletes itself (row and bytes) once that
   variable is gone. */
function testPdfBuffer() {
  const lines = ['BT /F1 24 Tf 72 700 Td (Bac Zone 2027 - PDF viewer test) Tj ET',
    'BT /F1 16 Tf 72 660 Td (Temporary file. It removes itself.) Tj ET',
    'BT /F1 16 Tf 72 630 Td (Zoom in, zoom out and download work inside the site.) Tj ET'];
  const content = lines.join('\n');
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`];
  let pdf = '%PDF-1.4\n';
  const offsets = [];
  objs.forEach((o, i) => { offsets.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  offsets.forEach((off) => { pdf += `${String(off).padStart(10, '0')} 00000 n \n`; });
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

function syncViewerTestFile() {
  const fs = require('fs');
  const NAME = 'instinct-viewer-test.pdf';
  const rel = path.join('uploads', 'viewer-test.pdf');
  const abs = path.join(config.dataDir, rel);
  if (process.env.SEED_TEST_PDF === '1') {
    if (db.prepare('SELECT 1 FROM files WHERE original_name = ?').get(NAME)) return;
    const subject = db.prepare("SELECT id FROM subjects WHERE slug = 'arabic'").get();
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    const buf = testPdfBuffer();
    fs.writeFileSync(abs, buf);
    db.prepare(`INSERT INTO files(subject_id, title_ar, title_en, kind, stored_path, original_name, mime, size, published, allow_download, created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?)`).run(subject ? subject.id : null, 'ملف تجريبي — عارض الملفات', 'Viewer test file', 'review', rel, NAME, 'application/pdf', buf.length, 1, 1, now());
    console.log('[test] viewer test file added');
    return;
  }
  const rows = db.prepare('SELECT id, stored_path FROM files WHERE original_name = ?').all(NAME);
  if (!rows.length) return;
  rows.forEach((r) => {
    db.prepare('DELETE FROM files WHERE id = ?').run(r.id);
    try { fs.unlinkSync(path.join(config.dataDir, r.stored_path)); } catch (e) {}
  });
  console.log('[test] viewer test file removed');
}
syncViewerTestFile();

module.exports = { db, now, getSetting, setSetting, ensureOwnerAdmin, publishDue };

/* The first motivational cards ship with the project, so the section is never empty. */
function seedMotivations() {
  if (db.prepare('SELECT COUNT(*) AS c FROM motivations').get().c > 0) return;
  const cards = [
    { placement: 'home', img: '/static/img/motivations/tawfiqi.jpg', ar: '«وما توفيقي إلا بالله» — كل ما تبدأ، افتكر إن التوفيق من عنده.', en: '"My success is only through Allah" — before anything, remember where the help comes from.' },
    { placement: 'cards', img: '/static/img/motivations/dream-big.jpg', ar: 'احلم كبير، وابدأ صغير، وكمّل كل يوم شوية.', en: 'Dream big, start small, and keep going a little every day.' },
    { placement: 'hall', img: '/static/img/motivations/mawdoo-saab.jpg', ar: 'الموضوع صعب؟ عادي. الصعب بيتكسّر بالمذاكرة مش بالقلق.', en: 'The subject is hard? Fine. Hard things break with study, not with worry.' },
    { placement: 'schedule', img: '/static/img/motivations/sabr.jpg', ar: 'اصبر، ربنا رتّبها أحسن مما بتتخيل.', en: 'Be patient — it is already arranged better than you think.' },
    { placement: 'notebook', img: '/static/img/motivations/la-fi-allah.jpg', ar: '«لا في الله ظنٌّ لا يخيب» — حُسن الظن بالله راحة، مش كلام.', en: '"No hope placed in Allah is ever disappointed" — trusting Him is rest, not a slogan.' },
  ];
  const ins = db.prepare('INSERT INTO motivations(image_path, caption_ar, caption_en, hidden, sort, placement, created_at) VALUES(?,?,?,0,?,?,?)');
  cards.forEach((c, i) => ins.run(c.img, c.ar, c.en, i, c.placement || 'home', new Date().toISOString()));
}

/* بنك الأسئلة: يُشغَّل مرة واحدة بعد بناء الجداول (٢١٠٠ سؤال) */
require('./question-bank-seed').seedQuestionBank(db, config, now);
require('./question-images-link').linkQuestionImages(db);
