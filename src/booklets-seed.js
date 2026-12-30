'use strict';
/* مذكرات المحاضرات (booklets) — written from each lecture's own explanation.
   Every booklet PDF lives in src/booklets/ and is copied into DATA_DIR on boot,
   so it survives redeploys. Idempotent on youtube_id + title. */
const fs = require('fs');
const path = require('path');

const BOOKLETS = [
  {
    youtube_id: 'OHJEkR5UIbA',
    name: 'متجهات السرعة والسرعة النسبية.pdf',
    title: 'مذكرة المحاضرة — متجهات السرعة والسرعة النسبية',
    file: '01-motejahat-alsoraa.pdf',
  },
  {
    youtube_id: 'MG9WqLzFcPY',
    name: 'حركة المقذوفات الأفقية.pdf',
    title: 'مذكرة المحاضرة — حركة المقذوفات الأفقية',
    file: '02-maqzoofat-ofoqiya.pdf',
  },
  {
    youtube_id: 'yfPGNv8JQRM',
    name: 'المقذوفات بزاوية — فارس العناني.pdf',
    title: 'مذكرة المحاضرة — المقذوفات بزاوية',
    file: '06-maqzoofat-bzawya-fares.pdf',
  },
  {
    youtube_id: 'zonBe4sdlhE',
    name: 'المقذوفات بزاوية.pdf',
    title: 'مذكرة المحاضرة — المقذوفات بزاوية',
    file: '05-maqzoofat-bzawya.pdf',
  },
  {
    youtube_id: 'NMsm0U6hwvU',
    name: 'حركة المقذوفات الأفقية — فارس العناني.pdf',
    title: 'مذكرة المحاضرة — حركة المقذوفات الأفقية',
    file: '04-maqzoofat-fares.pdf',
  },
  {
    youtube_id: 'BPuXwLE0sc4',
    name: 'متجهات السرعة والسرعة النسبية — فارس العناني.pdf',
    title: 'مذكرة المحاضرة — متجهات السرعة والسرعة النسبية',
    file: '03-motejahat-fares.pdf',
  },
  /* اللغة العربية — الوحدة الثانية */
  {
    youtube_id: '1AUBTSYFgl8',
    name: 'التقنية والرأي العام.pdf',
    title: 'مذكرة المحاضرة — التقنية والرأي العام',
    file: '07-tech-raay-3am.pdf',
  },
  {
    youtube_id: '6sHZlbB4xSQ',
    name: 'بين الذوق والعقل.pdf',
    title: 'مذكرة المحاضرة — بين الذوق والعقل',
    file: '08-bayn-dhawq-wa-aql.pdf',
  },
  {
    youtube_id: 'mp6Weg-Ljr0',
    name: 'أثر الكلمة وحفظ اللسان.pdf',
    title: 'مذكرة المحاضرة — أثر الكلمة وحفظ اللسان',
    file: '09-athar-alkalima.pdf',
  },
  /* اللغة الإنجليزية — الوحدة الأولى */
  {
    youtube_id: 'EWeD5Es0AQc',
    name: 'مذكرة الوحدة الأولى — Living Well.pdf',
    title: 'مذكرة المحاضرة — الوحدة الأولى: Living Well',
    file: '10-english-unit1-living-well.pdf',
  },
  /* اللغة الإنجليزية — الوحدة الثانية */
  {
    youtube_id: 'ez2KeO9RBRM',
    name: 'مذكرة الوحدة الثانية — Leisure Time.pdf',
    title: 'مذكرة الوحدة الثانية: Leisure Time',
    file: '11-english-unit2-leisure-time.pdf',
  },
  /* اللغة الإنجليزية — الوحدة الثالثة */
  {
    youtube_id: 'tJz95l1Z_og',
    name: 'مذكرة الوحدة الثالثة — Echoes of the Past.pdf',
    title: 'مذكرة الوحدة الثالثة: Echoes of the Past',
    file: '12-english-unit3-echoes-of-the-past.pdf',
  },
  /* اللغة الإنجليزية — الوحدة الرابعة */
  {
    youtube_id: 'TR-yWnVbA-g',
    name: 'مذكرة الوحدة الرابعة — The Power of Choice.pdf',
    title: 'مذكرة الوحدة الرابعة: The Power of Choice',
    file: '13-english-unit4-power-of-choice.pdf',
  },
  /* اللغة الإنجليزية — الوحدة الخامسة */
  {
    youtube_id: 'cSXvUclDLsA',
    name: 'مذكرة الوحدة الخامسة — The Greenhouse Effect.pdf',
    title: 'مذكرة الوحدة الخامسة: The Greenhouse Effect',
    file: '14-english-unit5-greenhouse-effect.pdf',
  },
];

function seedLectureBooklets(db, config, now) {
  /* turned off on the live site: the booklets were pulled and will be re-uploaded later */
  if (db.prepare('SELECT value FROM settings WHERE key = ?').get('booklets_off')?.value === '1') return;
  const srcDir = path.join(__dirname, 'booklets');
  const destDir = path.join(config.uploadsDir, 'files');
  let added = 0;
  BOOKLETS.forEach((b) => {
    const lecture = db.prepare('SELECT id, subject_id FROM lectures WHERE youtube_id = ? LIMIT 1').get(b.youtube_id);
    if (!lecture) return;
    const rel = path.join('uploads', 'files', 'booklet-' + b.youtube_id + '.pdf');
    const abs = path.join(config.dataDir, rel);
    const src = path.join(srcDir, b.file);
    /* مش بنعمل نسخة على الفوليوم: المذكرة بتتقرا من الريبو مباشرة (المساحة محدودة). */
    try {
      if (!fs.existsSync(src)) return;
    } catch (e) { return; }
    let file = db.prepare('SELECT id FROM files WHERE stored_path = ? OR original_name = ? LIMIT 1').get(rel, b.file);
    if (!file) {
      const size = fs.statSync(src).size;
      const res = db.prepare(`INSERT INTO files(lesson_id, subject_id, title_ar, title_en, kind, stored_path,
        original_name, mime, size, published, allow_download, created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(null, lecture.subject_id, b.title, '', 'note', rel, b.name || b.file, 'application/pdf', size, 1, 1, now());
      file = { id: Number(res.lastInsertRowid) };
      added += 1;
    } else {
      db.prepare('UPDATE files SET size = ?, title_ar = ?, original_name = ?, subject_id = COALESCE(subject_id, ?) WHERE id = ?')
        .run(fs.statSync(src).size, b.title, b.name || b.file, lecture.subject_id, file.id);
    }
    db.prepare('INSERT OR IGNORE INTO lecture_files(lecture_id, file_id) VALUES(?,?)').run(lecture.id, file.id);
  });
  if (added) console.log(`[seed] added ${added} lecture booklet(s)`);
}

module.exports = { BOOKLETS, seedLectureBooklets };
