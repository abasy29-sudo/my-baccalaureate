'use strict';
/* مذكرات المحاضرات (booklets) — written from each lecture's own explanation.
   Every booklet PDF lives in src/booklets/ and is copied into DATA_DIR on boot,
   so it survives redeploys. Idempotent on youtube_id + title. */
const fs = require('fs');
const path = require('path');

const BOOKLETS = [
  {
    youtube_id: 'OHJEkR5UIbA',
    title: 'مذكرة المحاضرة — متجهات السرعة والسرعة النسبية',
    file: '01-motejahat-alsoraa.pdf',
  },
  {
    youtube_id: 'MG9WqLzFcPY',
    title: 'مذكرة المحاضرة — حركة المقذوفات الأفقية',
    file: '02-maqzoofat-ofoqiya.pdf',
  },
  {
    youtube_id: 'yfPGNv8JQRM',
    title: 'مذكرة المحاضرة — المقذوفات بزاوية',
    file: '06-maqzoofat-bzawya-fares.pdf',
  },
  {
    youtube_id: 'zonBe4sdlhE',
    title: 'مذكرة المحاضرة — المقذوفات بزاوية',
    file: '05-maqzoofat-bzawya.pdf',
  },
  {
    youtube_id: 'NMsm0U6hwvU',
    title: 'مذكرة المحاضرة — حركة المقذوفات الأفقية',
    file: '04-maqzoofat-fares.pdf',
  },
  {
    youtube_id: 'BPuXwLE0sc4',
    title: 'مذكرة المحاضرة — متجهات السرعة والسرعة النسبية',
    file: '03-motejahat-fares.pdf',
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
    try {
      if (!fs.existsSync(src)) return;
      fs.mkdirSync(destDir, { recursive: true });
      fs.copyFileSync(src, abs);
    } catch (e) { return; }
    let file = db.prepare('SELECT id FROM files WHERE original_name = ? LIMIT 1').get(b.file);
    if (!file) {
      const size = fs.statSync(abs).size;
      const res = db.prepare(`INSERT INTO files(lesson_id, subject_id, title_ar, title_en, kind, stored_path,
        original_name, mime, size, published, allow_download, created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(null, lecture.subject_id, b.title, '', 'note', rel, b.file, 'application/pdf', size, 1, 1, now());
      file = { id: Number(res.lastInsertRowid) };
      added += 1;
    } else {
      db.prepare('UPDATE files SET size = ?, subject_id = COALESCE(subject_id, ?) WHERE id = ?')
        .run(fs.statSync(abs).size, lecture.subject_id, file.id);
    }
    db.prepare('INSERT OR IGNORE INTO lecture_files(lecture_id, file_id) VALUES(?,?)').run(lecture.id, file.id);
  });
  if (added) console.log(`[seed] added ${added} lecture booklet(s)`);
}

module.exports = { BOOKLETS, seedLectureBooklets };