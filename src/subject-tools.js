'use strict';
/* أدوات المادة — خمس أدوات بتشتغل من محتوى المادة نفسه (وحدات/دروس/محاضرات/أسئلة).
   كلها قراءة من الجداول الموجودة، مفيش أي تعديل ولا مسح على محتوى المادة،
   ومفيش استهلاك لكوتة Bac AI: الملخص مبني من نفس المحتوى مش من موديل. */
const { db } = require('./db');

const KINDS = ['summary', 'cards', 'practice', 'quiz', 'map'];

function counts(subjectId) {
  const one = (sql, ...params) => Number((db.prepare(sql).get(...params) || {}).c || 0);
  return {
    units: one('SELECT COUNT(*) AS c FROM units u JOIN terms t ON t.id = u.term_id WHERE t.subject_id = ?', subjectId),
    lessons: one(`SELECT COUNT(*) AS c FROM lessons l JOIN units u ON u.id = l.unit_id
      JOIN terms t ON t.id = u.term_id WHERE t.subject_id = ?`, subjectId),
    lectures: one('SELECT COUNT(*) AS c FROM lectures WHERE subject_id = ? AND published = 1', subjectId),
    questions: one('SELECT COUNT(*) AS c FROM questions WHERE subject_id = ? AND hidden = 0', subjectId),
  };
}

/* شجرة المادة: ترم ← وحدة ← دروس، وعدد محاضرات كل وحدة */
function mapTree(subjectId) {
  const terms = db.prepare('SELECT * FROM terms WHERE subject_id = ? ORDER BY sort, id').all(subjectId);
  const units = db.prepare(`SELECT u.* FROM units u JOIN terms t ON u.term_id = t.id
    WHERE t.subject_id = ? ORDER BY u.sort, u.id`).all(subjectId);
  const lessons = db.prepare(`SELECT l.id, l.name_ar, l.name_en, l.unit_id FROM lessons l
    JOIN units u ON u.id = l.unit_id JOIN terms t ON t.id = u.term_id
    WHERE t.subject_id = ? ORDER BY l.sort, l.id`).all(subjectId);
  const lectures = db.prepare(`SELECT le.id, le.title, le.chapter_id FROM lectures le
    WHERE le.subject_id = ? AND le.published = 1`).all(subjectId);
  return terms.map((t) => ({
    id: t.id,
    name_ar: t.name_ar,
    name_en: t.name_en,
    units: units.filter((u) => Number(u.term_id) === Number(t.id)).map((u) => ({
      id: u.id,
      name_ar: u.name_ar,
      name_en: u.name_en,
      lessons: lessons.filter((l) => Number(l.unit_id) === Number(u.id)),
      lectures: lectures.filter((l) => Number(l.chapter_id) === Number(u.id)).length,
    })),
  }));
}

/* أسئلة المادة: البطاقات وأسئلة التدريب بيستخدموا نفس البنك */
function questionRows(subjectId, limit) {
  return db.prepare(`SELECT id, prompt, options, answer, explanation, difficulty
    FROM questions WHERE subject_id = ? AND hidden = 0 AND TRIM(answer) <> ''
    ORDER BY RANDOM() LIMIT ?`).all(subjectId, Number(limit) || 10);
}

function parseOptions(raw) {
  try {
    const o = JSON.parse(raw || '[]');
    return Array.isArray(o) ? o.map((x) => String(x)) : [];
  } catch (e) { return []; }
}

/* ملخص المادة: بنية المادة نفسها في صفحة واحدة — إيه اللي فيها وإيه اللي فيه أسئلة */
function outline(subjectId) {
  const tree = mapTree(subjectId);
  const c = counts(subjectId);
  const byUnit = db.prepare(`SELECT u.id AS unit_id, COUNT(q.id) AS n FROM questions q
    JOIN lessons l ON l.id = q.lesson_id JOIN units u ON u.id = l.unit_id
    WHERE q.subject_id = ? AND q.hidden = 0 GROUP BY u.id`).all(subjectId);
  const qmap = new Map(byUnit.map((r) => [Number(r.unit_id), Number(r.n)]));
  const teachers = db.prepare(`SELECT DISTINCT t.name FROM teachers t
    JOIN lectures le ON le.teacher_id = t.id WHERE le.subject_id = ? AND le.published = 1
    ORDER BY t.name`).all(subjectId).map((r) => r.name).filter(Boolean);
  return { counts: c, tree, qmap, teachers };
}

module.exports = { KINDS, counts, mapTree, questionRows, parseOptions, outline };
