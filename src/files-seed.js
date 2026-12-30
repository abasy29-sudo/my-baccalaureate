'use strict';
/* Files that come from the teachers' own lecture pages, plus the booklets the
   platform makes itself.

   - SOURCE_FILES: PDFs downloaded from each teacher's own lecture page (linked in
     the video description). They are copied into DATA_DIR, published under their
     subject in the «الملفات» section, and linked to their lecture.
   - PLATFORM_NOTES: the booklets the platform writes live under one chapter called
     «مذكرات المنصة» inside the subject, so they do not mix with the teachers' files.

   Idempotent: files are matched by original_name, lecture links by (lecture, file). */
const fs = require('fs');
const path = require('path');

const SOURCE_FILES = [
  { youtube_id: 'ymIW0_CqAgM', file: 'tarikhawy-2-1.pdf', kind: 'explanation', title: 'ملزمة الدرس الأول، الوحدة الثانية: سياسات الاحتلال — تاريخاوي' },
  { youtube_id: 'GP7htcHrPqQ', file: 'tarikhawy-2-4.pdf', kind: 'explanation', title: 'ملزمة الدرس الرابع، الوحدة الثانية: الهوية الوطنية — تاريخاوي' },
  { youtube_id: 'OJx2-EBlchA', file: 'tarikhawy-3-1.pdf', kind: 'explanation', title: 'ملزمة الدرس الأول، الوحدة الثالثة: حركات التحرر ضد الفرنسي والإيطالي — تاريخاوي' },
  { youtube_id: 'c4LkLZEcGnU', file: 'tarikhawy-3-2.pdf', kind: 'explanation', title: 'ملزمة الدرس الثاني، الوحدة الثالثة: الاحتلال البريطاني والإسباني — تاريخاوي' },
  { youtube_id: 'SLYAtjUIwxo', file: 'tarikhawy-3-3.pdf', kind: 'explanation', title: 'ملزمة الدرس الثالث، الوحدة الثالثة: مرتكزات الدور المصري — تاريخاوي' },
  { youtube_id: 'a67kXKAvijA', file: 'tarikhawy-3-4.pdf', kind: 'explanation', title: 'ملزمة الدرس الرابع، الوحدة الثالثة: دور مصر في دعم حركات التحرر — تاريخاوي' },
  { youtube_id: 'PdnntmcaRRM', file: 'tarikhawy-rev-1.pdf', kind: 'final_review', title: 'ملزمة مراجعة أول ٣ دروس في الوحدة الأولى — تاريخاوي' },
  { youtube_id: 'g4k5Fu8H0KQ', file: 'tarikhawy-rev-2.pdf', kind: 'final_review', title: 'ملزمة مصر وفرنسا وإنجلترا بالترتيب — تاريخاوي' },
  { youtube_id: '4gAObKll-dA', file: 'moreenglish-unit3.pdf', kind: 'explanation', title: 'ملزمة Unit 3 كاملة — More English (مس مي ماجدي)' },
  { youtube_id: 'cTR7z9XdbYs', file: 'moreenglish-nov.pdf', kind: 'final_review', title: 'ملزمة نوفمبر لتانية بكالوريا — More English (مس مي ماجدي)' },
  { youtube_id: 'pbFFcMYDcAY', file: 'fullmark-unit1-answers.pdf', kind: 'explanation', title: 'إجابات Unit 1 النموذجية — Fullmark in English (مستر عبدالحميد حامد)' },
];

const PLATFORM_UNIT = { ar: 'مذكرات المنصة', en: 'Platform notes' };
const PLATFORM_LESSON = { ar: 'ملازم ومذكرات المنصة', en: 'Platform booklets' };

function copyPdf(srcDir, destDir, dataDir, file) {
  const src = path.join(srcDir, file);
  if (!fs.existsSync(src)) return null;
  const rel = path.join('uploads', 'files', file);
  const abs = path.join(dataDir, rel);
  fs.mkdirSync(destDir, { recursive: true });
  if (!fs.existsSync(abs) || fs.statSync(abs).size !== fs.statSync(src).size) {
    fs.copyFileSync(src, abs);
  }
  return { rel, abs, size: fs.statSync(abs).size };
}

