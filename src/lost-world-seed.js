'use strict';
/* «القصة — The Lost World»: كل فصل كملف فيديو واحد بيتشغّل بمشغل الموقع نفسه.
   الملفات بتتحط على الفوليوم عن طريق scripts/upload-lecture-video.sh،
   والمحاضرة بتتسجل مرة واحدة بس بعد ما الملف يكون موجود فعلًا. */
const CHAPTERS = [
  { file: 'videos/lost-world-ch1.mp4', ar: 'القصة — الفصل الأول (كامل)', en: 'The Lost World — Chapter 1 (full)', sec: 299, sort: 1, flag: 'lost_world_ch1_seeded' },
  { file: 'videos/lost-world-ch2.mp4', ar: 'القصة — الفصل التاني (كامل)', en: 'The Lost World — Chapter 2 (full)', sec: 301, sort: 2, flag: 'lost_world_ch2_seeded' },
  { file: 'videos/lost-world-ch3.mp4', ar: 'القصة — الفصل التالت (كامل)', en: 'The Lost World — Chapter 3 (full)', sec: 296, sort: 3, flag: 'lost_world_ch3_seeded' },
  { file: 'videos/lost-world-p5-a.mp4', ar: 'القصة — الجزء الخامس: القسم الأول', en: 'The Lost World — Part 5, Section A', sec: 97, sort: 51, flag: 'lost_world_p5a_seeded' },
  { file: 'videos/lost-world-p5-b.mp4', ar: 'القصة — الجزء الخامس: القسم الثاني', en: 'The Lost World — Part 5, Section B', sec: 100, sort: 52, flag: 'lost_world_p5b_seeded' },
  { file: 'videos/lost-world-p5-c.mp4', ar: 'القصة — الجزء الخامس: القسم الثالث', en: 'The Lost World — Part 5, Section C', sec: 89, sort: 53, flag: 'lost_world_p5c_seeded' },
];

function seedLostWorld(db, getSetting, setSetting, now) {
  const fs = require('fs');
  const path = require('path');
  const { config } = require('./config');
  const subject = db.prepare("SELECT id FROM subjects WHERE slug = 'english'").get();
  if (!subject) return 0;
  const term = db.prepare('SELECT id FROM terms WHERE subject_id = ? ORDER BY sort, id LIMIT 1').get(subject.id);
  if (!term) return 0;
  let added = 0;
  CHAPTERS.forEach((ch) => {
    if (getSetting(ch.flag) === '1') return;
    /* المحاضرة ما تظهرش غير لما الفيديو يكون مرفوع فعلاً على الفوليوم */
    try {
      if (!fs.existsSync(path.join(config.dataDir, ch.file))) return;
    } catch (e) { return; }
    let unit = db.prepare('SELECT id FROM units WHERE term_id = ? AND TRIM(name_ar) LIKE ? LIMIT 1').get(term.id, '%Lost World%');
    if (!unit) {
      const sortRow = db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM units WHERE term_id = ?').get(term.id);
      const res = db.prepare('INSERT INTO units(term_id, name_ar, name_en, sort) VALUES(?,?,?,?)')
        .run(term.id, 'قصة The Lost World', 'The Lost World', sortRow.n);
      unit = { id: Number(res.lastInsertRowid) };
    }
    if (!db.prepare('SELECT 1 FROM lectures WHERE video_path = ?').get(ch.file)) {
      db.prepare(`INSERT INTO lectures(teacher_id, subject_id, chapter_id, title, description, youtube_id, video_path, external_url, duration_sec, sort, published, term, created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(null, subject.id, unit.id, ch.ar, ch.en, null, ch.file, null, ch.sec, ch.sort, 1, 'term1', now());
      added += 1;
    }
    setSetting(ch.flag, '1');
  });
  return added;
}

module.exports = { seedLostWorld, CHAPTERS };
