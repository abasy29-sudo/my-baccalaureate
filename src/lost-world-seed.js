'use strict';
/* «القصة — The Lost World»: الفصل الأول كملف فيديو واحد (٤:٥٩) بيتشغّل بمشغل الموقع نفسه.
   الملف بيتحط على الفوليوم عن طريق scripts/upload-lecture-video.sh، والمحاضرة بتتسجل هنا
   مرة واحدة بس (setting: lost_world_ch1_seeded). */
const VIDEO_FILE = 'videos/lost-world-ch1.mp4'; /* نسبي لمجلد البيانات /data */
const TITLE_AR = 'القصة — الفصل الأول (كامل)';
const TITLE_EN = 'The Lost World — Chapter 1 (full)';

function seedLostWorld(db, getSetting, setSetting, now) {
  if (getSetting('lost_world_ch1_seeded') === '1') return 0;
  /* المحاضرة ما تظهرش غير لما الفيديو يكون مرفوع فعلاً على الفوليوم */
  try {
    const fs = require('fs');
    const path = require('path');
    const { config } = require('./config');
    if (!fs.existsSync(path.join(config.dataDir, VIDEO_FILE))) return 0;
  } catch (e) { return 0; }
  const subject = db.prepare("SELECT id FROM subjects WHERE slug = 'english'").get();
  if (!subject) return 0;
  const term = db.prepare('SELECT id FROM terms WHERE subject_id = ? ORDER BY sort, id LIMIT 1').get(subject.id);
  if (!term) return 0;
  let unit = db.prepare('SELECT id FROM units WHERE term_id = ? AND TRIM(name_ar) LIKE ? LIMIT 1').get(term.id, '%Lost World%');
  if (!unit) {
    const sortRow = db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM units WHERE term_id = ?').get(term.id);
    const res = db.prepare('INSERT INTO units(term_id, name_ar, name_en, sort) VALUES(?,?,?,?)')
      .run(term.id, 'قصة The Lost World', 'The Lost World', sortRow.n);
    unit = { id: Number(res.lastInsertRowid) };
  }
  const exists = db.prepare('SELECT 1 FROM lectures WHERE video_path = ?').get(VIDEO_FILE);
  if (!exists) {
    db.prepare(`INSERT INTO lectures(teacher_id, subject_id, chapter_id, title, description, youtube_id, video_path, external_url, duration_sec, sort, published, term, created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(null, subject.id, unit.id, TITLE_AR, TITLE_EN, null, VIDEO_FILE, null, 299, 1, 1, 'term1', now());
  }
  setSetting('lost_world_ch1_seeded', '1');
  return 1;
}

module.exports = { seedLostWorld, VIDEO_FILE };
