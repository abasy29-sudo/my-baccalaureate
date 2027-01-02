'use strict';
/* النماذج الثابتة: لكل مادة ٣ نماذج (نموذج ١/٢/٣) بنفس الأسئلة لكل الطلبة،
   عشان يذاكروا مع بعض ويناقشوا نفس الأسئلة. الاختيار حتمي (نفس النتيجة كل مرة)
   ومبني على بنك أسئلة المادة، ومفيش أي تعديل على الأسئلة نفسها. */

const PER_MODEL = 12;
const MODELS = 3;
const MIN_QUESTIONS = 8;

function ensureExamModels(db, now) {
  db.exec(`CREATE TABLE IF NOT EXISTS exam_models (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    subject_id INTEGER NOT NULL,
    model_no INTEGER NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    question_ids TEXT NOT NULL DEFAULT '',
    minutes INTEGER NOT NULL DEFAULT 20,
    created_at TEXT NOT NULL,
    UNIQUE(subject_id, model_no)
  )`);
  const subjects = db.prepare('SELECT id, name_ar, name_en FROM subjects ORDER BY sort, id').all();
  const ins = db.prepare(`INSERT INTO exam_models(subject_id, model_no, title, question_ids, minutes, created_at)
    VALUES(?,?,?,?,?,?)`);
  const upd = db.prepare('UPDATE exam_models SET title = ?, question_ids = ?, minutes = ? WHERE id = ?');
  let added = 0, updated = 0;
  subjects.forEach((s) => {
    const ids = db.prepare('SELECT id FROM questions WHERE subject_id = ? AND hidden = 0 ORDER BY id').all(s.id).map((r) => Number(r.id));
    if (ids.length < MIN_QUESTIONS) return;
    const perModel = Math.min(PER_MODEL, Math.floor(ids.length / MODELS));
    if (perModel < 3) return;
    for (let k = 0; k < MODELS; k += 1) {
      const picked = [];
      for (let i = k; i < ids.length && picked.length < perModel; i += MODELS) picked.push(ids[i]);
      const title = 'نموذج ' + (k + 1) + ' — ' + (s.name_ar || '');
      const minutes = Math.max(10, picked.length * 2);
      const existing = db.prepare('SELECT id FROM exam_models WHERE subject_id = ? AND model_no = ?').get(s.id, k + 1);
      if (existing) {
        upd.run(title, JSON.stringify(picked), minutes, existing.id);
        updated += 1;
      } else {
        ins.run(s.id, k + 1, title, JSON.stringify(picked), minutes, now());
        added += 1;
      }
    }
  });
  if (added) console.log('[seed] exam models: +' + added + ' (updated ' + updated + ')');
}

function modelQuestions(db, modelId) {
  const m = db.prepare('SELECT * FROM exam_models WHERE id = ?').get(Number(modelId));
  if (!m) return null;
  let ids = [];
  try { ids = JSON.parse(m.question_ids || '[]'); } catch (e) { ids = []; }
  if (!ids.length) return null;
  const ph = ids.map(() => '?').join(',');
  const rows = db.prepare('SELECT * FROM questions WHERE id IN (' + ph + ') AND hidden = 0').all(...ids);
  const byId = new Map(rows.map((r) => [Number(r.id), r]));
  const ordered = ids.map((id) => byId.get(Number(id))).filter(Boolean);
  return { model: m, questions: ordered };
}

module.exports = { ensureExamModels, modelQuestions, PER_MODEL, MODELS, MIN_QUESTIONS };
