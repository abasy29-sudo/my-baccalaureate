'use strict';
/* متابعة قنوات المدرسين الستة على يوتيوب.
   بيقرا فيد القناة الرسمي، يصنّف كل فيديو جديد (ملخص درس / مراجعة / تقييمات الوزارة)،
   ويستبعد أي حاجة مش تانية بكالوريا أو مش درس. الجديد بيتحفظ في قاعدة البيانات
   على نفس المدرس ونفس الفصل، وبيرجع قائمة بكل اللي اتضاف. */
const { db } = require('./db');

const CHANNELS = [
  { name: 'أحمد الدهبي', handle: 'mr_ahmedeldahaby', id: 'UCzw157EYTqVJY2ZP_Dt-yFA', subject: 'history' },
  { name: 'أحمد عادل', handle: 'mrahmedadel9962', id: 'UCFRnk922CMuYcQACFBEomcg', subject: 'history' },
  { name: 'جمعة السيد', handle: 'gomaaelsayed', id: 'UCjViyKSzgSyETEOCbYaW0Dg', subject: 'history', assess: true },
  { name: 'محمد صلاح', handle: 'mohamedsalah.basthalk', id: 'UCdur25RCItdfoXA89ORWSkw', subject: 'arabic' },
  { name: 'رضا الفاروق', handle: 'redaelfaroukofficial', id: 'UC7fHSfm6zxGJYC-P7RMzX7w', subject: 'arabic' },
  { name: 'محمد عبد المعبود', handle: 'mr.abdelmaaboud', id: 'UCuFTsaKokXaSn3LlbvA9tdg', subject: 'physics' },
  { name: 'حسن رضوان', handle: 'Tarekhawy', id: 'UCmzDJRUGOOQcMBzZtWq4cXA', subject: 'history' },
  { name: 'انجلشاوي', handle: 'MahmoudRadwan.Englishawy', id: 'UCndPJfSCMRiJTI2QuCqjn_Q', subject: 'english' },
];

const OTHER_GRADE = /(اول[يى]?\s*ثانوي|أول[يى]?\s*ثانوي|تالت[هة]\s*ثانو[ىي]|ثالث[هة]\s*ثانوي|3\s*ثانوي|3\s*ث|٣\s*ث|ثانوية عامة|اول[يى]?\s*بكالوريا|أول[يى]?\s*بكالوريا)/;
const NOISE = /(مسلسل|تفاصيل|هدية|باقة|الباقة|خبر|جولة المحافظات|السنتر|مفاجآت|هيدمروك|promo|مشترك|المنصة|الاونلاين|الأونلاين|شاهد عيان|ابو حجة|أبو حجة|اعلان|إعلان)/;
const REVIEW = /(مراجعة|مراجعات)/;
const ASSESS = /(تقييمات الوزارة|حل إمتحان|حل امتحان|حل تقيمات|حل تقييم)/;
const LESSON = /(شرح درس|ملخص درس|درس\s|الدرس|محاضرة|خلاصة)/;

function chapterName(v, ch) {
  if (ch.assess && ASSESS.test(v.title)) return 'تقييمات الوزارة';
  if (REVIEW.test(v.title)) return 'المراجعات';
  if (ch.subject === 'arabic' && /(روائع الأدب|قصة|نصوص|أدب|بلاغة|نحو)/.test(v.title)) return 'الأدب والنصوص';
  return 'دروس جديدة';
}

function classify(v, ch) {
  const t = String(v.title || '');
  if (OTHER_GRADE.test(t) || NOISE.test(t)) return null;
  if (ch.assess && ASSESS.test(t)) return { chapter: 'تقييمات الوزارة' };
  if (REVIEW.test(t)) return { chapter: 'المراجعات' };
  if (LESSON.test(t)) return { chapter: chapterName(v, ch) };
  return null;
}

async function feedOnce(id, withHeaders) {
  const url = 'https://www.youtube.com/feeds/videos.xml?channel_id=' + id;
  const opts = withHeaders
    ? { headers: { 'accept-language': 'ar,en;q=0.8', 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36', cookie: 'CONSENT=YES+1' } }
    : {};
  const res = await fetch(url, opts);
  const text = await res.text();
  return [...text.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map((m) => {
    const e = m[1];
    const get = (re) => (re.exec(e) || [])[1] || '';
    return {
      id: get(/<yt:videoId>([^<]*)<\/yt:videoId>/),
      title: get(/<title>([^<]*)<\/title>/),
      published: get(/<published>([^<]*)<\/published>/).slice(0, 10),
    };
  });
}

async function feed(id) {
  let items = [];
  try { items = await feedOnce(id, false); } catch (e) { items = []; }
  if (!items.length) { try { items = await feedOnce(id, true); } catch (e) { items = []; } }
  return items;
}

function chapterIdFor(teacher, subjectId, name) {
  const row = db.prepare(`SELECT u.id FROM units u JOIN terms t ON t.id = u.term_id
    WHERE t.subject_id = ? AND TRIM(u.name_ar) = ? LIMIT 1`).get(subjectId, name);
  if (row) return Number(row.id);
  const term = db.prepare('SELECT id FROM terms WHERE subject_id = ? ORDER BY sort, id LIMIT 1').get(subjectId);
  if (!term) return null;
  const sortRow = db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM units WHERE term_id = ?').get(term.id);
  const res = db.prepare('INSERT INTO units(term_id, name_ar, name_en, sort) VALUES(?,?,?,?)').run(term.id, name, name, sortRow.n);
  return Number(res.lastInsertRowid);
}

/* بيرجع [{ teacher, title, youtube_id }] لكل فيديو جديد اتضاف */
async function run() {
  const added = [];
  const missed = [];
  for (const ch of CHANNELS) {
    const teacher = db.prepare('SELECT * FROM teachers WHERE TRIM(name) = ? LIMIT 1').get(ch.name);
    if (!teacher) { missed.push(ch.name); continue; }
    const items = await feed(ch.id);
    if (!items.length) { missed.push(ch.name); continue; }
    const subjectId = teacher.subject_id || (db.prepare('SELECT id FROM subjects WHERE slug = ?').get(ch.subject) || {}).id;
    if (!subjectId) { missed.push(ch.name); continue; }
    for (const v of items) {
      const cls = classify(v, ch);
      if (!cls) continue;
      if (db.prepare('SELECT 1 FROM lectures WHERE youtube_id = ?').get(v.id)) continue;
      const chapterId = chapterIdFor(teacher, subjectId, cls.chapter);
      const sortRow = db.prepare('SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM lectures WHERE chapter_id = ?').get(chapterId);
      db.prepare(`INSERT INTO lectures(teacher_id, subject_id, chapter_id, title, description, youtube_id, external_url, duration_sec, sort, published, term, created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(teacher.id, subjectId, chapterId, v.title, '', v.id, null, 0, sortRow.n, 1, 'term1', new Date().toISOString());
      added.push({ teacher: ch.name, title: v.title, youtube_id: v.id, chapter: cls.chapter });
    }
  }
  if (added.length) {
    console.log(`[teachers-watch] ${added.length} new lecture(s)`);
    added.forEach((a) => console.log('  +', a.teacher, '·', a.chapter, '·', a.title.slice(0, 60)));
  }
  if (missed.length) console.log('[teachers-watch] feed unavailable:', missed.join('، '));
  return { added, missed };
}

module.exports = { run, classify, CHANNELS };

if (require.main === module) run().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
