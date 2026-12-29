'use strict';
/**
 * Optional demo content — clearly labelled, safe to delete from the admin panel.
 *   node scripts/demo-data.js
 * Adds: physics → term 1 → unit "وحدة تجريبية" → lesson "درس تجريبي" with one PDF file.
 * If DEMO_YOUTUBE_URL is set, it also adds a lecture linked to that lesson.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { db, now } = require('../src/db');
const { config } = require('../src/config');

function samplePdf(title) {
  const text = `BT /F1 26 Tf 60 760 Td (${title.replace(/[()\\]/g, '')}) Tj ET`;
  return Buffer.from(`%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 4 0 R>>>>/Contents 5 0 R>>endobj
4 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
5 0 obj<</Length ${text.length}>>stream
${text}
endstream
endobj
trailer<</Root 1 0 R>>
%%EOF
`, 'latin1');
}

const subject = db.prepare("SELECT * FROM subjects WHERE slug = 'physics'").get()
  || db.prepare('SELECT * FROM subjects ORDER BY id LIMIT 1').get();
if (!subject) {
  console.error('No subjects found. Start the server once so the database is created.');
  process.exit(1);
}
const term = db.prepare('SELECT * FROM terms WHERE subject_id = ? ORDER BY sort, id LIMIT 1').get(subject.id);
if (!term) {
  console.error('No terms found for that subject.');
  process.exit(1);
}

let unit = db.prepare('SELECT * FROM units WHERE term_id = ? AND name_ar = ?').get(term.id, 'وحدة تجريبية');
if (!unit) {
  const r = db.prepare('INSERT INTO units(term_id, name_ar, name_en, sort) VALUES(?,?,?,?)')
    .run(term.id, 'وحدة تجريبية', 'Sample unit', 90);
  unit = db.prepare('SELECT * FROM units WHERE id = ?').get(Number(r.lastInsertRowid));
}
let lesson = db.prepare('SELECT * FROM lessons WHERE unit_id = ? AND name_ar = ?').get(unit.id, 'درس تجريبي');
if (!lesson) {
  const r = db.prepare('INSERT INTO lessons(unit_id, name_ar, name_en, description, sort) VALUES(?,?,?,?,?)')
    .run(unit.id, 'درس تجريبي', 'Sample lesson', 'درس تجريبي علشان تشوف شكل المكتبة — امسحه من لوحة المشرف في أي وقت.', 90);
  lesson = db.prepare('SELECT * FROM lessons WHERE id = ?').get(Number(r.lastInsertRowid));
}

const existing = db.prepare('SELECT * FROM files WHERE lesson_id = ? AND title_ar = ?').get(lesson.id, 'ملزمة تجريبية');
if (!existing) {
  const dir = path.join(config.uploadsDir, 'files');
  fs.mkdirSync(dir, { recursive: true });
  const name = `demo-${crypto.randomBytes(4).toString('hex')}.pdf`;
  const pdf = samplePdf('My Baccalaureate - sample booklet');
  fs.writeFileSync(path.join(dir, name), pdf);
  db.prepare(`INSERT INTO files(lesson_id, subject_id, title_ar, title_en, kind, stored_path, original_name, mime, size, published, allow_download, created_at)
    VALUES(?,?,?,?,?,?,?,?,?,1,1,?)`).run(
    lesson.id, subject.id, 'ملزمة تجريبية', 'Sample booklet', 'explanation',
    path.join('uploads', 'files', name), 'sample-booklet.pdf', 'application/pdf', pdf.length, now());
  console.log('Added a sample PDF file to the sample lesson.');
}

const ytUrl = process.env.DEMO_YOUTUBE_URL;
if (ytUrl) {
  const { parseYouTubeId } = require('../src/admin/actions');
  const yt = parseYouTubeId(ytUrl);
  if (yt && !db.prepare('SELECT 1 FROM lectures WHERE youtube_id = ?').get(yt)) {
    db.prepare('INSERT INTO lectures(subject_id, lesson_id, title, description, youtube_id, published, created_at) VALUES(?,?,?,?,?,1,?)')
      .run(subject.id, lesson.id, 'محاضرة تجريبية', 'محاضرة تجريبية من رابط يوتيوب.', yt, now());
    console.log('Added a sample YouTube lecture.');
  }
}

console.log(`Done. Open /library/s/${subject.slug} and look for «وحدة تجريبية».`);
