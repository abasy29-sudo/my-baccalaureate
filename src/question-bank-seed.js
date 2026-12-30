'use strict';
/* بنك الأسئلة: ٢١٠٠ سؤال (اختياري ومقالي) من ملف البنك الكامل، مرة واحدة عند أول تشغيل. */
const fs = require('fs');
const path = require('path');

function seedQuestionBank(db, config, now) {
  const done = db.prepare('SELECT value FROM settings WHERE key = ?').get('question_bank_seeded_v1');
  if (done && done.value === '1') return 0;
  const file = path.join(__dirname, 'question-bank.json');
  if (!fs.existsSync(file)) return 0;
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return 0; }
  const subjects = {};
  db.prepare('SELECT id, slug FROM subjects').all().forEach((s) => { subjects[s.slug] = s.id; });
  const ins = db.prepare(`INSERT INTO questions(subject_id, lesson_id, type, difficulty, prompt, options, answer, explanation, term, created_by, created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?)`);
  let added = 0;
  const rows = Array.isArray(data.questions) ? data.questions : [];
  db.exec('BEGIN');
  try {
    rows.forEach((q) => {
      const prompt = String(q.stem_ar || '').trim();
      if (!prompt) return;
      const slug = q.subject && q.subject.slug;
      const subjectId = subjects[slug] || null;
      const type = ['mcq', 'tf', 'fill', 'essay'].indexOf(String(q.type)) !== -1 ? String(q.type) : 'mcq';
      const opts = (q.options || []).map((o) => String(o.text_ar || o.text || '').trim()).filter(Boolean);
      let answer = '';
      if (type === 'essay') {
        answer = String(q.model_answer_ar || '').trim();
        const points = Array.isArray(q.marking_points) ? q.marking_points.map((p) => String(p.point_ar || '').trim()).filter(Boolean) : [];
        if (points.length) answer += (answer ? '\n\n' : '') + 'نقاط التصحيح:\n- ' + points.join('\n- ');
      } else {
        const key = String(q.answer == null ? '' : q.answer).trim();
        const byKey = (q.options || []).find((o) => String(o.key || '').trim() === key);
        answer = byKey ? String(byKey.text_ar || byKey.text || '').trim() : key;
      }
      if (!answer) return;
      const difficulty = ['easy', 'medium', 'hard'].indexOf(String(q.difficulty)) !== -1 ? String(q.difficulty) : 'medium';
      ins.run(subjectId, null, type, difficulty, prompt, JSON.stringify(opts), answer,
        String(q.explanation_ar || '').trim(), 'term1', null, now());
      added += 1;
    });
    db.prepare('INSERT INTO settings(key, value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .run('question_bank_seeded_v1', '1');
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  console.log('[seed] question bank: ' + added + ' question(s)');
  return added;
}

module.exports = { seedQuestionBank };
