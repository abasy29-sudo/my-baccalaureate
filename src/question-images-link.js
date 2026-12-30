'use strict';
/* يربط كل سؤال في الجدول بصورة صفحته من الكتاب (مرة واحدة).
   الخريطة مفتاحها معرّف السؤال في البنك، والجدول مش فيه المعرّف ده، فالربط بيحصل بنص السؤال نفسه. */
const fs = require('fs');
const path = require('path');

function linkQuestionImages(db) {
  const done = db.prepare('SELECT value FROM settings WHERE key = ?').get('question_images_linked_v2');
  if (done && done.value === '1') return 0;
  const file = path.join(__dirname, 'question-bank-images.json');
  if (!fs.existsSync(file)) return 0;
  let map;
  try { map = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return 0; }
  const bankFile = path.join(__dirname, 'question-bank.json');
  let bank = { questions: [] };
  try { bank = JSON.parse(fs.readFileSync(bankFile, 'utf8')); } catch (e) { return 0; }
  const byId = {};
  (bank.questions || []).forEach((q) => { byId[q.question_id] = q; });
  /* the same stem can appear in more than one exam, so every copy gets the picture */
  const update = db.prepare('UPDATE questions SET image = ?, bank_id = ? WHERE prompt = ? AND (image IS NULL OR image = \'\')');
  let linked = 0;
  db.exec('BEGIN');
  try {
    Object.keys(map.images || {}).forEach((qid) => {
      const entry = map.images[qid] || {};
      const bankQ = byId[qid];
      if (!bankQ) return;
      const prompt = String(bankQ.stem_ar || '').trim();
      if (!prompt) return;
      const img = String(entry.image || '').replace(/^bank_images\//, '');
      if (!img) return;
      const changed = update.run(img, qid, prompt);
      linked += Number(changed.changes || 0);
    });
    db.prepare('INSERT INTO settings(key, value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .run('question_images_linked_v2', '1');
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  console.log('[seed] question images linked: ' + linked);
  return linked;
}

module.exports = { linkQuestionImages };