/* files pulled from a teacher's own lecture page */
function seedSourceFiles(db, config, now) {
  const srcDir = path.join(__dirname, 'files');
  const destDir = path.join(config.uploadsDir, 'files');
  let added = 0;
  SOURCE_FILES.forEach((s) => {
    const lecture = db.prepare('SELECT id, subject_id FROM lectures WHERE youtube_id = ? LIMIT 1').get(s.youtube_id);
    if (!lecture) return;
    const copied = copyPdf(srcDir, destDir, config.dataDir, s.file);
    if (!copied) return;
    let file = db.prepare('SELECT id FROM files WHERE original_name = ? LIMIT 1').get(s.file);
    if (!file) {
      const res = db.prepare(`INSERT INTO files(lesson_id, subject_id, title_ar, title_en, kind, stored_path,
        original_name, mime, size, published, allow_download, created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(null, lecture.subject_id, s.title, '', s.kind, copied.rel, s.file, 'application/pdf', copied.size, 1, 1, now());
      file = { id: Number(res.lastInsertRowid) };
      added += 1;
    } else {
      db.prepare('UPDATE files SET size = ?, subject_id = COALESCE(subject_id, ?) WHERE id = ?')
        .run(copied.size, lecture.subject_id, file.id);
    }
    db.prepare('INSERT OR IGNORE INTO lecture_files(lecture_id, file_id) VALUES(?,?)').run(lecture.id, file.id);
  });
  if (added) console.log(`[seed] added ${added} teacher file(s)`);
}

/* the platform's own booklets get one chapter of their own inside the subject */
function seedPlatformNotes(db) {
  const subjects = db.prepare(`SELECT DISTINCT subject_id FROM files
    WHERE stored_path LIKE 'uploads/files/booklet-%' AND subject_id IS NOT NULL`).all();
  let moved = 0;
  subjects.forEach((row) => {
    const term = db.prepare('SELECT id FROM terms WHERE subject_id = ? ORDER BY sort, id LIMIT 1').get(row.subject_id);
    if (!term) return;
    let unit = db.prepare('SELECT id FROM units WHERE term_id = ? AND TRIM(name_ar) = ? LIMIT 1').get(term.id, PLATFORM_UNIT.ar);
    if (!unit) {
      const sortRow = db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM units WHERE term_id = ?').get(term.id);
      const res = db.prepare('INSERT INTO units(term_id, name_ar, name_en, sort) VALUES(?,?,?,?)')
        .run(term.id, PLATFORM_UNIT.ar, PLATFORM_UNIT.en, sortRow.n);
      unit = { id: Number(res.lastInsertRowid) };
    }
    let lesson = db.prepare('SELECT id FROM lessons WHERE unit_id = ? AND TRIM(name_ar) = ? LIMIT 1').get(unit.id, PLATFORM_LESSON.ar);
    if (!lesson) {
      const res = db.prepare('INSERT INTO lessons(unit_id, name_ar, name_en, description, sort) VALUES(?,?,?,?,?)')
        .run(unit.id, PLATFORM_LESSON.ar, PLATFORM_LESSON.en, '', 0);
      lesson = { id: Number(res.lastInsertRowid) };
    }
    const upd = db.prepare(`UPDATE files SET lesson_id = ? WHERE stored_path LIKE 'uploads/files/booklet-%'
      AND subject_id = ? AND (lesson_id IS NULL OR lesson_id <> ?)`);
    moved += Number(upd.run(lesson.id, row.subject_id, lesson.id).changes) || 0;
  });
  if (moved) console.log(`[seed] moved ${moved} platform booklet(s) into «${PLATFORM_UNIT.ar}»`);
}

function seedFiles(db, config, now) {
  seedSourceFiles(db, config, now);
  seedPlatformNotes(db);
}

module.exports = { SOURCE_FILES, seedFiles };
