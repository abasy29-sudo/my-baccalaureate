'use strict';
/* «القصة — The Lost World»: كل فصل كملف فيديو واحد بيتشغّل بمشغل الموقع نفسه.
   الملفات بتتحط على الفوليوم عن طريق scripts/upload-lecture-video.sh،
   والمحاضرة بتتسجل مرة واحدة بس بعد ما الملف يكون موجود فعلًا. */
const CHAPTERS = [
  { file: 'videos/lost-world-ch1.mp4', ar: 'القصة — الفصل الأول (كامل)', en: 'The Lost World — Chapter 1 (full)', sec: 299, sort: 1, flag: 'lost_world_ch1_seeded' },
  { file: 'videos/lost-world-ch2.mp4', ar: 'القصة — الفصل التاني (كامل)', en: 'The Lost World — Chapter 2 (full)', sec: 301, sort: 2, flag: 'lost_world_ch2_seeded' },
  { file: 'videos/lost-world-ch3.mp4', ar: 'القصة — الفصل التالت (كامل)', en: 'The Lost World — Chapter 3 (full)', sec: 296, sort: 3, flag: 'lost_world_ch3_seeded' },
  { file: 'videos/lost-world-p1-a.mp4', ar: 'القصة — الجزء الأول: القسم الأول', en: 'The Lost World — Part 1, Section A', sec: 109, sort: 11, flag: 'lost_world_p1a_seeded', replaces: 'videos/lost-world-ch1.mp4' },
  { file: 'videos/lost-world-p1-b.mp4', ar: 'القصة — الجزء الأول: القسم الثاني', en: 'The Lost World — Part 1, Section B', sec: 98, sort: 12, flag: 'lost_world_p1b_seeded' },
  { file: 'videos/lost-world-p1-c.mp4', ar: 'القصة — الجزء الأول: القسم الثالث', en: 'The Lost World — Part 1, Section C', sec: 92, sort: 13, flag: 'lost_world_p1c_seeded' },
  { file: 'videos/lost-world-p2-a.mp4', ar: 'القصة — الجزء الثاني: القسم الأول', en: 'The Lost World — Part 2, Section A', sec: 109, sort: 21, flag: 'lost_world_p2a_seeded', replaces: 'videos/lost-world-ch2.mp4' },
  { file: 'videos/lost-world-p2-b.mp4', ar: 'القصة — الجزء الثاني: القسم الثاني', en: 'The Lost World — Part 2, Section B', sec: 98, sort: 22, flag: 'lost_world_p2b_seeded' },
  { file: 'videos/lost-world-p2-c.mp4', ar: 'القصة — الجزء الثاني: القسم الثالث', en: 'The Lost World — Part 2, Section C', sec: 94, sort: 23, flag: 'lost_world_p2c_seeded' },
  { file: 'videos/lost-world-p3-a.mp4', ar: 'القصة — الجزء الثالث: القسم الأول', en: 'The Lost World — Part 3, Section A', sec: 99, sort: 31, flag: 'lost_world_p3a_seeded', replaces: 'videos/lost-world-ch3.mp4' },
  { file: 'videos/lost-world-p3-b.mp4', ar: 'القصة — الجزء الثالث: القسم الثاني', en: 'The Lost World — Part 3, Section B', sec: 108, sort: 32, flag: 'lost_world_p3b_seeded' },
  { file: 'videos/lost-world-p3-c.mp4', ar: 'القصة — الجزء الثالث: القسم الثالث', en: 'The Lost World — Part 3, Section C', sec: 89, sort: 33, flag: 'lost_world_p3c_seeded' },
  { file: 'videos/lost-world-p4-a.mp4', ar: 'القصة — الجزء الرابع: القسم الأول', en: 'The Lost World — Part 4, Section A', sec: 99, sort: 41, flag: 'lost_world_p4a_seeded' },
  { file: 'videos/lost-world-p4-b.mp4', ar: 'القصة — الجزء الرابع: القسم الثاني', en: 'The Lost World — Part 4, Section B', sec: 108, sort: 42, flag: 'lost_world_p4b_seeded' },
  { file: 'videos/lost-world-p4-c.mp4', ar: 'القصة — الجزء الرابع: القسم الثالث', en: 'The Lost World — Part 4, Section C', sec: 89, sort: 43, flag: 'lost_world_p4c_seeded' },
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
  /* السلسلة كلها في وحدة واحدة: بنختار الوحدة اللي فيها معظم حلقات القصة،
     وأي حلقة في وحدة تانية بتتنقل عليها، والوحدات الفاضية بتتشال. */
  let unit = db.prepare(`SELECT u.id, (SELECT COUNT(*) FROM lectures l WHERE l.chapter_id = u.id) AS n
    FROM units u WHERE u.term_id = ? AND TRIM(u.name_ar) LIKE ? ORDER BY n DESC, u.id LIMIT 1`).get(term.id, '%Lost World%');
  if (!unit) {
    const sortRow = db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM units WHERE term_id = ?').get(term.id);
    const res = db.prepare('INSERT INTO units(term_id, name_ar, name_en, sort) VALUES(?,?,?,?)')
      .run(term.id, 'قصة The Lost World', 'The Lost World', sortRow.n);
    unit = { id: Number(res.lastInsertRowid) };
  }
  try {
    db.prepare("UPDATE lectures SET chapter_id = ? WHERE video_path LIKE 'videos/lost-world-%' AND chapter_id <> ?").run(unit.id, unit.id);
    db.prepare(`DELETE FROM units WHERE TRIM(name_ar) = 'قصة The Lost World' AND id <> ?
      AND NOT EXISTS (SELECT 1 FROM lectures l WHERE l.chapter_id = units.id)`).run(unit.id);
  } catch (e) {}
  CHAPTERS.forEach((ch) => {
    if (getSetting(ch.flag) === '1') return;
    /* المحاضرة ما تظهرش غير لما الفيديو يكون مرفوع فعلاً على الفوليوم */
    try {
      if (!fs.existsSync(path.join(config.dataDir, ch.file))) return;
    } catch (e) { return; }
    /* جزء اتعاد رندره: نفس سجل المحاضرة بيتبدّل مكانه بدل ما يبقى نسخة مكررة */
    if (ch.replaces) {
      const old = db.prepare('SELECT id FROM lectures WHERE video_path = ?').get(ch.replaces);
      if (old) {
        db.prepare('UPDATE lectures SET title = ?, description = ?, video_path = ?, duration_sec = ?, sort = ?, chapter_id = ? WHERE id = ?')
          .run(ch.ar, ch.en, ch.file, ch.sec, ch.sort, unit.id, old.id);
        try { db.prepare("UPDATE favorites SET title = ? WHERE kind = 'lecture' AND item_id = ?").run(ch.ar, old.id); } catch (e) {}
        setSetting(ch.flag, '1');
        added += 1;
        return;
      }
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
